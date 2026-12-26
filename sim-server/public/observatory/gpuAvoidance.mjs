import { spatialGrid } from './gpuContacts.mjs';
import { digestionRecord, mouthActivity } from './gpuFood.mjs';
import { PREY_RANGE } from '../full-sim/js/classes/preyCourse.mjs';
import { DECISION_WORDS, SATIATED } from './gpuPrey.mjs';
import { greenGene, greenSampling } from './gpuGreenSense.mjs';

export const hunterLayout = /* wgsl */`
struct Hunter {
  span:vec4f, response:vec4f, tracking:vec4f, appetite:vec4f,
  // Last prey ID and three heritable traits in formerly unused words.
  previous:f32, avoid:f32, range:f32, strength:f32,
}`;

const near = PREY_RANGE/4;
const span = PREY_RANGE-near;
export const inheritAvoidance = /* wgsl */`
  if(mutated(1411u,job.seed)){ h.avoid=-h.avoid; }
  h.range=clamp(h.range+${span}.*vary(0.,1412u,job.seed),${near}.,${PREY_RANGE}.);
  h.strength=clamp(vary(h.strength,1413u,job.seed),0.,1.);`;

// Zero identifies an uninitialized record. A new world and a legacy
// archive draw the same starting traits for each ancestral slot. Never
// reshuffle living relatives or overwrite an inherited "off" on reopen.
export async function prepareAvoidance(scene,biology) {
  const data=scene.tracked.get('Pursuit inclinations and memory');
  if(!data)return;
  const seed=await scene.kernel('Initialize mouth and fang senses',biology+hunterLayout+greenGene+/* wgsl */`
@group(0) @binding(0) var<storage> animals:array<Animal>;
@group(0) @binding(1) var<storage,read_write> genes:array<Hunter>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&animals) || animals[i].span.y==0u){return;}
  let key=scramble(animals[i].line.w^${scene.world.seed>>>0}u);
  if(smell[i]==0.){smell[i]=select(sensitivity(key),1.,draw(key^1414u)<1./3.);}
  if(genes[i].avoid!=0.){return;}
  genes[i].avoid=select(-1.,1.,draw(key^1411u)<.5);
  genes[i].range=${near}.+${span}.*draw(key^1412u);
  genes[i].strength=.35+.65*draw(key^1413u);
}`,[scene.records,data,scene.greenResponse]);
  return ()=>{
    const encoder=scene.device.createCommandEncoder(), pass=encoder.beginComputePass();
    seed(pass,Math.ceil(scene.bodyCapacity/64));
    pass.end();
    scene.device.queue.submit([encoder.finish()]);
  };
}

