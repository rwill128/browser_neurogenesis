import { SWIVEL_ROWS, EXTENSOR_ROWS, SWIVEL_STORAGE, EXTENSOR_STORAGE } from './gpuSwivel.mjs';
export { SWIVEL_ROWS, EXTENSOR_ROWS } from './gpuSwivel.mjs';
import { jointInheritance } from './gpuJointGenes.mjs';
import { limbPursuit, surfaceAim, particleAim } from './gpuLimbAim.mjs';
import { fangPoseWGSL } from './gpuFangs.mjs';
import { PERIOD } from './gpuLifecycle.mjs';

const layout=/* wgsl */`
struct Bearing {
  frame:vec4f,    // support, arm and tip (local + 1), inherited angle
  motor:vec4f,    // excursion, slew, strength, signed response
  sense:vec4f,    // lead, precision, resting bias, caution
  weights:vec4f,  // leaf, mouth, gut, link
  state:vec4f,    // offset command, tracking, error, paid
}
struct Rod {
  rate:vec4f,     // extra reach, extension and return speeds, trigger distance
  tune:vec4f,     // cosine tolerance, stiffness, base and tip (local + 1)
  state:vec4f,    // additional rest fraction, engaged, alignment, paid
}
`;

export function allocateJoints(scene) {
  const {storage,capacity:n,edgeCapacity:l}=scene;
  scene.swivels=storage(SWIVEL_STORAGE,16*SWIVEL_ROWS*n);
  scene.extensors=storage(EXTENSOR_STORAGE,16*EXTENSOR_ROWS*l);
  // Other kernels always see the inherited rest lengths. Only the elastic
  // solver reads the actuated copy, including its rigid and hard limits.
  scene.drivenEdges=storage('Current spring settings',16*l,0,{save:false});
}

// Rebuild only when the nursery may have changed the body graph. Contiguous
// runs let one lane settle all forces and bills on a body without atomics.
// Sensing is parallel per working limb, including multiple joints on one arm.
async function collect(scene,list,args,common,locked){
  const {bodyCapacity:B,swivels,extensors,records,edges,drivenEdges}=scene;
  const limits=/* wgsl */`
struct Dispatch { x:atomic<u32>, y:u32, z:u32 }
@group(0) @binding(1) var<storage,read_write> groups:Dispatch;
`;
  const clear=await scene.kernel('Reset articulations',common+limits+/* wgsl */`
@compute @workgroup_size(1)
fn main(){
  atomicStore(&list.n,0u);
  atomicStore(&groups.x,0u);
  groups.y=1u;groups.z=1u;
}`,[list,args]);
  const gather=await scene.kernel('Index moving branches',common+limits+/* wgsl */`
@group(0) @binding(2) var<storage> records:array<vec4u>;
@group(0) @binding(3) var<storage> pivots:array<Bearing>;
@group(0) @binding(4) var<storage> rods:array<Rod>;
@group(0) @binding(5) var<storage> links:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> driven:array<vec4f>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let slot=id.x;
  if(slot>=B){return;}
  let s=records[8u*slot];
  var count=0u;
  if(s.y>0u){
    for(var i=s.x;i<s.x+s.y;i++){count+=u32(pivots[i].frame.x>0.);}
    for(var k=s.z;k<s.z+s.w;k++){
      // The control freezes the saved spring setting, preserving its
      // compliance and avoiding an artificial snap on the first tick.
      driven[k]=links[k];
      ${locked ? `if(rods[k].rate.x>0.){
        let e=links[k];
        driven[k]=vec4f(e.xy,e.z*(1.+rods[k].state.x),e.w*rods[k].tune.y);
      }` : ''}
      count+=u32(rods[k].rate.x>0.);
    }
  }
  if(count==0u){list.items[slot].key=vec4u();return;}
  let at=atomicAdd(&list.n,count);
  atomicMax(&groups.x,(at+count+127u)/128u);
  var next=B+at;
  list.items[slot].key=vec4u(next,next+count,s.x,s.y);
  for(var i=s.x;i<s.x+s.y;i++){
    let frame=pivots[i].frame;
    if(frame.x>0.){
      list.items[next].key=vec4u(i,s.x+u32(frame.z)-1u,slot,i);
      next++;
    }
  }
  for(var k=s.z;k<s.z+s.w;k++){
    if(rods[k].rate.x>0.){
      let ids=vec2u(rods[k].tune.zw)+s.x-1u;
      list.items[next].key=vec4u(ids,slot,N+k);
      next++;
    }
  }
}`,[list,args,records,swivels,extensors,edges,drivenEdges]);
  return pass=>{clear(pass,1);gather(pass,Math.ceil(B/64));};
}

