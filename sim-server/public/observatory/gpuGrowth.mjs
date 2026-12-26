import { growContacts } from './gpuGrowContacts.mjs';
import { growPhysiology } from './gpuGrowPhysiology.mjs';

const pools=['bodyCapacity','capacity','edgeCapacity'];
export function heapLayout({bodyCapacity,capacity,edgeCapacity}) {
  const points=3+bodyCapacity;
  const edges=points+Math.ceil(capacity/32);
  return {points,edges,tiles:edges+Math.ceil(edgeCapacity/32)};
}

// A single workgroup counts reservations, including unexpressed organs.
// Transfer only the three totals and the allocator's fragmentation flags.
export async function watchStorage(scene) {
  const {device,bodyCapacity}=scene;
  const {points,edges,tiles}=heapLayout(scene);
  const output=scene.storage('Allocation pressure',16,0,{save:false});
  const count=await scene.kernel('Count reserved meshes',/* wgsl */`
@group(0) @binding(0) var<storage> heap:array<u32>;
@group(0) @binding(1) var<storage> jobs:array<u32>;
@group(0) @binding(2) var<storage,read_write> result:vec4u;
var<workgroup> cells:atomic<u32>;
var<workgroup> links:atomic<u32>;
@compute @workgroup_size(128)
fn main(@builtin(local_invocation_index) lane:u32) {
  var sum=0u;
  for(var i=${points}u+lane;i<${edges}u;i+=128u){sum+=countOneBits(heap[i]);}
  atomicAdd(&cells,sum);
  sum=0u;
  for(var i=${edges}u+lane;i<${tiles}u;i+=128u){sum+=countOneBits(heap[i]);}
  atomicAdd(&links,sum);
  workgroupBarrier();
  if(lane==0u){result=vec4u(${bodyCapacity}u-heap[0],atomicLoad(&cells),atomicLoad(&links),jobs[1]);}
}`,[scene.arena,scene.jobs,output]);
  const stage=device.createBuffer({label:'Storage occupancy',size:16,
    usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  return {
    destroy(){stage.destroy();},
    async read(){
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginComputePass();
      count(pass,1);
      pass.end();
      encoder.copyBufferToBuffer(output,0,stage,0,16);
      device.queue.submit([encoder.finish()]);
      await stage.mapAsync(GPUMapMode.READ);
      try {return new Uint32Array(stage.getMappedRange()).slice();}
      finally {stage.unmap();}
    }
  };
}

// The fixed tails contain the original bend programs and reef hash.
// Both file validation and growth must respect the same row addresses.
export function packedSizes(scene,arena) {
  const b=arena.bodyCapacity-scene.bodyCapacity;
  const n=arena.capacity-scene.capacity;
  const e=arena.edgeCapacity-scene.edgeCapacity;
  const sizes=new Map();
  for(const [label,rows] of [
    ['Stretch, bend and rigid constraints',b+2*n+3*e],
    ['Metabolism and vascular graph',b+3*n+2*e],
    ['contacts weapons',3*b+4*n+3*e],
  ]) {
    const table=scene.tracked.get(label);
    if(table)sizes.set(label,table.size+16*rows);
  }
  const requests=scene.tracked.get('Development and brood requests');
  if(requests)sizes.set(requests.label,16+(requests.size-16)/scene.bodyCapacity*arena.bodyCapacity);
  return sizes;
}

export function nextArena(scene,usage) {
  const flags=usage[3];
  const fill=pools.map((key,i)=>scene[key] ? usage[i]/scene[key] : 0);
  if(!flags && Math.max(...fill)<.72)return null;
  // Keep spare contiguous space for large offspring. Resize other busy
  // pools in the same pause, leaving lightly used ones alone.
  const {maxStorageBufferBindingSize,maxBufferSize}=scene.device.limits;
  const limit=Math.min(maxStorageBufferBindingSize,maxBufferSize,16*2**24);
  for(const [threshold,portion] of [[.55,.5],[.72,.5],[.72,.25],[.72,.125],[.72,.0625]]) {
    const arena=Object.fromEntries(pools.map((key,i)=>{
      const size=scene[key];
      const grow=fill[i]>=threshold || (flags&(1<<i));
      return [key,grow ? size+Math.max(i===0?32:128,Math.ceil(size*portion)) : size];
    }));
    if(Math.max(...packedSizes(scene,arena).values())<=limit)return arena;
  }
  // Don't stop a world with usable capacity just because a larger
  // speculative reservation would exceed this device's binding limit.
  if(!flags)return null;
  throw new RangeError('A larger body table exceeds the GPU buffer limit.');
}

// No compaction. IDs, cell and spring indices and the existing order of
// reusable slots remain valid. The fresh stack already starts with B-1,
// B-2, ... so move the old stack above the new entries, popped last.
async function growAllocator({from,to,encoder,copy}) {
  const before=heapLayout(from), after=heapLayout(to);
  const extra=to.bodyCapacity-from.bodyCapacity;
  const label=from.arena.label;
  copy(label,0,0,3);
  copy(label,3,3+extra,from.bodyCapacity);
  copy(label,before.points,after.points,before.edges-before.points);
  copy(label,before.edges,after.edges,before.tiles-before.edges);
  copy(label,before.tiles,after.tiles,from.arena.size/4-before.tiles);
  const extend=await to.kernel('Add free slots',/* wgsl */`
@group(0) @binding(0) var<storage,read_write> heap:array<u32>;
@compute @workgroup_size(1)
fn main(){
  heap[0]+=${extra}u;
  ${to.capacity>from.capacity ? 'heap[1]='+from.capacity+'u;' : ''}
  ${to.edgeCapacity>from.edgeCapacity ? 'heap[2]='+from.edgeCapacity+'u;' : ''}
}`,[to.arena]);
  const pass=encoder.beginComputePass();
  extend(pass,1);
  pass.end();
}

export async function migrate(from,to) {
  const encoder=to.device.createCommandEncoder({label:'Expand resident world'});
  // These lists are produced and consumed within a single nursery pass.
  const handled=new Set(['Development and brood requests','Allocated offspring',
    'Retired organisms','Tissue purchases']);
  function copy(label,src,dst,words) {
    handled.add(label);
    if(words)encoder.copyBufferToBuffer(from.tracked.get(label),4*src,to.tracked.get(label),4*dst,4*words);
  }
  const ctx={from,to,encoder,copy};
  await growAllocator(ctx);
  await growPhysiology(ctx);
  await growContacts(ctx);
  const {capacity:n,edgeCapacity:l}=from, {capacity:N}=to;
  copy(from.plan.label,0,0,12*n);
  copy(from.plan.label,12*n,12*N,from.plan.size/4-12*n);
  copy(from.pattern.label,0,0,4*n);
  copy(from.pattern.label,4*n,4*N,4*l);
  for(const [label,buffer] of from.tracked) {
    if(!handled.has(label))copy(label,0,0,buffer.size/4);
  }
  to.device.queue.submit([encoder.finish()]);
  await to.device.queue.onSubmittedWorkDone();
}