// A sparse index of armed teeth keeps a mouth from rechecking every
// nearby leaf and projecting the same fang for every observer. Reuse each
// projection for green sensing. Both observations expire after this tick.
export async function createAvoidance(scene,contacts,genes,projection) {
  const {capacity:n, bodyCapacity:count, positions,live,tracked}=scene;
  const bodies=tracked.get('Digestion'), mouths=tracked.get('Mouths');
  if(!bodies || !mouths || !contacts.sites)return;
  const {buckets,wgsl}=spatialGrid(scene.width,scene.height,PREY_RANGE/2);
  const index=scene.storage('Working fang bins',4*(2+buckets+2*n+3*count),0,{save:false});
  const common=wgsl+contacts.familyWGSL+/* wgsl */`
const OWNER=CONTACT_NEXT+${n}u;
const SCENT=OWNER+${n}u;
@group(0) @binding(0) var<storage,read_write> grid:array<atomic<u32>>;
@group(0) @binding(1) var<storage> pos:array<vec4f>;
@group(0) @binding(2) var<storage> live:array<vec4f>;
@group(0) @binding(3) var<storage> sites:array<vec4f>;
fn image(d:vec2f)->vec2f { return d-floor(d/CONTACT_SPAN+.5)*CONTACT_SPAN; }
`;
  const shared=[index,positions,live,contacts.sites];
  const [clear,insert,steer]=await Promise.all([
    scene.kernel('Clear working fang bins',common+/* wgsl */`
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x<CONTACT_BUCKETS){atomicStore(&grid[contactBucket(id.x)],CONTACT_NONE);}
  if(id.x<${count}u){
    let k=SCENT+3u*id.x;
    atomicStore(&grid[k],0u);atomicStore(&grid[k+1u],0u);atomicStore(&grid[k+2u],0u);
  }
}`,[index]),
    scene.kernel('Index working fangs',common+projection+greenSampling(scene)+/* wgsl */`
@group(0) @binding(4) var<storage> traits:array<vec4f>;
@group(0) @binding(7) var<storage> decisions:array<u32>;
fn perp(v:vec2f)->vec2f {return vec2f(-v.y,v.x);}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=${n}u){return;}
  let tooth=project(i);
  if(tooth.reach<=0.){return;}
  let head=contactBucket(contactKey(contactBin(pos[i].xy)));
  let body=u32(traits[i].z);
  atomicStore(&grid[OWNER+i],2u*body+u32(tooth.spare));
  atomicStore(&grid[CONTACT_NEXT+i],atomicExchange(&grid[head],i));
  // Stop following prey plumes when full. Repulsion and another
  // animal's ability to see this tooth are independent of hunger.
  if(smell[body]>2. && (decisions[${scene.fangView.diets}u+${DECISION_WORDS}u*body]&${SATIATED}u)!=0u){return;}
  sampleGreen(body,pos[i].xy);
}`,[...shared,scene.traits,scene.green,scene.greenResponse,scene.fangView.events]),
    scene.kernel('Green scent and mouth avoidance',common+hunterLayout+digestionRecord+mouthActivity+/* wgsl */`
@group(0) @binding(4) var<storage> genes:array<Hunter>;
@group(0) @binding(5) var<storage> bodies:array<Body>;
@group(0) @binding(6) var<storage> mouths:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> cues:array<vec4f>;
fn followGreen(i:u32) {
  let k=SCENT+3u*i;
  let count=atomicLoad(&grid[k+2u]);
  if(count==0u){return;}
  let total=vec2i(bitcast<i32>(atomicLoad(&grid[k])),bitcast<i32>(atomicLoad(&grid[k+1u])));
  let vote=vec2f(total)/(65536.*f32(count));
  let weight=length(vote);
  if(weight==0.){return;}
  let turn=vec3f(vote/weight,0.);
  let b=bodies[i];
  for(var j=b.first;j<b.end;j++){
    if(live[j].z<=0.){continue;}
    let cue=cues[j];
    // Take available stroke from rhythm, sharing with movement already
    // requested by food, prey, spacing and habitat. Leave meal value intact.
    let share=weight/max(1.,weight+(1.-cue.z));
    cues[j]=vec4f(mix(cue.xyz,turn,share),cue.w);
  }
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=arrayLength(&genes)){return;}
  followGreen(i);
  let g=genes[i];
  if(g.avoid<=0. || g.strength<=0.){return;}
  let b=bodies[i];
  var best=g.range*g.range;
  var chosen=CONTACT_NONE;
  var away=vec2f();
  for(var k=b.fromMouth;k<b.toMouth;k++){
    let mouth=mouths[k];
    if(activity(b,mouth)<=0.){continue;}
    let p=pos[u32(mouth.x)].xy;
    let radius=sqrt(best);
    let lo=contactBin(p-radius);
    let hi=min(lo+CONTACT_DIMS,contactBin(p+radius)+vec2i(1));
    for(var y=lo.y;y<hi.y;y++){
      for(var x=lo.x;x<hi.x;x++){
        for(var q=contactFirst(vec2i(x,y));q!=CONTACT_NONE;q=contactNext(q)){
          let d=image(p-pos[q].xy);
          let d2=dot(d,d);
          if(d2>best || (d2==best && q>=chosen) || d2<=1e-12){continue;}
          let tag=atomicLoad(&grid[OWNER+q]);
          let other=tag/2u;
          if(other==i || ((tag&1u)!=0u && family(other,i))){continue;}
          best=d2; chosen=q; away=d;
        }
      }
    }
  }
  if(chosen==CONTACT_NONE){return;}
  // Blend into the same stroke as food, pursuit, spacing, terrain and
  // rhythm. Preserve the meal observation. Motors still pay for the work.
  let distance=sqrt(best);
  let gain=g.strength*(1.-smoothstep(.15*g.range,g.range,distance));
  let turn=vec3f(away/distance,0.);
  for(var j=b.first;j<b.end;j++){
    if(live[j].z<=0.){continue;}
    let cue=cues[j];
    cues[j]=vec4f(mix(cue.xyz,turn,gain),cue.w);
  }
}`,[...shared,genes,bodies,mouths,scene.cues]),
  ]);
  return pass=>{
    clear(pass,Math.ceil(Math.max(buckets,count)/64));
    insert(pass,Math.ceil(n/64));
    steer(pass,Math.ceil(count/64));
  };
}