async function acquire(scene,contacts,list,common) {
  const {positions,traits,live,pattern,fangView,swivels,records,food,foodGrid}=scene;
  const slots=[list,positions,traits,live,pattern];
  const body=common+/* wgsl */`
@group(0) @binding(1) var<storage> pos:array<vec4f>;
@group(0) @binding(2) var<storage> traits:array<vec4f>;
@group(0) @binding(3) var<storage> live:array<vec4f>;
@group(0) @binding(4) var<storage> pattern:array<vec4f>;
`;
  const choose=await scene.kernel('Look for local opportunities',body+contacts.gridWGSL+/* wgsl */`
@group(0) @binding(5) var<storage,read_write> grid:array<atomic<u32>>;
${fangView ? `@group(0) @binding(6) var<storage,read_write> pulse:array<atomic<u32>>;
@group(0) @binding(7) var<storage> sites:array<vec4f>;
${contacts.familyWGSL}
${limbPursuit(scene)}` : ''}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=atomicLoad(&list.n)){return;}
  let row=B+id.x;
  let key=list.items[row].key;
  list.items[row].hit=vec4f();
  let base=key.x; let tip=key.y; let slot=key.z;
  if(live[base].z<=0. || live[tip].z<=0.){return;}
  let role=pattern[tip].z;
  let origin=pos[base].xy;
  let arm=image(pos[tip].xy-origin);
  let d=length(arm);
  let axis=arm/max(.0001,d);
  let reach=min(70.,2.4*d+traits[tip].x*2.+8.);
  if(role==1.){
    list.items[row].hit=vec4f(axis,reach,-1.);
    return;
  }
  ${fangView ? `
  let hunting=role==0.;
  if(hunting && satiated(slot)){return;}
  let victim=chosenPrey(slot);
  let spare=hunting && sites[TEETH+3u*tip+1u].z>0.;
  if(hunting && victim!=0u && !(spare && family(slot,victim-1u))){
    list.items[row].hit=vec4f(axis,reach,f32(victim));
    return;
  }
  let guard=role==11. || role==12. || role<0.;
  let lo=contactBin(origin-reach);
  let high=min(contactBin(origin+reach)+vec2i(1),lo+CONTACT_DIMS);
  var best=reach*reach;
  var choice=0u;
  for(var y=lo.y;y<high.y;y++){
    for(var x=lo.x;x<high.x;x++){
      for(var i=contactFirst(vec2i(x,y));i!=CONTACT_NONE;i=contactNext(i)){
        let other=u32(traits[i].z);
        if(other==slot || live[i].z<=0.){continue;}
        let r=pattern[i].z;
        if(guard && r!=0. && !(role<0. && r==1.)){continue;}
        let v=image(pos[i].xy-origin);
        let sq=dot(v,v);
        if(sq>=best || (spare && family(slot,other)) || (hunting && !acceptablePrey(slot,other))){continue;}
        best=sq; choice=other+1u;
      }
    }
  }
  if(choice>0u){list.items[row].hit=vec4f(axis,reach,f32(choice));}
  ` : ''}
}`,[...slots,...(fangView ? [contacts.grid,fangView.events,contacts.sites] : [])]);
  const surface=fangView && await scene.kernel('Aim at accessible tissue',body+/* wgsl */`
@group(0) @binding(5) var<storage> sites:array<vec4f>;
@group(0) @binding(6) var<storage> records:array<vec4u>;
@group(0) @binding(7) var<storage> pivots:array<Bearing>;
const TEETH=${fangView.first}u;
fn perp(v:vec2f)->vec2f{return vec2f(-v.y,v.x);}
${fangPoseWGSL}
${surfaceAim}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=atomicLoad(&list.n)){return;}
  let row=B+id.x;
  let item=list.items[row];
  if(item.hit.w<=0.){return;}
  let p=pivots[item.key.x];
  var hit=aimSurface(u32(item.hit.w)-1u,item.key.x,item.key.y,item.hit.xy,
    item.hit.z,p.sense.x,p.sense.y,p.sense.w,p.weights);
  // Align the actual exposed blade, including oblique sockets and the
  // current bend of the supports, rather than aiming the center of a cell.
  let tip=item.key.y;
  if(hit.w>0. && pattern[tip].z<=0.){
    let q=TEETH+3u*tip;
    let tooth=fangPose(tip,sites[q],sites[q+1u]);
    let arm=image(pos[tip].xy-pos[item.key.x].xy);
    let ray=arm+tooth.xy*tooth.z;
    let norm=length(ray)*length(arm);
    if(tooth.z>0. && norm>1e-5){
      let aim=(dot(arm,ray)*hit.xy-dot(perp(arm),ray)*perp(hit.xy))/norm;
      hit=vec4f(aim,hit.zw);
    }
  }
  list.items[row].hit=hit;
}`,[...slots,contacts.sites,records,swivels]);
  const particles=await scene.kernel('Aim feeding arms at drifting food',common+/* wgsl */`
@group(0) @binding(1) var<storage> pos:array<vec4f>;
@group(0) @binding(2) var<storage> traits:array<vec4f>;
@group(0) @binding(3) var<storage> food:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> foodGrid:array<atomic<u32>>;
@group(0) @binding(5) var<storage> grain:array<f32>;
@group(0) @binding(6) var<storage> pivots:array<Bearing>;
${particleAim(scene)}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=atomicLoad(&list.n)){return;}
  let row=B+id.x;
  let item=list.items[row];
  if(item.hit.w>=0.){return;}
  let origin=item.key.x;
  list.items[row].hit=aimParticle(origin,item.key.y,item.hit.xy,item.hit.z,pivots[origin].sense.x);
}`,[list,positions,traits,food,foodGrid,scene.tracked.get('Particle state'),swivels]);
  return [choose,surface,particles].filter(Boolean);
}

