import { heapLayout } from './gpuGrowth.mjs';
import { setupSeeds, createSeeds, seedJobsWGSL } from './gpuSeeds.mjs';
import { createSeedFeeding } from './gpuSeedFeeding.mjs';
import { createPreyPreferences } from './gpuPrey.mjs';
import { prepareAvoidance } from './gpuAvoidance.mjs';
import { vascularBinding, prepareFangRestore } from './gpuFangUpkeep.mjs';
import { createPopulationCensus } from './gpuPopulation.mjs';
import { DRAFT_BYTES, candidateLayout, variantWGSL, morphologyStorage, prepareEdits, copyPlan, VIOLET_POISON } from './gpuMorphology.mjs';
import { FOOD_YIELD } from '../full-sim/js/classes/provisions.mjs';
import { linksCost } from '../full-sim/js/engine/linkGenes.mjs';
import { collectCandidates, placeCandidates, hatchEdgeWGSL } from './gpuNursery.mjs';

export const PERIOD = 8;
export const RECORD_WORDS = 32;
const JOB_BYTES=128;
// Separate short-lived jobs from permanent organism identity. A slot
// number (or an address in either arena) is never a parent identifier.
const abi = seedJobsWGSL+/* wgsl */`
struct Birth {
  parent:u32, child:u32, src:u32, dst:u32,
  n:u32, edgeSrc:u32, edgeDst:u32, links:u32,
  founder:u32, id:u32, parentId:u32, seed:u32,
  place:vec4f, bill:vec4f,
  edit:vec4u,   // splice at, removed cells, inserted cells, first donor
  graft:vec4u,  // edge donor, parent's capacity and link count, edit kind
  motif:vec4u,  // repeat length, distal donor, distal edge donor, copy count
}
fn isNewPoint(job:Birth,j:u32)->bool {
  return j>=job.edit.x && j<job.edit.x+job.edit.z;
}
fn isNewEdge(job:Birth,k:u32)->bool {
  return (job.edit.z>0u || job.graft.w==8u) && k>=job.graft.z;
}
// An armor graft borrows an existing disk and spring for their geometry.
// Only its first generation needs to replace the donor's physiology.
fn isBlueBirth(job:Birth,j:u32)->bool {
  return (job.graft.w==7u || job.graft.w==11u) && isNewPoint(job,j);
}
fn isVioletBirth(job:Birth,j:u32)->bool {
  return job.graft.w==10u && isNewPoint(job,j);
}
// Child indices are local. Source addresses include the parent base.
// A two-cell motif copies both tissues and both links as a unit.
fn sourcePoint(job:Birth,j:u32)->u32 {
  if(isNewPoint(job,j)){
    return job.src+select(job.edit.w,job.motif.y,job.motif.x==2u && (j-job.edit.x)%2u!=0u);
  }
  return job.src+j+select(0u,job.edit.y-job.edit.z,j>=job.edit.x);
}
// Edit 6 changes organ identity only. Each bit names a local point,
// including unexpressed stages. Its mass, radius, anchors and age stay put.
// New organs differentiate in place. Their markers sit just beyond
// the two 32-bit masks' index space and are never read addresses.
const NEW_GUT=64u;
const NEW_SWIVEL=65u;
fn changesRole(job:Birth,j:u32)->bool {
  return job.graft.w==6u && (job.motif[j/32u] & (1u<<(j%32u)))!=0u;
}
fn isNewGut(job:Birth,j:u32)->bool {
  return job.motif.z==NEW_GUT && changesRole(job,j);
}
fn isNewSwivel(job:Birth,j:u32)->bool {
  return job.motif.z==NEW_SWIVEL && changesRole(job,j);
}
fn sourceTissue(job:Birth,j:u32)->u32 {
  if(job.motif.z<64u && changesRole(job,j)){
    return job.src+job.motif.z;
  }
  return sourcePoint(job,j);
}
fn sourceEdge(job:Birth,k:u32)->u32 {
  if(job.graft.w==8u && k>=job.graft.z){return job.edgeSrc+job.graft.x;}
  if(isNewEdge(job,k)){
    return job.edgeSrc+select(job.graft.x,job.motif.z,job.motif.x==2u && (k-job.graft.z)%2u!=0u);
  }
  return job.edgeSrc+k;
}
fn childLocal(job:Birth,local:u32)->u32 {
  return local+select(0u,job.edit.z-job.edit.y,local>=job.edit.x);
}
// Use a word of existing alignment padding to remember failed allocations.
struct Batch { count:atomic<u32>, pressure:u32, data:array<Birth> }
fn scramble(n:u32)->u32 {
  var v=n; v=(v^(v>>16u))*0x7feb352du;
  v=(v^(v>>15u))*0x846ca68bu; return v^(v>>16u);
}
fn draw(n:u32)->f32 {return f32(scramble(n)>>8u)/16777216.;}
fn mutated(locus:u32, seed:u32)->bool {return seed!=0u && draw(seed^locus)<.02;}
fn vary(value:f32,locus:u32,seed:u32)->f32 {
  return value+select(0.,.2*draw((seed^locus)+65537u)-.1,mutated(locus,seed));
}
`;

