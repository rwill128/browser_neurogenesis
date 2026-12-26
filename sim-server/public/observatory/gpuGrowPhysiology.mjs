// Body, cell and link IDs stay fixed when the arena grows. A few packed
// tables put one of those ranges after another. Move each range to its
// new base, then patch the absolute vec4 addresses embedded in cell rows.
const digestion = 'Digestion';
const motion = 'Body frame and motor genes';
const vessels = 'Metabolism and vascular graph';
const elastic = 'Stretch, bend and rigid constraints';

// Layout in vec4 rows, matching createGpuLife and createGpuElastic.
function layout({capacity:n,bodyCapacity:b,edgeCapacity:e,bodies}) {
  const slots=n+bodies.length;
  const states=slots+b;
  const materials=states+n;
  const springs=materials+e;
  return {slots,states,materials,springs,instructions:springs+2*e,channels:b+3*n};
}

export async function growPhysiology({from,to,encoder,copy}) {
  const {capacity:n,bodyCapacity:b,edgeCapacity:e}=from;
  const before=layout(from), after=layout(to);
  const joints=to.tracked.get(elastic), circulation=to.tracked.get(vessels);
  // The end of a range is also an address. f32 must encode it exactly.
  if (Math.max(joints.size,circulation.size)/16 > 2**24)
    throw new RangeError('Expanded joint or vascular table exceeds exact GPU row addressing.');

  copy(digestion,0,0,14*b);
  copy(digestion,14*b,14*to.bodyCapacity,4*b);
  copy(motion,0,0,16*b);
  copy(motion,16*b,16*to.bodyCapacity,12*n);

  const rows=(label,src,dst,count)=>{
    if(count)copy(label,4*src,4*dst,4*count);
  };
  rows(vessels,0,0,b);
  rows(vessels,b,to.bodyCapacity,3*n);
  rows(vessels,before.channels,after.channels,2*e);

  // The founder rod ranges and the instruction tail (bend lists and
  // original flexor programs) were regenerated at their new addresses
  // when creating the destination. Copy all mutable oscillator state.
  rows(elastic,0,0,n);
  rows(elastic,before.slots,after.slots,b);
  rows(elastic,before.states,after.states,n);
  rows(elastic,before.materials,after.materials,e);
  rows(elastic,before.springs,after.springs,2*e);

  // Cells in later growth stages and retracted tips need their references
  // just as much as active cells. Zero is the absent bend/flexor sentinel.
  const rebase=await to.kernel('Rebase joints and circulation', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> joints:array<vec4f>;
@group(0) @binding(1) var<storage,read_write> graph:array<vec4f>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=${n}u){return;}
  let delta=vec4f(vec2f(${after.springs-before.springs}.),vec2f(${after.instructions-before.instructions}.));
  let j=joints[i];
  joints[i]=select(j,j+delta,j!=vec4f());
  let k=${to.bodyCapacity+2}u+3u*i;
  let g=graph[k];
  graph[k]=vec4f(select(g.xy,g.xy+${after.channels-before.channels}.,g.xy!=vec2f()),g.zw);
}`,[joints,circulation]);
  const pass=encoder.beginComputePass();
  rebase(pass,Math.ceil(n/256));
  pass.end();
}
