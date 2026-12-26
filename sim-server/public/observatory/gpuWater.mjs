import { climateShader } from './gpuClimate.mjs';
// Fixed-point accumulation lets multiple wakes and sources share a cell
// without racing or requiring floating point atomics.
export const wakeScale = 65536;
export async function createGpuWater(scene) {
  const {world,fieldSize:n,storage,kernel,flow,wakes,clock} = scene;
  const {fluid,regions,controls} = world;
  const solver = fluid.solver;
  const size = n*n;
  const jets = [];
  for (const {gx,gy,phase,rate,strength} of regions.currents) {
    const i = fluid.IX(gx,gy);
    if (fluid.land?.[i] !== 1) jets.push(i,phase,rate/60,strength*controls.current*.002);
  }
  const sources = storage('Basin currents',new Float32Array(jets));
  const region = new Float32Array(size*2);
  for (let i=0;i<size;i++) {
    region[2*i]=world.state.lightField[i];
    region[2*i+1]=fluid.climate?.delayAtIndex(i) ?? 0;
  }
  const sky = storage('Insolation and regional delays',region);
  // Replacement scenes share the live solver and its two water planes.
  if(!scene.rebuilding){
    solver.upload();
    solver.configureStep(1/60,0);
  }
  const inject = await kernel('Current sources', /* wgsl */`
@group(0) @binding(0) var<storage> sources:array<vec4f>;
@group(0) @binding(1) var<storage,read_write> wake:array<atomic<i32>>;
@group(0) @binding(2) var<storage> tick:array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=${jets.length/4}u){return;}
  let j = sources[id.x]; let angle = j.y + j.z*f32(tick[0]);
  let p = vec2i(round(vec2f(cos(angle),sin(angle))*j.w*${wakeScale}));
  atomicAdd(&wake[2u*u32(j.x)],p.x);
  atomicAdd(&wake[2u*u32(j.x)+1u],p.y);
}`,[sources,wakes,clock]);
  const add = await kernel('Apply wakes', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> state:array<f32>;
@group(0) @binding(1) var<storage,read_write> wake:array<vec2i>;
@group(0) @binding(2) var<storage,read_write> tick:array<u32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x; if(i>=${size}u){return;}
  if(i==0u){tick[0]++;}
  let v=wake[i];
  if(any(v!=vec2i(0))) {
    let k=i+${size}u;
    let xy=clamp(vec2f(state[i],state[k])+vec2f(v)/${wakeScale},vec2f(-${fluid.maxVelComponent}),vec2f(${fluid.maxVelComponent}));
    state[i]=xy.x; state[k]=xy.y;
    wake[i]=vec2i(0);
  }
}`,[solver.state,wakes,clock]);
  const publish = await kernel('Publish projected water', /* wgsl */`
@group(0) @binding(0) var<storage> state:array<f32>;
@group(0) @binding(1) var<storage,read_write> field:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> tick:array<atomic<u32>>;
@group(0) @binding(3) var<storage> sky:array<vec2f>;
${climateShader(world)}
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x; if(i>=${size}u){return;}
  let light=sky[i].x*climate(atomicLoad(&tick[0]),u32(sky[i].y),true);
  field[i]=vec4f(state[i],state[i+${size}u],light,field[i].w);
}`,[solver.state,flow,clock,sky]);
  return {
    encode(pass) {
      if(jets.length) inject(pass,Math.ceil(jets.length/256));
      add(pass,Math.ceil(size/256));
      solver.encodeFlow(pass);
      publish(pass,Math.ceil(size/256));
    }
  };
}
