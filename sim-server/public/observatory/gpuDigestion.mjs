// GPU-only organ code. Raw material uses the same units as reserves, but
// only a living digester can move it into circulation or brood provisions.
export const DIGESTER = 13;
export const DIGEST_RATE = .3;  // usable units per digestive cell per tick
export const GUT_STORAGE = 120; // raw units per living digestive cell
export const GUT_CONTACT_LOSS = .1; // fraction of local reserve capacity per tick of contact
export const gutCapacity = guts => GUT_STORAGE*guts;
export const huntingLimit = (perGut,guts) => perGut*guts;

// The original generator and version 2 saves predate digestive organs.
// Trade existing teeth for guts once, without adding cells, changing the
// mesh, or touching an animal's stored energy. Distribute them through the
// birth plan by ordinal so clones start with the same arrangement. Never
// impose this ratio on offspring or on a save that already has the trait.
export async function prepareGutSeeding(scene) {
  const {device,bodyCapacity:B,metabolism,pattern,records,tracked,fangView}=scene;
  if(!fangView)return;
  const pigments=tracked.get('Cell identity');
  const seed=await scene.kernel('Introduce digestive tissue in unadapted plans', /* wgsl */`
@group(0) @binding(0) var<storage> records:array<vec4u>;
@group(0) @binding(1) var<storage,read_write> pattern:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> weapons:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> motors:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> graph:array<vec4f>;
${pigments?'@group(0) @binding(5) var<storage,read_write> colors:array<vec4f>;':''}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let b=id.x;
  if(b>=${B}u){return;}
  let first=records[8u*b].x;
  let core=records[8u*b+3u].x;
  var fangs=0u;
  for(var j=0u;j<core;j++){
    let role=pattern[first+j].z;
    if(role==${DIGESTER}.){return;}
    if(role==0.){fangs++;}
  }
  if(fangs<2u){return;}
  let guts=max(1u,(fangs+3u)/6u);
  var phase=fangs/2u;
  for(var i=first;i<first+core;i++){
    if(pattern[i].z!=0.){continue;}
    phase+=guts;
    if(phase<fangs){continue;}
    phase-=fangs;
    pattern[i].z=${DIGESTER}.;
    motors[${4*B}u+3u*i].w=${DIGESTER}.;
    graph[${B}u+3u*i].z=f32(${scene.world.fluid.config.BASE_NODE_EXISTENCE_COST});
    let at=${fangView.first}u+3u*i;
    weapons[at]=vec4f(); weapons[at+1u]=vec4f(); weapons[at+2u]=vec4f();
    ${pigments?`colors[i].w+=${DIGESTER}.;`:''}
  }
}`,[records,pattern,fangView.sites,tracked.get('Body frame and motor genes'),metabolism,pigments].filter(Boolean));
  return ()=>{
    const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
    seed(pass,Math.ceil(B/64));
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
}