export function setupLifecycle(scene) {
  const {bodyCapacity:B,storage,kernel}=scene;
  if(scene.seedDispersal)setupSeeds(scene);
  scene.jobs=storage('Allocated offspring',16+B*JOB_BYTES);
  scene.lost=storage('Retired organisms',16+B*JOB_BYTES);
  scene.spawnHooks=[]; scene.retireHooks=[];
  function hook(entry,list,events) {
    return async (name,buffers,code)=>{
      const launch=await kernel(name,abi+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> events:Batch;
${code}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x<atomicLoad(&events.count)){ ${entry}(events.data[id.x]); }
}`,[events,...buffers]);
      list.push(launch);
    };
  }
  scene.onSpawn=hook('spawn',scene.spawnHooks,scene.jobs);
  scene.onRetire=hook('retire',scene.retireHooks,scene.lost);
}

// Records are mutable. Instructions use local coordinates in the parent's
// joint frame. Every birth writes an independent instruction range.
const biology = abi+/* wgsl */`
struct Animal {
  span:vec4u,    // cell base, reserved cells, edge base, reserved edges
  line:vec4u,    // lifetime id, parent id, generation, ancestral slot
  time:vec4u,    // born, next brood, next growth, instruction base
  phase:vec4u,   // hatch size, committed size, expression limit, ancestral core
  traits:vec4f,  // threshold, interbirth ticks, development rate, dispersal
  shape:vec4f,   // bud length multiplier, rigidity, link price, hatch radius
  history:vec4u, // births, last mutation, inherited mutation count, damage
  extra:vec4f,   // reserve capacity, first violet site (-index-1), construction paid, grant
}
struct Cell {
  rest:vec4f,    // initial offset, local anchor & reference
  arm:vec4f,     // displacement in attachment frame, radius, cooldown
  stage:vec4f,   // age, material cost, end exclusive, required reserve fraction
}
fn turn(d:vec2f,v:vec2f)->vec2f {return d.x*v+d.y*vec2f(-v.y,v.x);}
fn delta(d:vec2f,span:vec2f)->vec2f {return d-span*round(d/span);}
fn wrap(x:vec2f,span:vec2f)->vec2f {return x-span*floor(x/span);}
`;

function lineageData(scene) {
  const {bodies,bodyCapacity:B,capacity:N,world,storage,width,height,fieldSize:F}=scene;
  const raw=new Uint32Array(B*RECORD_WORDS), floats=new Float32Array(raw.buffer);
  const plan=new Float32Array(N*12+4*Math.ceil(F*F/4));
  const wrap=(d,w)=>d-w*Math.round(d/w);
  let first=0,edge=0,maxId=0;
  for(const [slot,b] of bodies.entries()) {
    const cells=b.massPoints, n=cells.length, o=slot*RECORD_WORDS;
    const center=b.getAveragePosition ? world.population[slot].getAveragePosition() : cells[0].pos;
    const cooldown=b.effectiveReproductionCooldown;
    raw.set([first,n,edge,b.springs.length,b.id,0xffffffff,b.generation??0,slot,
      world.tick,world.tick+cooldown,world.tick,first,b.core,b.core,n,b.core],o);
    let radius=0;
    for(const [j,p] of cells.entries()) {
      const x=wrap(p.pos.x-center.x,width), y=wrap(p.pos.y-center.y,height);
      if(j<b.core) radius=Math.max(radius,Math.hypot(x,y)+p.radius);
      // A prebuilt gland uses the same local anchor and spring indices
      // as an inherited one written by copyPlan.
      if(p.nodeType===VIOLET_POISON) {
        if(!floats[o+29])floats[o+29]=-1-j;
        const k=b.springs.findIndex(e=>e.p2===p || e.p1===p);
        const e=b.springs[k];
        if(!e)throw Error('Poison gland needs a supporting stem');
        const a=cells.indexOf(e.p2===p ? e.p1 : e.p2);
        plan.set([x,y,a,k,0,0,p.radius],(first+j)*12);
        continue;
      }
      const [a,r]=p.gpuBud??[0,0], base=cells[a].pos, axis=cells[r].pos;
      const angle=Math.atan2(base.y-axis.y,base.x-axis.x);
      const u=p.pos.x-base.x,v=p.pos.y-base.y, c=Math.cos(angle),s=Math.sin(angle);
      const st=b.stages.find(stage=>j>=stage.first && j<stage.end);
      plan.set([x,y,a,r,c*u+s*v,c*v-s*u,p.radius,st?.interval??0,
        st?.age??0,st?.cost??0,st?.end??0,st?.threshold??0],(first+j)*12);
    }
    floats.set([b.reproductionEnergyThreshold/b.currentMaxEnergy,cooldown,1,b.offspringSpawnRadius,
      1,1,linksCost(world.population[slot].springs),radius],o+16);
    floats[o+28]=b.currentMaxEnergy/b.core;
    maxId=Math.max(maxId,b.id);
    first+=n; edge+=b.springs.length;
  }
  // Conservative local clearance from fixed reefs at each terrain texel.
  const reef=plan.subarray(N*12);
  reef.fill(1e6);
  for(const rock of world.rocks??[]) {
    const dx=width/F, dy=height/F, pad=Math.hypot(dx,dy)/2;
    const range=rock.radius+pad+16;
    for(let y=Math.floor((rock.y-range)/dy);y<=(rock.y+range)/dy;y++)
      for(let x=Math.floor((rock.x-range)/dx);x<=(rock.x+range)/dx;x++) {
        const i=(y+F)%F*F+(x+F)%F;
        reef[i]=Math.min(reef[i],Math.hypot((x+.5)*dx-rock.x,(y+.5)*dy-rock.y)-rock.radius-pad);
      }
  }
  if(!plan.every(Number.isFinite)||!floats.subarray(0,bodies.length*RECORD_WORDS)
    .every((v,k)=>k%RECORD_WORDS<16||Number.isFinite(v))) throw Error('Invalid growth plan');
  scene.records=storage('Genealogy and life history',raw);
  scene.plan=storage('Inherited construction plans',plan);
  const counters=new Uint32Array(24);
  counters.set([maxId+1,bodies.length,bodies.length]);
  scene.stats=storage('Birth and death totals',counters);
}

// The first cell can be consumed while the rest of the body survives.
// A missing cell keeps its capacity and plan for offspring, but only a
// still-living, exhausted distal bud can enter ordinary tip repair.
function retirement(scene,contacts) {
  return scene.kernel('Retire exhausted bodies and injured tips',biology+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> animals:array<Animal>;
@group(0) @binding(1) var<storage,read_write> live:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> lost:Batch;
@group(0) @binding(3) var<storage> wounds:array<u32>;
@group(0) @binding(4) var<storage> clock:array<u32>;
@group(0) @binding(5) var<storage> plan:array<Cell>;
@group(0) @binding(6) var<storage,read_write> stats:array<atomic<u32>>;
${vascularBinding(scene)}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let slot=id.x; if(slot>=arrayLength(&animals)){return;}
  let b=animals[slot]; let s=b.span;
  if(s.y==0u || b.phase.y==0u){return;}
  // A pending bud repair cannot use a joint lost in a later bite.
  // Release its place in the queue for growth on surviving branches.
  var repair=b.history.w;
  if(repair!=0u){
    let frame=vec2u(plan[b.time.w+repair-1u].rest.zw);
    if(live[s.x+frame.x].z==0. || live[s.x+frame.y].z==0.){
      repair=0u;
      animals[slot].history.w=0u;
    }
  }
  // Check the compact wound timestamps before loading cell state. A
  // missing leaf changes the fraction of the body supporting its fangs.
  var reprice=false;
  for(var j=0u;j<b.phase.y;j++){
    let i=s.x+j;
    if(wounds[i]==0u || clock[0]+1u-wounds[i]>=${PERIOD}u){continue;}
    if(live[i].z==0.){
      if(live[i].y>0.){reprice=true;}
      continue;
    }
    if(j<b.phase.x || repair!=0u || live[i].x>.02*live[i].y){continue;}
    var terminal=true;
    for(var k=j+1u;k<b.phase.y;k++){
      if(u32(plan[b.time.w+k].rest.z)==j){terminal=false;break;}
    }
    if(terminal){
      live[i]=vec4f(0.,live[i].y,0.,0.);
      reprice=true;
      animals[slot].history.w=j+1u;
      animals[slot].time.z=clock[0]+u32(plan[b.time.w+j].arm.w);
      atomicAdd(&stats[10],1u); break;
    }
  }
  // Check after retraction in case the tip was the last living tissue.
  // A shell or an armed poison gland cannot sustain a body on its own.
  var survivor=s.x;
  while(survivor<s.x+b.phase.y && (live[survivor].z==0. || live[survivor].y==0.)){survivor++;}
  if(survivor==s.x+b.phase.y){
    var job:Birth;
    job.parent=slot; job.src=s.x; job.n=s.y; job.edgeSrc=s.z; job.links=s.w;
    lost.data[atomicAdd(&lost.count,1u)]=job;
    animals[slot]=Animal(); return;
  }
  if(reprice){priceFangs(s.x,s.y);}
}`,[scene.records,scene.live,scene.lost,contacts.wounds,scene.clock,scene.plan,scene.stats,scene.metabolism].filter(Boolean));
}