// One writer owns the whole body's external load ledger. Thus two hinges
// can safely share a support. A bearing applies an internal force couple,
// never a pose edit. Translational and angular impulses sum to zero.
const drive=/* wgsl */`
@group(0) @binding(1) var<storage> pos:array<vec4f>;
@group(0) @binding(2) var<storage> live:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> pivots:array<Bearing>;
@group(0) @binding(4) var<storage,read_write> rods:array<Rod>;
@group(0) @binding(5) var<storage,read_write> loads:array<vec4f>;
@group(0) @binding(6) var<storage> links:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> driven:array<vec4f>;
fn power(i:u32)->f32 {
  return smoothstep(.02,.3,(live[i].x-loads[i].z)/max(.0001,live[i].y));
}
fn pay(i:u32,request:f32)->f32{
  let paid=min(request,max(0.,live[i].x-loads[i].z));
  loads[i].z+=paid;
  return paid;
}
fn turnError(a:vec2f,b:vec2f)->f32{
  return atan2(a.x*b.y-a.y*b.x,dot(a,b));
}
fn perp(v:vec2f)->vec2f{return vec2f(-v.y,v.x);}
fn bearing(first:u32,item:Action){
  let p=item.key.x;
  let g=pivots[p];
  let a=first+u32(g.frame.x)-1u;
  let b=first+u32(g.frame.y)-1u;
  pivots[p].state=vec4f();
  if(live[a].z<=0. || live[p].z<=0. || live[b].z<=0.){return;}
  let left=image(pos[p].xy-pos[a].xy);
  let right=image(pos[b].xy-pos[p].xy);
  if(min(dot(left,left),dot(right,right))<.01){return;}
  let theta=turnError(left,right)-g.frame.w;
  let current=atan2(sin(theta),cos(theta));
  let available=power(p);
  let speed=g.motor.y*available;
  let m=g.motor.w;
  var goal=g.sense.z;
  let tracking=item.hit.w>0. && dot(item.hit.xy,item.hit.xy)>.00001;
  if(tracking){
    let ray=image(pos[item.key.y].xy-pos[p].xy);
    let err=turnError(ray,item.hit.xy*sign(m));
    goal=mix(goal,current+err,abs(m));
  }
  goal=clamp(goal,-g.motor.x,g.motor.x);
  let command=g.state.x+clamp(goal-g.state.x,-speed,speed);
  let u=perp(left)/dot(left,left);
  let v=perp(right)/dot(right,right);
  let w= -u-v;
  let omega=dot(u,pos[a].zw)+dot(w,pos[p].zw)+dot(v,pos[b].zw);
  // Short arms have very little inertia. Bound the gain before applying
  // the muscle's finite torque, then let the real solver use each mass.
  let stiffness=min(8800.,320./(dot(u,u)+dot(v,v)+dot(w,w)));
  let error=command-current;
  let effort=clamp(error-1.42*omega,-.85,.85)*g.motor.z*available;
  let torque=effort*stiffness;
  let demand=.00065+.0035*g.sense.y*g.sense.y+
    .012*abs(effort)+.00008*max(torque*omega,0.);
  let paid=pay(p,demand);
  let delivered=torque*paid/demand;
  loads[a]=vec4f(loads[a].xy+u*delivered,loads[a].zw);
  loads[b]=vec4f(loads[b].xy+v*delivered,loads[b].zw);
  loads[p]=vec4f(loads[p].xy+w*delivered,loads[p].zw);
  pivots[p].state=vec4f(command,f32(tracking),error,paid);
}
fn extend(first:u32,count:u32,item:Action) {
  let k=item.key.w-N;
  let e=links[k];
  let a=item.key.x;
  let b=u32(e.x)+u32(e.y)-a;
  let r=rods[k];
  if(live[a].z<=0. || live[b].z<=0.){
    rods[k].state=vec4f(); driven[k]=e; return;
  }
  var payer=a;
  if(live[payer].y<=0.){payer=b;}
  if(live[payer].y<=0.){
    for(var j=first;j<first+count;j++){
      if(live[j].z>0. && live[j].y>0.){payer=j;break;}
    }
    if(live[payer].y<=0.){driven[k]=e;rods[k].state=vec4f();return;}
  }
  let tip=image(pos[item.key.y].xy-pos[a].xy);
  let align=dot(tip,item.hit.xy)/max(.0001,length(tip)*length(item.hit.xy));
  let g=pivots[a];
  let reach=max(length(tip)-r.state.x*e.z,e.z)+r.rate.x*e.z;
  let strike=power(payer)>0. && item.hit.w>0. && align>r.tune.x && item.hit.z<=reach*r.rate.w;
  let travel=select(-min(r.rate.z,r.state.x),min(r.rate.y,r.rate.x-r.state.x),strike);
  let push=travel*power(payer);
  let price=.0006+.0025*g.sense.y*g.sense.y+.003*r.state.x+
    .000055*e.w*e.z*e.z*r.tune.y*abs(push)*(.1+abs(push));
  let paid=pay(payer,price);
  // An unpowered slide relaxes passively. Never write the new length
  // back to the blueprint or directly move a point through a blocker.
  let extra=clamp(r.state.x+select(travel,push*paid/price,push>0.),0.,r.rate.x);
  driven[k]=vec4f(e.xy,e.z*(1.+extra),e.w*r.tune.y);
  rods[k].state=vec4f(extra,f32(strike),align,paid);
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=B){return;}
  let range=list.items[id.x].key;
  for(var j=range.x;j<range.y;j++){
    let item=list.items[j];
    if(item.key.w<N){bearing(range.z,item);}
    else{extend(range.z,range.w,item);}
  }
}`;

