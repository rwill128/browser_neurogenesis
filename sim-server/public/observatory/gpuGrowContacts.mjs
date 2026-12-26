// Keep cell, link and body indices stable. The collision grid and wound
// clocks are simple prefixes, as are the per-body pursuit and preference
// tables. Only the packed ranges below move when a pool grows.
export async function growContacts({from,to,encoder,copy}) {
  const {capacity:n,bodyCapacity:b,edgeCapacity:l}=from;
  const {capacity:N,bodyCapacity:B,edgeCapacity:L}=to;
  const rocks=from.world.rocks?.length ?? 0;
  const rows=(label,src,dst,count)=>{
    if(count)copy(label,4*src,4*dst,4*count);
  };
  // Body ranges, fixed reef and link geometry, three motion rows per body.
  rows('contacts body motion',0,0,b);
  rows('contacts body motion',b,B,rocks+l);
  rows('contacts body motion',b+rocks+l,B+rocks+L,3*b);

  const old=from.fangView, next=to.fangView;
  if(!old)return;
  if(!next || !!old.audit!==!!next.audit)throw Error('Fang layout changed during growth.');
  if(next.sites.size/16>2**24)throw RangeError('Expanded weapon table exceeds exact GPU row addressing.');
  copy('contacts wounds',0,0,5*n);
  if(l)copy('contacts wounds',5*n,5*N,l);

  // Adjacency rows contain relative neighbor offsets and stable edge IDs.
  // Their per-cell spans are absolute row addresses. The rock hash beyond
  // the spring materials is already at its new offsets in the fresh scene.
  const kin=old.first+3*n, newKin=next.first+3*N;
  rows('contacts weapons',0,0,n);
  rows('contacts weapons',n,N,2*l);
  rows('contacts weapons',old.first,next.first,3*n);
  rows('contacts weapons',kin,newKin,3*b);
  rows('contacts weapons',kin+3*b,newKin+3*B,l);
  if(N!==n){
    const rebase=await to.kernel('Rebase weapon adjacency', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> sites:array<vec4f>;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=${n}u || sites[i].x==0.){return;}
  sites[i]=vec4f(sites[i].xy+vec2f(${N-n}.),sites[i].zw);
}`,[next.sites]);
    const pass=encoder.beginComputePass();
    rebase(pass,Math.ceil(n/128));
    pass.end();
  }

  // These buffers reset when opening a file. Growing a live world must
  // keep bite timestamps, target roles, poison counters and audit totals.
  const pulse=(a,z,count)=>encoder.copyBufferToBuffer(old.events,4*a,next.events,4*z,4*count);
  pulse(0,0,4*n);
  pulse(4*n,4*N,(old.payments ?? old.targets)-4*n);
  if(old.audit){
    pulse(old.payments,next.payments,4*n);
    encoder.copyBufferToBuffer(old.audit,0,next.audit,0,old.audit.size);
  }
  pulse(old.targets,next.targets,n);
  pulse(old.poison,next.poison,old.events.size/4-old.poison);
}
