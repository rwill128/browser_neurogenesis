import { DIGESTER, GUT_STORAGE } from './gpuDigestion.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';

// A prey class describes the feeding organs visible right now. The eight
// continuous surface markers distinguish different animals in the same class.
// No family ID, future growth stage or hidden controller state is a cue.
export const PREY_WORDS = 24;
export const PREY_STORAGE = 'Prey preferences';
export const DECISION_WORDS = 16;
// The low three bits describe visible feeding tissue. Appetite is private
// to the hunter. It never changes how another animal scores this body.
export const SATIATED = 16;
const layout = /* wgsl */`
struct Diet {
  taste:vec4f,     // chloroplast, mouth, armed vs unarmed, surface match
  scentA:vec4f, scentB:vec4f,
  experience:array<f32,8>,
  response:vec4f,  // minimum score, learning rate, withdrawal, hunt below this much raw prey per gut
}`;

// Both decision sites use the same immutable opening snapshot. It lives in
// the transient contact buffer so strike still fits eight storage bindings.
// The second half of each row receives signed, fixed-point transfers.
export function preyReadout(start, enabled) {
  return /* wgsl */`
const HAS_DIET=${!!enabled};
fn dietRow(i:u32)->u32 { return ${start}u+${DECISION_WORDS}u*i; }
fn satiated(i:u32)->bool {
  return HAS_DIET && (atomicLoad(&pulse[dietRow(i)]) & ${SATIATED}u)!=0u;
}
struct Taste {
  choices:array<vec4f,2>, a:vec4f, b:vec4f, affinity:f32, cutoff:f32, withdraw:f32,
}
fn preference(i:u32)->Taste {
  let k=dietRow(i);
  if(!HAS_DIET || atomicLoad(&pulse[k])==0u){return Taste();}
  let params=unpack4x8snorm(atomicLoad(&pulse[k+5u]));
  return Taste(array<vec4f,2>(unpack4x8snorm(atomicLoad(&pulse[k+1u])),
                              unpack4x8snorm(atomicLoad(&pulse[k+2u]))),
    unpack4x8unorm(atomicLoad(&pulse[k+3u])),unpack4x8unorm(atomicLoad(&pulse[k+4u])),
    params.x,params.y,params.z);
}
fn attraction(h:Taste, other:u32)->f32 {
  if(!HAS_DIET){return 0.;}
  let kind=atomicLoad(&pulse[dietRow(other)])&7u;
  var score=h.choices[kind>>2u][kind&3u];
  let at=KIN+3u*other;
  if(h.affinity!=0. && sites[at].w>0.){
    let u=sites[at+1u]-h.a;
    let v=sites[at+2u]-h.b;
    let distance=(dot(u,u)+dot(v,v))*.125;
    score+=h.affinity*(1.-2.*smoothstep(.01,.2,distance));
  }
  return clamp(score,-1.,1.);
}`;
}

