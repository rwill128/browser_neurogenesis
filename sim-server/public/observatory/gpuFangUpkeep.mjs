// Above two feeding fangs per three active tissues, the excess fraction
// (scaled to 0..1) adds up to two more copies of the fang's own upkeep.
const MAX_EXTRA = 2;
export function fangUpkeepFactor(fangs, activeTissues) {
  const excess = Math.max(0, 3*fangs-2*activeTissues)/Math.max(1,activeTissues);
  return 1 + MAX_EXTRA*excess*excess;
}

// The fourth word of a vascular index is zero for other cells and the
// current multiplier for feeding fangs. Keep the inherited basal rate
// separate so generations and repeated repairs never compound the cost.
// Only run this on a mesh change. Each invocation owns the entire body.
export const fangUpkeepWGSL = B => /* wgsl */`
fn indexRow(i:u32)->u32 {return ${B+2}u+3u*i;}
fn priceFangs(first:u32,count:u32) {
  var tissue=0u; var fangs=0u;
  for(var i=first;i<first+count;i++){
    if(live[i].z>0. && live[i].y>0.){
      tissue++;
      fangs+=u32(graph[indexRow(i)].w>0.);
    }
  }
  if(fangs==0u){return;}
  let excess=max(0.,f32(3u*fangs)-f32(2u*tissue))/f32(tissue);
  let factor=1.+f32(${MAX_EXTRA})*excess*excess;
  for(var i=first;i<first+count;i++){
    if(graph[indexRow(i)].w>0.){graph[indexRow(i)].w=factor;}
  }
}
`;

// The lifecycle can also run alone in geometry experiments.
export const vascularBinding = scene => scene.metabolism ? /* wgsl */`
@group(0) @binding(7) var<storage,read_write> graph:array<vec4f>;
${fangUpkeepWGSL(scene.bodyCapacity)}
` : 'fn priceFangs(first:u32,count:u32){}';

// Older saves left this word zero. Restore identity from the actual
// inherited organ (including dormant stages), then price the living mesh.
export async function prepareFangRestore(scene) {
  const {device,bodyCapacity:B,metabolism,pattern,live,recycling}=scene;
  if(!metabolism)return;
  const rebuild=await scene.kernel('Restore tissue and fang upkeep', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> graph:array<vec4f>;
@group(0) @binding(1) var<storage> pattern:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> live:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> stores:array<vec4f>;
${fangUpkeepWGSL(B)}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=${B}u){return;}
  let span=vec2u(graph[id.x].xy);
  for(var i=span.x;i<span.x+span.y;i++){
    // Old v2/v3 files can carry rechargeable coats. Drop the amount,
    // genes and repair history before the first draw or strike. Negative
    // values are poison states, including a stem awaiting regeneration.
    live[i].w=min(live[i].w,0.);
    stores[i]=vec4f(stores[i].x,0.,0.,stores[i].w);
    let at=indexRow(i);
    // A chloroplast's green switch occupies the old target word. All
    // historical coat targets were nonnegative, so old files start off.
    let green=select(0.,-1.,pattern[i].z==2. && graph[at-1u].x==-1.);
    graph[at-1u]=vec4f(green,0.,graph[at-1u].zw);
    graph[at]=vec4f(graph[at].xy,0.,select(0.,1.,pattern[i].z==0.));
  }
  priceFangs(span.x,span.y);
}`,[metabolism,pattern,live,recycling]);
  return ()=>{
    const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
    rebuild(pass,Math.ceil(B/64));
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
}