// Allocation processes only compacted requests. Keep the free body stack,
// packed point/edge bitmaps and a stamped reservation grid on the device.
// No speculative debit, no rollback and no host counter or fixed family quota.
function allocator(scene,requests,growth) {
  const {capacity:N,edgeCapacity:L,bodyCapacity:B,bodies,world,storage,width,height,fieldSize:F}=scene;
  const cfg=world.fluid.config;
  const {points:pointMap,edges:edgeMap,tiles}=heapLayout(scene);
  const cols=Math.ceil(width/16),rows=Math.ceil(height/16);
  const data=new Uint32Array(tiles+cols*rows);
  data.set([B-bodies.length,scene.points.length,scene.links.length]);
  for(let i=0;i<data[0];i++)data[3+i]=B-i-1;
  for(const [base,n] of [[pointMap,scene.points.length],[edgeMap,scene.links.length]])
    for(let j=0;j<n;j++)data[base+(j>>5)]|=1<<(j&31);
  scene.arena=storage('Mesh allocator',data);
  return scene.kernel('Settle nursery reservations and allocate meshes',abi+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> heap:array<u32>;
@group(0) @binding(1) var<storage,read_write> stats:array<u32>;
@group(0) @binding(2) var<storage,read_write> lost:Batch;
@group(0) @binding(3) var<storage,read_write> proposals:Batch;
@group(0) @binding(4) var<storage,read_write> jobs:Batch;
@group(0) @binding(5) var<storage,read_write> growth:Batch;
@group(0) @binding(6) var<storage,read_write> water:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> stomach:array<f32>;
${variantWGSL(scene)}
const points=${pointMap}u; const edges=${edgeMap}u;
const none=0xffffffffu;
fn mark(base:u32,start:u32,n:u32,on:bool){
  for(var j=start;j<start+n;j++){
    let i=base+(j>>5u); let bit=1u<<(j&31u);
    heap[i]=select(heap[i]&(~bit),heap[i]|bit,on);
  }
}
// Next fit. A search past the end may wrap, an organism never straddles it.
fn find(base:u32,capacity:u32,head:u32,n:u32)->u32 {
  if(n==0u){return 0u;}
  var j=head; var run=0u;
  for(var scan=0u;scan<capacity+n;){
    if(j>=capacity){j=0u;run=0u;}
    let bits=heap[base+(j>>5u)];
    if((bits&(1u<<(j&31u)))==0u){
      run++; if(run==n){return j+1u-n;}
      j++;scan++;
    }else{
      run=0u;let skip=min(32u-(j&31u),countTrailingZeros((~bits)>>(j&31u)));
      j+=skip;scan+=skip;
    }
  }
  return none;
}
fn reserve(job:Birth, commit:bool)->bool {
  let dim=vec2i(${cols},${rows});
  let scale=vec2f(dim)/vec2f(${width},${height});
  let p=job.place.xy; let r=vec2f(job.bill.w+.5);
  let lo=vec2i(floor((p-r)*scale));let hi=vec2i(floor((p+r)*scale));
  for(var y=lo.y;y<=hi.y;y++){
    for(var x=lo.x;x<=hi.x;x++){
      let bin=vec2u((vec2i(x,y)+dim)%dim);
      let i=${tiles}u+bin.x+bin.y*${cols}u;
      if(commit){heap[i]=job.id;}
      else if(heap[i]==job.id){return false;}
    }
  }
  return true;
}
@compute @workgroup_size(1)
fn main(){
  let retired=atomicLoad(&lost.count);
  var eaten=0u;
  for(var i=0u;i<retired;i++){
    let j=lost.data[i]; mark(points,j.src,j.n,false);mark(edges,j.edgeSrc,j.links,false);
    eaten+=u32(j.child==RELEASE);
    heap[3u+heap[0]]=j.parent;heap[0]++;
  }
  stats[1]-=retired;stats[4]+=retired-eaten;
  var births=0u;var grown=0u;var noCells=none;var noEdges=none;
  let count=atomicLoad(&proposals.count);
  for(var i=0u;i<count;i++){
    var j=proposals.data[i];
    if(j.n==0u || !reserve(j,false)){continue;}
    if(j.child==j.parent){
      if(j.graft.w==SPROUT){stats[3]++;}
      reserve(j,true);growth.data[grown]=j;grown++;
      continue;
    }
    let cell=vec2u(fract(j.place.xy/vec2f(${width},${height}))*${F})%${F}u;
    let tile=cell.x+cell.y*${F}u; let available=water[tile].w;
    let debit=f32(${cfg.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING});
    let shortfall=debit*clamp(1.-water[j.seed].w/${cfg.REPRO_RESOURCE_MIN_NUTRIENT},0.,1.);
    let cover=max(shortfall,debit-available);
    let held=14u*j.parent+11u;
    if(stomach[held]<cover*${FOOD_YIELD}){stats[11]++;continue;}
    if(heap[0]==0u){jobs.pressure|=1u;stats[8]++;continue;}
    if(j.n>=noCells || j.links>=noEdges){stats[8]++;continue;}
    let dst=find(points,${N}u,heap[1],j.n);
    let edge=find(edges,${L}u,heap[2],j.links);
    // Until another retirement, only requests at least this large
    // are known to fail. A smaller embryo can still use a short hole.
    if(dst==none){noCells=j.n;jobs.pressure|=2u;}
    if(edge==none){noEdges=j.links;jobs.pressure|=4u;}
    if(dst==none || edge==none){stats[8]++;continue;}
    mark(points,dst,j.n,true);mark(edges,edge,j.links,true);
    heap[1]=dst+j.n;heap[2]=edge+j.links;
    reserve(j,true);
    // Preserve the route through slot assignment. The release clearance
    // radius is no longer needed by the inheritance hooks.
    if(j.child==RELEASE){j.bill.w=-1.;}else{stats[3]++;}
    stomach[held]-=cover*${FOOD_YIELD};
    water[tile].w=max(0.,available-(debit-cover));
    heap[0]--;j.child=heap[3u+heap[0]];j.dst=dst;j.edgeDst=edge;
    j.seed=variant(j.id,j.parentId);
    j.id=stats[0];stats[0]++;
    if(j.seed!=0u){stats[7]++;}
    jobs.data[births]=j;births++;
  }
  stats[1]+=births;
  ${scene.seeds ? '' : 'stats[2]=max(stats[1],stats[2]);'}
  atomicStore(&jobs.count,births);atomicStore(&growth.count,grown);
}`,[scene.arena,scene.stats,scene.lost,requests,scene.jobs,growth,scene.flow,scene.tracked.get('Digestion')]);
}

async function settlements(scene,growth,requests) {
  const {records,positions,live,plan,clock,stats,headers,traits,edges,cues,forces,previousPositions}=scene;
  const size=`const span=vec2f(${scene.width},${scene.height});`;
  await scene.onRetire('Release mesh',[headers,traits,edges,live],/* wgsl */`
@group(0) @binding(1) var<storage,read_write> headers:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> traits:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> edges:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> live:array<vec4f>;
fn retire(job:Birth) {
  headers[job.parent]=vec4u(0u);
  for(var i=job.src;i<job.src+job.n;i++){traits[i]=vec4f(0.);live[i]=vec4f(0.);}
  for(var i=job.edgeSrc;i<job.edgeSrc+job.links;i++){edges[i]=vec4f(0.);}
}`);
  // Divide funding only among the tissue that exists. Assign every bud
  // its parent's instantaneous velocity in the current joint frame.
  const extend=await scene.kernel('Pay for and extend joint groups',biology+size+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> growth:Batch;
@group(0) @binding(1) var<storage,read_write> animals:array<Animal>;
@group(0) @binding(2) var<storage,read_write> pose:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> live:array<vec4f>;
@group(0) @binding(4) var<storage> plan:array<Cell>;
@group(0) @binding(5) var<storage,read_write> stats:array<atomic<u32>>;
@group(0) @binding(6) var<storage,read_write> prior:array<vec4f>;
${vascularBinding(scene)}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=atomicLoad(&growth.count)){return;}
  let job=growth.data[id.x];var b=animals[job.parent];
  if(job.graft.w==SPROUT){
    // Paid for at conception. Only the remaining reserve opens with
    // the seed. Passive armor and poison never acquire an energy share.
    var stores=0u;
    for(var j=0u;j<b.phase.x;j++){stores+=u32(live[job.src+j].y>0.);}
    let grant=job.bill.x/f32(max(1u,stores));
    for(var j=0u;j<job.n;j++){
      let k=job.src+j;
      pose[k]=vec4f(wrap(job.place.xy+turn(job.place.zw,plan[k].rest.xy),span),0.,0.);
      prior[k]=pose[k];
      if(j<b.phase.x){
        live[k].x=select(0.,grant,live[k].y>0.);
        live[k].z=1.;
      }
    }
    b.extra.w=job.bill.x;
    b.phase.y=b.phase.x;
    b.time=vec4u(job.id,job.id+u32(b.traits.y),job.id,job.src);
    animals[job.parent]=b;
    priceFangs(job.src,job.n);
    return;
  }
  for(var j=0u;j<b.phase.y;j++){live[job.src+j].x*=job.bill.y;}
  // Repair reopens one terminal in the pose approved by the nursery.
  // The ordinary growth schedule and any pending bud repair stay intact.
  if(job.graft.w==10u){
    let i=job.src+job.dst;
    let anchor=job.src+u32(plan[i].rest.z);
    pose[i]=vec4f(wrap(job.place.zw,span),pose[anchor].zw);
    prior[i]=pose[i];
    live[i]=vec4f(0.,0.,1.,-1.);
    animals[job.parent].extra.z+=job.bill.z;
    atomicAdd(&stats[6],1u);
    return;
  }
  for(var j=job.dst;j<job.edgeDst;j++){
    let c=plan[b.time.w+j];
    let a=pose[job.src+u32(c.rest.z)];
    let axis=pose[job.src+u32(c.rest.w)].xy;
    let xy=a.xy+turn(normalize(delta(a.xy-axis,span)),c.arm.xy*b.shape.x);
    pose[job.src+j]=vec4f(wrap(xy,span),a.zw);
    // No sweep from a dormant cell’s stale position across the basin.
    prior[job.src+j]=pose[job.src+j];
    live[job.src+j]=vec4f(job.bill.x,b.extra.x,1.,0.);
  }
  priceFangs(job.src,b.span.y);
  if(b.history.w!=0u){atomicAdd(&stats[6],1u);b.history.w=0u;}
  else {
    b.phase.y=job.edgeDst;
    atomicAdd(&stats[5],job.edgeDst-job.dst);
    if(b.line.z>0u){atomicAdd(&stats[12],job.edgeDst-job.dst);}
  }
  b.time.z=job.id+u32(plan[b.time.w+job.dst].arm.w);
  b.extra.z+=job.bill.z;
  animals[job.parent]=b;
}`,[growth,records,positions,live,plan,stats,previousPositions,scene.metabolism].filter(Boolean));
  await copyPlan(scene,requests,biology.slice(abi.length));
  await scene.onSpawn('Inherit growth schedule and fund embryo',[records,positions,live,plan,clock,stats,requests],biology.slice(abi.length)+candidateLayout(scene)+size+/* wgsl */`
@group(0) @binding(1) var<storage,read_write> animals:array<Animal>;
@group(0) @binding(2) var<storage,read_write> pose:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> live:array<vec4f>;
@group(0) @binding(4) var<storage> plan:array<Cell>;
@group(0) @binding(5) var<storage> clock:array<u32>;
@group(0) @binding(6) var<storage,read_write> stats:array<atomic<u32>>;
@group(0) @binding(7) var<storage,read_write> requests:Candidates;
fn spawn(job:Birth) {
  var p=animals[job.parent]; let now=clock[0];
  p.history.x++;p.time.y=now+u32(p.traits.y);
  animals[job.parent]=p;
  let core=p.phase.x+job.edit.z-job.edit.y;
  if(job.graft.w==6u){
    atomicAdd(&stats[22],1u);
    atomicAdd(&stats[23],job.motif.w);
  }else if(job.graft.w!=0u){
    atomicAdd(&stats[13],1u);
    atomicAdd(&stats[15],job.edit.z);
    atomicAdd(&stats[16],job.edit.y);
    if(job.motif.w>1u){atomicAdd(&stats[17],1u);}
    if(job.graft.w==3u){atomicAdd(&stats[18],1u);}
    if(job.graft.w==4u || job.graft.w==11u){atomicAdd(&stats[20],1u);}
    if(job.graft.w==5u){atomicAdd(&stats[21],1u);}
    if(job.edit.z>0u){
      for(var t=0u;t<job.edit.z;t+=job.motif.x){
        if(u32(requests.drafts[job.parent].tips[t].z)>=p.phase.w){atomicAdd(&stats[19],1u);break;}
      }
    }
  }
  if(min(core,p.phase.x)>p.phase.w){atomicAdd(&stats[14],1u);}
  var b=p;
  b.span=vec4u(job.dst,job.n,job.edgeDst,job.links);
  b.line=vec4u(job.id,job.parentId,p.line.z+1u,job.founder);
  b.history=vec4u(0u,job.seed,p.history.z+select(0u,1u,job.seed!=0u),0u);
  b.phase=vec4u(core,core,p.phase.z+job.edit.z-job.edit.y,p.phase.w);
  b.time.w=job.dst;
  b.shape=vec4f(p.shape.xy,requests.drafts[job.parent].price.xy);
  b.extra.y=0.;b.extra.z=0.;b.extra.w=0.;
  if(job.seed!=0u) {
    // Perturb the inherited reproductive interval on each variant, then
    // vary independent traits. A terminal stage can switch off or return.
    let m=job.seed;
    let sign=select(-1.,1.,draw(m)<.5);
    b.traits.y=clamp(p.traits.y*(1.+sign*(.01+.09*draw(m+1u))),60.,6000.);
    b.traits.x=clamp(vary(p.traits.x,23u,m),.4,1.);
    b.traits.z=clamp(p.traits.z*(.8+.4*draw(m+2u)),.25,4.);
    b.traits.w=clamp(p.traits.w*(.9+.2*draw(m+3u)),3.,120.);
    b.shape.x=clamp(p.shape.x*(.95+.1*draw(m+4u)),.85,1.25);
    b.shape.y=clamp(p.shape.y*(.95+.1*draw(m+5u)),.75,1.25);
    if(draw(m+6u)<.25 && job.n>core){
      if(b.phase.z<job.n && (b.phase.z==core||draw(m+7u)<.5)){
        b.phase.z=u32(plan[b.time.w+b.phase.z].stage.z);
      }else{
        var end=b.phase.z;
        while(end>core && u32(plan[b.time.w+end-1u].stage.z)==b.phase.z){end--;}
        b.phase.z=end;
      }
    }
  }
  b.time=vec4u(now,now+u32(b.traits.y),now,job.dst);
  atomicMax(&stats[9],b.line.z);
  for(var j=0u;j<p.span.y;j++){live[job.src+j].x*=job.bill.y;}
  for(var j=0u;j<job.n;j++){
    let dest=job.dst+j;
    let c=plan[b.time.w+j];
    let xy=job.place.xy+turn(job.place.zw,c.rest.xy);
    pose[dest]=vec4f(wrap(xy,span),0.,0.);
    let donor=live[sourcePoint(job,j)];
    let violet=isVioletBirth(job,j) || donor.w<0.;
    if(violet && b.extra.y==0.){b.extra.y=-1.-f32(j);}
    let passive=isBlueBirth(job,j) || violet || donor.y==0.;
    let grant=select(0.,job.bill.x,j<core && !passive);
    // Offspring inherit the gland, never the parent's missing part.
    live[dest]=vec4f(grant,select(b.extra.x,0.,passive),select(0.,1.,j<core),select(0.,-1.,violet));
    b.extra.w+=grant;
  }
  animals[job.child]=b;
}`);
  await scene.onSpawn('Rebase offspring mesh',[records,traits,edges,headers,previousPositions,positions,requests],biology.slice(abi.length)+candidateLayout(scene)+size+/* wgsl */`
@group(0) @binding(1) var<storage> animals:array<Animal>;
@group(0) @binding(2) var<storage,read_write> traits:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> edges:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> headers:array<vec4u>;
@group(0) @binding(5) var<storage,read_write> prev:array<vec4f>;
@group(0) @binding(6) var<storage> pose:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> requests:Candidates;
${hatchEdgeWGSL}
fn spawn(job:Birth){
  let p=animals[job.parent]; let b=animals[job.child];
  headers[job.child]=vec4u(job.dst,job.n,headers[job.parent].zw);
  for(var j=0u;j<job.n;j++){
    let tissue=traits[sourcePoint(job,j)];
    traits[job.dst+j]=vec4f(tissue.xy,f32(job.child),tissue.w);
    prev[job.dst+j]=pose[job.dst+j];
  }
  for(var k=0u;k<job.links;k++){
    let edge=edges[sourceEdge(job,k)];
    let socket=hatchEdge(job,k);
    let ij=socket.ends;
    var rest=socket.rest;
    if(rest<0.){rest=edge.z*select(1.,b.shape.x/p.shape.x,max(ij.x,ij.y)>=b.phase.x);}
    else if(rest==0.){rest=length(delta(pose[job.dst+ij.x].xy-pose[job.dst+ij.y].xy,span));}
    edges[job.edgeDst+k]=vec4f(vec2f(ij+job.dst),rest,edge.w*(b.shape.y/p.shape.y));
  }
}`);
  await scene.onSpawn('Clear newborn motor signals',[cues,forces],/* wgsl */`
@group(0) @binding(1) var<storage,read_write> cues:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> forces:array<vec4f>;
fn spawn(job:Birth) {
  for(var j=job.dst;j<job.dst+job.n;j++){cues[j]=vec4f(0.);forces[j]=vec4f(0.);}
}`);
  return extend;
}