export async function createPreyPreferences(scene,biology) {
  const {fangView:view,bodyCapacity:count,device}=scene;
  if(!view)return;
  const genes=scene.storage(PREY_STORAGE,4*PREY_WORDS*count);
  const binding=layout+/* wgsl */`
@group(0) @binding(1) var<storage,read_write> diets:array<Diet>;`;
  await scene.onSpawn('Inherit prey preferences',[genes],binding+/* wgsl */`
fn spawn(job:Birth){
  var d=diets[job.parent];
  // Carry the predisposition, never an unrelated slot's experience.
  d.experience=array<f32,8>();
  for(var j=0u;j<4u;j++){
    d.taste[j]=clamp(d.taste[j]+2.*vary(0.,1600u+j,job.seed),-1.,1.);
    d.scentA[j]=clamp(vary(d.scentA[j],1604u+j,job.seed),0.,1.);
    d.scentB[j]=clamp(vary(d.scentB[j],1608u+j,job.seed),0.,1.);
  }
  d.response.x=clamp(vary(d.response.x,1612u,job.seed),-1.,0.);
  d.response.y=clamp(vary(d.response.y,1613u,job.seed),0.,1.);
  d.response.z=clamp(vary(d.response.z,1614u,job.seed),0.,1.);
  // Appetite can evolve independently of storage. Only growing another
  // gut increases the amount the body can keep or process.
  let change=vary(0.,1615u,job.seed);
  d.response.w=clamp(round(d.response.w*exp2(4.*change)),6.,${GUT_STORAGE}.);
  diets[job.child]=d;
}`);
  await scene.onRetire('Retire prey preferences',[genes],binding+`
fn retire(job:Birth){diets[job.parent]=Diet();}`);

  const slots=/* wgsl */`
@group(0) @binding(0) var<storage> animals:array<Animal>;
${binding}
`;
  // Count the same organs on load and at the opening of each tick.
  // Existing saves can contain far more raw prey than their anatomy holds.
  const tissues=/* wgsl */`
@group(0) @binding(2) var<storage> live:array<vec4f>;
@group(0) @binding(3) var<storage> pattern:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> digestion:array<f32>;
fn bank(i:u32)->u32 {return 14u*${count}u+4u*i;}`;
  const resources=[scene.records,genes,scene.live,scene.pattern,scene.tracked.get('Digestion')];
  const seed=await scene.kernel('Seed prey preferences',biology+slots+tissues+/* wgsl */`
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&animals)){return;}
  let span=animals[i].span;
  if(span.y==0u){return;}
  var guts=0u;
  for(var j=span.x;j<span.x+span.y;j++){
    guts+=u32(live[j].z>0. && pattern[j].z==${DIGESTER}.);
  }
  digestion[bank(i)]=min(digestion[bank(i)],f32(guts*${GUT_STORAGE}u));
  let key=scramble(animals[i].line.w^${scene.world.seed>>>0}u);
  let appetite=round(30.+60.*draw(key^1615u));
  // Older files with preferences stored 1 as the initialization marker.
  // Introduce only the missing gene, keeping learned scores and tastes.
  if(diets[i].response.w>0.){
    let inherited=diets[i].response.w;
    diets[i].response.w=select(clamp(inherited,6.,${GUT_STORAGE}.),appetite,inherited==1.);
    return;
  }
  var d=Diet();
  for(var j=0u;j<4u;j++){
    d.taste[j]=2.*draw(key^(1600u+j))-1.;
    d.scentA[j]=draw(key^(1604u+j));
    d.scentB[j]=draw(key^(1608u+j));
  }
  d.response=vec4f(-.15-.8*draw(key^1612u),draw(key^1613u),draw(key^1614u),appetite);
  diets[i]=d;
}`,resources);

  const scratch=/* wgsl */`
fn dietRow(i:u32)->u32 { return ${view.diets}u+${DECISION_WORDS}u*i; }`;
  const publish=await scene.kernel('Recognize living prey',biology+slots+tissues+scratch+/* wgsl */`
@group(0) @binding(5) var<storage,read_write> pulse:array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&animals)){return;}
  let span=animals[i].span;
  let k=dietRow(i);
  if(span.y==0u){pulse[k]=0u;return;}
  var kind=0u;
  var guts=0u;
  for(var j=span.x;j<span.x+span.y;j++){
    if(live[j].z<=0.){continue;}
    let role=pattern[j].z;
    if(role==${NodeType.PHOTOSYNTHETIC}.){kind|=1u;}
    if(role==${NodeType.EATER}.){kind|=2u;}
    if(role==${NodeType.PREDATOR}.){kind|=4u;}
    guts+=u32(role==${DIGESTER}.);
  }
  pulse[k]=8u|kind;
  // Only a living fang can consult these weights. Each combination of
  // characteristics is evaluated once, independent of local density.
  if((kind&4u)==0u){return;}
  // A final catch can overshoot the appetite threshold. The hard
  // limit on what fits is enforced independently during settlement.
  if(digestion[bank(i)]>=f32(guts)*diets[i].response.w){
    pulse[k]|=${SATIATED}u;
    return;
  }
  let d=diets[i];
  let base=vec4f(0.,d.taste.x,d.taste.y,d.taste.x+d.taste.y)*.6;
  for(var n=0u;n<2u;n++){
    let j=4u*n;
    let memory=vec4f(d.experience[j],d.experience[j+1u],d.experience[j+2u],d.experience[j+3u]);
    pulse[k+1u+n]=pack4x8snorm(base+select(-.5,.85,n==1u)*d.taste.z+memory);
  }
  pulse[k+3u]=pack4x8unorm(d.scentA);
  pulse[k+4u]=pack4x8unorm(d.scentB);
  pulse[k+5u]=pack4x8snorm(vec4f(.45*d.taste.w,d.response.x,d.response.z,0.));
}`,[...resources,view.events]);

  // Pool concurrent gains and injuries by opponent profile. An uneventful
  // tick changes nothing. Large transfers saturate instead of allowing a
  // single bite to outweigh all later experience.
  const learn=await scene.kernel('Update prey experience',layout+scratch+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> pulse:array<i32>;
@group(0) @binding(1) var<storage,read_write> diets:array<Diet>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&diets)){return;}
  let k=dietRow(i);
  if(pulse[k+6u]==0){return;}
  pulse[k+6u]=0;
  for(var j=0u;j<8u;j++){
    let net=pulse[k+8u+j];
    if(net==0){continue;}
    pulse[k+8u+j]=0;
    let value=f32(net)/65536.;
    let rate=diets[i].response.y*.45*(1.-exp(-abs(value)/12.));
    diets[i].experience[j]=mix(diets[i].experience[j],sign(value),rate);
  }
}`,[view.events,genes]);

  const groups=Math.ceil(count/64);
  return {
    open:pass=>publish(pass,groups),
    settle:pass=>learn(pass,groups),
    restored(){
      const e=device.createCommandEncoder();
      e.clearBuffer(view.events,4*view.diets);
      const pass=e.beginComputePass();
      seed(pass,groups);pass.end();
      device.queue.submit([e.finish()]);
    },
  };
}