export async function createGpuJoints(scene,contacts,locked=false){
  await jointInheritance(scene,layout);
  const {capacity:N,edgeCapacity:L,bodyCapacity:B,positions,live,swivels,extensors,forces,edges,drivenEdges}=scene;
  const common=layout+/* wgsl */`
const N=${N}u;
const B=${B}u;
const worldSize=vec2f(${scene.width},${scene.height});
fn image(d:vec2f)->vec2f{return d-worldSize*round(d/worldSize);}
struct Action { key:vec4u,hit:vec4f }
struct Queue { n:atomic<u32>,items:array<Action> }
@group(0) @binding(0) var<storage,read_write> list:Queue;
`;
  const list=scene.storage('Local joint responses',16+32*(B+N+L),0,{save:false});
  const args=scene.storage('Active limb dispatch',16,0,{save:false,indirect:true});
  const gather=await collect(scene,list,args,common,locked);
  const searches=locked ? [] : await acquire(scene,contacts,list,common);
  const settle=locked ? null : await scene.kernel('Drive articulated limbs',common+drive,
    [list,positions,live,swivels,extensors,forces,edges,drivenEdges]);
  let dirty=true;
  return {
    restored(){dirty=true;},
    encode(pass,tick){
      if(dirty || tick%PERIOD===0){
        gather(pass);
        dirty=false;
      }
      for(const run of searches)run.indirect(pass,args);
      settle?.(pass,Math.ceil(B/64));
    }
  };
}
