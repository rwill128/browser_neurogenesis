import { TRANSPORT_INTERVAL } from './solute.mjs';
import { leafLinkWGSL } from './gpuLeafLinks.mjs';

export const GREEN_FIELD = 'Green dye';
export const GREEN_RESPONSE = 'Green gradient response';
export const GREEN_GAIN = .25;
export const GREEN_HALF = .25;
export const GREEN_LIMIT = 3;
export const GREEN_HALF_LIFE = 180;
const dose = .024; // grid-cell equivalents per tick for a radius-five leaf
const quant = 65536;

// The centers and weights are identical for secretion and absorption.
export function stencil({width,height,fieldSize:n}) {
  return /* wgsl */`
struct GreenSample { sites:vec4u, weights:vec4f }
fn stencil(p:vec2f)->GreenSample {
  let uv=fract(p/vec2f(${width},${height}))*${n}.-.5;
  let a=vec2u(floor(uv)+${n}.)%${n}u;
  let b=(a+1u)%${n}u;
  let f=fract(uv);let g=1.-f;
  return GreenSample(vec4u(a.x,b.x,a.x,b.x)+${n}u*vec4u(a.y,a.y,b.y,b.y),
    vec4f(g.x*g.y,f.x*g.y,g.x*f.y,f.x*f.y));
}`;
}

export const greenLight = scene => stencil(scene)+/* wgsl */`
fn greenBoost(p:vec2f)->f32 {
  let q=stencil(p);let k=q.sites;
  let c=dot(q.weights,vec4f(green[k.x],green[k.y],green[k.z],green[k.w]));
  return ${GREEN_GAIN}*c/(${GREEN_HALF}+c);
}`;

// After nutrient transport, its input plane and the already debited,
// zeroed nutrient claims are free until the next tick. The only persistent
// state is concentration. No host updates, ping-pong phase or source log.
export async function createGreenTransport(scene, rates, claims, start) {
  const {fieldSize:n,capacity,bodyCapacity,kernel,world,width,height}=scene;
  const {solver,referenceSize=96} = world.fluid;
  const dt=TRANSPORT_INTERVAL;
  const fade=2**(-dt/GREEN_HALF_LIFE);
  const emit=await kernel('Release chloroplast dye',stencil(scene)+/* wgsl */`
@group(0) @binding(0) var<storage> graph:array<vec4f>;
@group(0) @binding(1) var<storage> live:array<vec4f>;
@group(0) @binding(2) var<storage> pose:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> sources:array<atomic<u32>>;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;let row=${bodyCapacity}u+3u*i;
  if(i>=${capacity}u || live[i].z<=0. || graph[row+1u].x != -1.){return;}
  let leaf=graph[row].y;
  if(leaf<=0.){return;}
  let q=stencil(pose[i].xy);
  let amount=vec4u(round(q.weights*(leaf*${quant*dose*dt})));
  for(var k=0u;k<4u;k++){atomicAdd(&sources[${start}u+q.sites[k]],amount[k]);}
}`,[rates,scene.live,scene.positions,claims]);

  // Each face uses the same signed flux on both sides of the seam.
  // Cap export per face at 1/4 of stock including diffusion. A sharp
  // wake can never overdraw its source. Diffuse equally in world units.
  const diffusion = step => Math.min(.14,dt*.62/(step*step));
  const carry=await kernel('Carry green dye', /* wgsl */`
@group(0) @binding(0) var<storage> dye:array<f32>;
@group(0) @binding(1) var<storage> water:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> next:array<f32>;
fn flux(a:f32,b:f32,speed:f32,d:f32)->f32{
  let drift=clamp(speed*${.5*dt*referenceSize/60},d-.25,.25-d);
  return (a-b)*d+drift*select(b,a,drift>=0.);
}
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=${n*n}u){return;}
  let x=i%${n}u;
  let l=select(i-1u,i+${n-1}u,x==0u);
  let r=select(i+1u,i-${n-1}u,x==${n-1}u);
  let u=(i+${n*(n-1)}u)%${n*n}u;
  let b=(i+${n}u)%${n*n}u;
  let c=dye[i];
  if(max(c,max(max(dye[l],dye[r]),max(dye[u],dye[b])))<1e-7){next[i]=0.;return;}
  let v=water[i].xy;
  let dx=flux(dye[l],c,water[l].x+v.x,${diffusion(width/n)})-flux(c,dye[r],v.x+water[r].x,${diffusion(width/n)});
  let dy=flux(dye[u],c,water[u].y+v.y,${diffusion(height/n)})-flux(c,dye[b],v.y+water[b].y,${diffusion(height/n)});
  next[i]=max(0.,(c+(dx+dy))*${fade});
}`,[scene.green,scene.flow,solver.temp]);
  return pass=>{
    emit(pass,Math.ceil(capacity/128));
    carry(pass,Math.ceil(n*n/256));
  };
}

export const publishGreen = start => /* wgsl */`
  green[i]=min(${GREEN_LIMIT}.,scratch[i]+f32(sources[${start}u+i])/${quant}.);
  // The next tick must start with no nutrient requests from this pulse.
  sources[${start}u+i]=0u;`;

// Run only for a paused search. Summarize each live canopy on device
// instead of transferring the full dye field and circulation graph.
export async function greenInspector(scene) {
  const {bodyCapacity:B,device}=scene;
  // Append two numbers per animal to the original four-word dye rows.
  // Count the same live neighbors as metabolism, including just-grown buds.
  const summary=scene.storage('Green dye inspection',24*B,0,{save:false});
  const sample=await scene.kernel('Inspect green dye', /* wgsl */`
@group(0) @binding(0) var<storage> green:array<f32>;
@group(0) @binding(1) var<storage> graph:array<vec4f>;
@group(0) @binding(2) var<storage> live:array<vec4f>;
@group(0) @binding(3) var<storage> pose:array<vec4f>;
@group(0) @binding(4) var<storage> response:array<f32>;
@group(0) @binding(5) var<storage,read_write> output:array<vec2f>;
${greenLight(scene)}
${leafLinkWGSL(B)}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=${B}u){return;}
  let span=vec2u(graph[i].xy);
  var count=0.;var sources=0.;var boost=0.;
  var linked=0.;var gain=0.;
  for(var j=span.x;j<span.x+span.y;j++){
    let row=${B}u+3u*j;
    if(live[j].z<=0. || graph[row].y<=0.){continue;}
    count+=1.;
    if(graph[row+1u].x==-1.){sources+=1.;}
    boost+=greenBoost(pose[j].xy);
    let neighbors=leafNeighborCount(j,span.x);
    linked+=f32(neighbors>0u);
    gain+=leafLinkBonus(neighbors);
  }
  output[2u*i]=vec2f(count,sources);
  output[2u*i+1u]=vec2f(boost/max(1.,count),response[i]);
  output[${2*B}u+i]=vec2f(linked,gain/max(1.,count));
}`,[scene.green,scene.metabolism,scene.live,scene.positions,scene.greenResponse,summary]);
  return ()=>{
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginComputePass();
    sample(pass,Math.ceil(B/64));
    pass.end();
    device.queue.submit([encoder.finish()]);
    return summary;
  };
}