export async function createLifecycle(scene,contacts) {
  const {storage,kernel,bodyCapacity:B}=scene;
  lineageData(scene);
  morphologyStorage(scene);
  const prey=await createPreyPreferences(scene,biology);
  const requests=storage('Development and brood requests',16+(JOB_BYTES+DRAFT_BYTES)*B);
  const growth=storage('Tissue purchases',16+JOB_BYTES*B);
  const reset=await kernel('Reset lifecycle lists',abi+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> requests:Batch;
@group(0) @binding(1) var<storage,read_write> lost:Batch;
@compute @workgroup_size(1)
fn main(){atomicStore(&requests.count,0u);atomicStore(&lost.count,0u);}
`,[requests,scene.lost]);
  const reap=await retirement(scene,contacts);
  const sketch=await prepareEdits(scene,requests,biology);
  const collect=await collectCandidates(scene,requests,biology,contacts.wounds,PERIOD);
  const place=await placeCandidates(scene,contacts,requests,biology);
  const allocate=await allocator(scene,requests,growth);
  // Downstream hooks index the child's actual edges and pose.
  const consumers=scene.spawnHooks.splice(0);
  const extend=await settlements(scene,growth,requests);
  scene.spawnHooks.push(...consumers);
  const seeds=scene.seeds && await createSeeds(scene,biology,requests,growth);
  const feed=scene.seedSight && await createSeedFeeding(scene);
  const groups=Math.ceil(B/64);
  const seedAvoidance=await prepareAvoidance(scene,biology);
  const restoreFangs=await prepareFangRestore(scene);
  return {
    encode(pass,tick) {
      if(tick%PERIOD){seeds?.drift(pass);return;}
      reset(pass,1);
      feed?.(pass);
      seeds?.inspect(pass);
      reap(pass,groups);
      for(const run of scene.retireHooks)run(pass,groups);
      contacts.buildGrid(pass);
      contacts.buildSegments(pass);
      sketch(pass,groups);
      collect(pass,groups);
      place(pass,groups);
      allocate(pass,1);
      extend(pass,groups);
      for(const run of scene.spawnHooks)run(pass,groups);
      seeds?.finish(pass);
      seeds?.drift(pass);
      contacts.buildGrid(pass);
    },
    prey,
    restored(needsSeedGenes=false){
      restoreFangs?.(); seedAvoidance?.(); prey?.restored();
      if(needsSeedGenes)seeds?.backfill();
    },
    census:await createPopulationCensus(scene,biology),
  };
}
