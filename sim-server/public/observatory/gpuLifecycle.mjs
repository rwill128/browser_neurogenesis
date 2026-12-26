import { DRAFT_BYTES, candidateLayout, variantWGSL, morphologyStorage, prepareEdits, copyPlan } from './gpuMorphology.mjs';
import { FOOD_YIELD } from '../full-sim/js/classes/provisions.mjs';
import { linksCost } from '../full-sim/js/engine/linkGenes.mjs';
import { DEEP_WATER } from '../full-sim/js/engine/deepPassage.mjs';

export const PERIOD = 8;
export const RECORD_WORDS = 32;
const JOB_BYTES=128;
// Separate short-lived jobs from permanent organism identity. A slot
// number (or an address in either arena) is never a parent identifier.
const abi = /* wgsl */`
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
  return job.edit.z>0u && k>=job.graft.z;
}
// Child indices are local. Source addresses include the parent base.
// A two-cell motif copies both tissues and both links as a unit.
fn sourcePoint(job:Birth,j:u32)->u32 {
  if(isNewPoint(job,j)){
    return job.src+select(job.edit.w,job.motif.y,job.motif.x==2u && (j-job.edit.x)%2u!=0u);
  }
  return job.src+j+select(0u,job.edit.y-job.edit.z,j>=job.edit.x);
}
fn sourceEdge(job:Birth,k:u32)->u32 {
  if(isNewEdge(job,k)){
    return job.edgeSrc+select(job.graft.x,job.motif.z,job.motif.x==2u && (k-job.graft.z)%2u!=0u);
  }
  return job.edgeSrc+k;
}
fn childLocal(job:Birth,local:u32)->u32 {
  return local+select(0u,job.edit.z-job.edit.y,local>=job.edit.x);
}
struct Batch { count:atomic<u32>, data:array<Birth> }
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
  extra:vec4f,   // tissue reserve capacity, growth interval, construction paid, grant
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
      const [a,r]=p.gpuBud??[0,0], base=cells[a].pos, axis=cells[r].pos;
      const angle=Math.atan2(base.y-axis.y,base.x-axis.x);
      const u=p.pos.x-base.x,v=p.pos.y-base.y, c=Math.cos(angle),s=Math.sin(angle);
      const st=b.stages.find(stage=>j>=stage.first && j<stage.end);
      if(j<b.core) radius=Math.max(radius,Math.hypot(x,y)+p.radius);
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

// A death or bite may invalidate a tip before it can be used as an
// attachment. Retract only a drained, newly wounded, distal bud.
function retirement(scene,contacts) {
  return scene.kernel('Retire exhausted bodies and injured tips',biology+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> animals:array<Animal>;
@group(0) @binding(1) var<storage,read_write> live:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> lost:Batch;
@group(0) @binding(3) var<storage> wounds:array<u32>;
@group(0) @binding(4) var<storage> clock:array<u32>;
@group(0) @binding(5) var<storage> plan:array<Cell>;
@group(0) @binding(6) var<storage,read_write> stats:array<atomic<u32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let slot=id.x; if(slot>=arrayLength(&animals)){return;}
  let b=animals[slot]; let s=b.span;
  if(s.y==0u){return;}
  if(live[s.x].z==0.){
    var job:Birth;
    job.parent=slot; job.src=s.x; job.n=s.y; job.edgeSrc=s.z; job.links=s.w;
    lost.data[atomicAdd(&lost.count,1u)]=job;
    animals[slot]=Animal(); return;
  }
  if(b.history.w!=0u){return;}
  for(var j=b.phase.x;j<b.phase.y;j++){
    let i=s.x+j;
    if(wounds[i]==0u || clock[0]+1u-wounds[i]>=${PERIOD}u || live[i].x>.02*live[i].y){continue;}
    var terminal=true;
    for(var k=j+1u;k<b.phase.y;k++){
      if(u32(plan[b.time.w+k].rest.z)==j){terminal=false;break;}
    }
    if(terminal){
      live[i]=vec4f(0.,live[i].y,0.,0.);
      animals[slot].history.w=j+1u;
      animals[slot].time.z=clock[0]+u32(plan[b.time.w+j].arm.w);
      atomicAdd(&stats[10],1u); break;
    }
  }
}`,[scene.records,scene.live,scene.lost,contacts.wounds,scene.clock,scene.plan,scene.stats]);
}

function proposals(scene,contacts,requests) {
  const cfg=scene.world.fluid.config;
  return scene.kernel('Find space for buds and offspring',biology+/* wgsl */`
${candidateLayout(scene)}
struct Program { cells:array<Cell,${scene.capacity}>, reef:array<f32> }
@group(0) @binding(0) var<storage,read_write> grid:array<atomic<u32>>;
@group(0) @binding(1) var<storage> pose:array<vec4f>;
@group(0) @binding(2) var<storage> live:array<vec4f>;
@group(0) @binding(3) var<storage> animals:array<Animal>;
@group(0) @binding(4) var<storage> plan:Program;
@group(0) @binding(5) var<storage> bed:array<vec2f>;
@group(0) @binding(6) var<storage,read_write> requests:Candidates;
@group(0) @binding(7) var<storage> shape:array<vec4f>;
${contacts.gridWGSL}
const F=${scene.fieldSize}u;
fn tile(p:vec2f)->u32 {
  let v=vec2u(fract(p/CONTACT_SPAN)*f32(F))%F;
  return v.x+v.y*F;
}
fn clearSite(p:vec2f,r:f32)->bool {
  if(plan.reef[tile(p)]<r){return false;}
  let low=contactBin(p-vec2f(r+contactReach()));
  let high=contactBin(p+vec2f(r+contactReach()));
  for(var y=low.y;y<=high.y;y++){
    for(var x=low.x;x<=high.x;x++){
      let bin=vec2i(x,y);
      for(var k=contactFirst(bin);k!=CONTACT_NONE;k=contactNext(k)){
        if(contactTooFar(k,bin)||live[k].z==0.){continue;}
        let d=delta(pose[k].xy-p,CONTACT_SPAN);
        let gap=r+shape[k].x;
        if(dot(d,d)<gap*gap){return false;}
      }
    }
  }
  return true;
}
fn ask(job:Birth) {requests.data[atomicAdd(&requests.count,1u)]=job;}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&animals)){return;}
  let b=animals[id.x]; let s=b.span;
  let now=bitcast<u32>(bed[0].x);
  if(s.y==0u){return;}
  let repair=b.history.w!=0u;
  let next=select(b.phase.y,b.history.w-1u,repair);
  var grow=now>=b.time.z && next<b.phase.z;
  if(grow){grow=repair||f32(now-b.time.x)*b.traits.z>=plan.cells[b.time.w+next].stage.x;}
  if(!grow && now<b.time.y){return;}
  let origin=pose[s.x].xy;
  var total=0.; var count=0.; var center=vec2f(0.);
  for(var k=s.x;k<s.x+b.phase.y;k++){
    if(live[k].z==0.){continue;}
    total+=live[k].x; count+=1.;
    center+=delta(pose[k].xy-origin,CONTACT_SPAN);
  }
  center=origin+center/count;
  let capacity=count*b.extra.x;
  var job:Birth;
  job.id=now; job.seed=tile(center); job.parent=id.x; job.src=s.x; job.n=s.y; job.edgeSrc=s.z; job.links=s.w;
  job.parentId=b.line.x; job.founder=b.line.w;
  if(grow){
    let row=plan.cells[b.time.w+next].stage;
    let end=select(u32(row.z),next+1u,repair);
    var cost=row.y;
    if(repair){
      var start=next;
      while(start>b.phase.x && plan.cells[b.time.w+start-1u].stage.z==row.z){start--;}
      cost/=row.z-f32(start);
    }
    if(total>=capacity*row.w && total>cost){
      var radius=0.; var ok=true;
      var buds:array<vec2f,8>;
      for(var j=next;j<end;j++){
        let c=plan.cells[b.time.w+j];
        let a=pose[s.x+u32(c.rest.z)].xy;
        let d=delta(a-pose[s.x+u32(c.rest.w)].xy,CONTACT_SPAN);
        if(dot(d,d)<1e-8){ok=false;break;}
        let p=a+turn(normalize(d),c.arm.xy*b.shape.x);
        if(!clearSite(p,c.arm.z+.15)){ok=false;break;}
        for(var h=next;h<j;h++){
          if(length(delta(buds[h-next]-p,CONTACT_SPAN))<c.arm.z+plan.cells[b.time.w+h].arm.z){ok=false;}
        }
        buds[j-next]=p;
        radius=max(radius,length(delta(center-p,CONTACT_SPAN))+c.arm.z);
      }
      if(ok){
        job.child=id.x; job.dst=next; job.edgeDst=end;
        job.place=vec4f(center,0.,0.);
        let grant=(total-cost)/(count+f32(end-next));
        job.bill=vec4f(grant,count*grant/total,cost,radius);
        ask(job); return;
      }
    }
  }
  if(now<b.time.y||total<capacity*b.traits.x||bed[1u+tile(center)].x>=${DEEP_WATER}){return;}
  job.edit=requests.drafts[id.x].edit;
  job.graft=requests.drafts[id.x].graft;
  job.motif=requests.drafts[id.x].motif;
  let cost=requests.drafts[id.x].price;
  let core=b.phase.x+job.edit.z-job.edit.y;
  job.n=s.y+job.edit.z-job.edit.y;
  job.links=s.w+job.edit.z-job.edit.y;
  let payment=capacity*${cfg.OFFSPRING_INITIAL_ENERGY_SHARE};
  let grant=min(payment,b.extra.x*f32(core));
  let fee=grant+cost.x;
  if(total<=fee){return;}
  let rnd=scramble(b.line.x^scramble(now)^${scene.world.seed>>>0}u);
  for(var tryNo=0u;tryNo<${cfg.OFFSPRING_PLACEMENT_ATTEMPTS}u;tryNo++){
    let angle=6.2831853*draw(rnd+tryNo*3u);
    let r=b.traits.w*(.5+.5*draw(rnd+tryNo*3u+1u));
    let pos=wrap(center+r*vec2f(cos(angle),sin(angle)),CONTACT_SPAN);
    if(bed[1u+tile(pos)].x>=${DEEP_WATER}){continue;}
    let spin=6.2831853*draw(rnd+tryNo*3u+2u);
    let dir=vec2f(cos(spin),sin(spin));
    var ok=true;
    for(var j=0u;j<core;j++){
      let c=plan.cells[sourcePoint(job,j)];
      var xy=c.rest.xy;
      if(moved(job,j)){xy=requests.drafts[id.x].tips[j-job.edit.x].xy;}
      if(!clearSite(pos+turn(dir,xy-cost.zw),c.arm.z+${cfg.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS})){ok=false;break;}
    }
    if(ok){
      job.child=0xffffffffu;
      job.place=vec4f(pos,dir);
      job.bill=vec4f(grant/f32(core),(total-fee)*(1.-${cfg.REPRODUCTION_ADDITIONAL_COST_FACTOR})/total,fee,cost.y);
      ask(job); return;
    }
  }
}`,[contacts.grid,scene.positions,scene.live,scene.records,scene.plan,scene.clock,requests,scene.traits]);
}

// Allocation processes only compacted requests. Keep the free body stack,
// packed point/edge bitmaps and a stamped reservation grid on the device.
// No speculative debit, no rollback and no host counter or fixed family quota.
function allocator(scene,requests,growth) {
  const {capacity:N,edgeCapacity:L,bodyCapacity:B,bodies,world,storage,width,height,fieldSize:F}=scene;
  const cfg=world.fluid.config;
  const pointMap=3+B, edgeMap=pointMap+Math.ceil(N/32), tiles=edgeMap+Math.ceil(L/32);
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
  for(var i=0u;i<retired;i++){
    let j=lost.data[i]; mark(points,j.src,j.n,false);mark(edges,j.edgeSrc,j.links,false);
    heap[3u+heap[0]]=j.parent;heap[0]++;
  }
  stats[1]-=retired;stats[4]+=retired;
  var births=0u;var grown=0u;var noCells=none;var noEdges=none;
  let count=atomicLoad(&proposals.count);
  for(var i=0u;i<count;i++){
    var j=proposals.data[i];
    if(!reserve(j,false)){continue;}
    if(j.child==j.parent){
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
    if(heap[0]==0u || j.n>=noCells || j.links>=noEdges){stats[8]++;continue;}
    let dst=find(points,${N}u,heap[1],j.n);
    let edge=find(edges,${L}u,heap[2],j.links);
    // Until another retirement, only requests at least this large
    // are known to fail. A smaller embryo can still use a short hole.
    if(dst==none){noCells=j.n;}
    if(edge==none){noEdges=j.links;}
    if(dst==none || edge==none){stats[8]++;continue;}
    mark(points,dst,j.n,true);mark(edges,edge,j.links,true);
    heap[1]=dst+j.n;heap[2]=edge+j.links;
    reserve(j,true);
    stomach[held]-=cover*${FOOD_YIELD};
    water[tile].w=max(0.,available-(debit-cover));
    heap[0]--;j.child=heap[3u+heap[0]];j.dst=dst;j.edgeDst=edge;
    j.seed=variant(j.id,j.parentId);
    j.id=stats[0];stats[0]++;
    if(j.seed!=0u){stats[7]++;}
    jobs.data[births]=j;births++;
  }
  stats[1]+=births;stats[2]=max(stats[1],stats[2]);stats[3]+=births;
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
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=atomicLoad(&growth.count)){return;}
  let job=growth.data[id.x];var b=animals[job.parent];
  for(var j=0u;j<b.phase.y;j++){live[job.src+j].x*=job.bill.y;}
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
  if(b.history.w!=0u){atomicAdd(&stats[6],1u);b.history.w=0u;}
  else {
    b.phase.y=job.edgeDst;
    atomicAdd(&stats[5],job.edgeDst-job.dst);
    if(b.line.z>0u){atomicAdd(&stats[12],job.edgeDst-job.dst);}
  }
  b.extra.y=plan[b.time.w+job.dst].arm.w;
  b.time.z=job.id+u32(b.extra.y);
  b.extra.z+=job.bill.z;
  animals[job.parent]=b;
}`,[growth,records,positions,live,plan,stats,previousPositions]);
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
  if(job.graft.w!=0u){
    atomicAdd(&stats[13],1u);
    atomicAdd(&stats[15],job.edit.z);
    atomicAdd(&stats[16],job.edit.y);
    if(job.motif.w>1u){atomicAdd(&stats[17],1u);}
    if(job.graft.w==3u){atomicAdd(&stats[18],1u);}
    if(job.graft.w==4u){atomicAdd(&stats[20],1u);}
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
  b.extra.z=0.;b.extra.w=job.bill.x*f32(core);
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
  animals[job.child]=b;
  atomicMax(&stats[9],b.line.z);
  for(var j=0u;j<p.span.y;j++){live[job.src+j].x*=job.bill.y;}
  for(var j=0u;j<job.n;j++){
    let dest=job.dst+j;
    let c=plan[b.time.w+j];
    let xy=job.place.xy+turn(job.place.zw,c.rest.xy);
    pose[dest]=vec4f(wrap(xy,span),0.,0.);
    live[dest]=vec4f(select(0.,job.bill.x,j<core),b.extra.x,select(0.,1.,j<core),0.);
  }
}`);
  await scene.onSpawn('Rebase offspring mesh',[records,traits,edges,headers,previousPositions,positions,requests],biology.slice(abi.length)+candidateLayout(scene)+size+/* wgsl */`
@group(0) @binding(1) var<storage> animals:array<Animal>;
@group(0) @binding(2) var<storage,read_write> traits:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> edges:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> headers:array<vec4u>;
@group(0) @binding(5) var<storage,read_write> prev:array<vec4f>;
@group(0) @binding(6) var<storage> pose:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> requests:Candidates;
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
    let uv=vec2u(edge.xy)-job.src;
    var ij=vec2u(childLocal(job,uv.x),childLocal(job,uv.y));
    var rest=edge.z*select(1.,b.shape.x/p.shape.x,max(ij.x,ij.y)>=b.phase.x);
    if(isNewEdge(job,k) || (job.graft.w==3u && k+1u==job.links)){
      let t=select(0u,k-job.graft.z,isNewEdge(job,k));
      ij=vec2u(u32(requests.drafts[job.parent].tips[t].z),job.edit.x+t);
      rest=length(delta(pose[job.dst+ij.x].xy-pose[job.dst+ij.y].xy,span));
    }
    // Keep the distal half in the old slot. Pruning restores both the
    // original endpoint and the original length, even after nested edits.
    if(job.graft.w==4u || job.graft.w==5u){
      for(var t=0u;t<job.edit.y+job.edit.z;t++){
        let tip=requests.drafts[job.parent].tips[t];
        if(abs(tip.w)!=f32(k+2u)){continue;}
        if(job.graft.w==4u){
          ij.x=job.edit.x+t;
          rest=length(delta(pose[job.dst+ij.x].xy-pose[job.dst+ij.y].xy,span));
        }else{
          ij.x=u32(tip.z);rest=tip.x;
        }
        break;
      }
    }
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
  const {storage,kernel,bodyCapacity:B,capacity:N,edgeCapacity:L}=scene;
  lineageData(scene);
  morphologyStorage(scene);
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
  const propose=await proposals(scene,contacts,requests);
  const allocate=await allocator(scene,requests,growth);
  // Downstream hooks index the child's actual edges and pose.
  const consumers=scene.spawnHooks.splice(0);
  const extend=await settlements(scene,growth,requests);
  scene.spawnHooks.push(...consumers);
  const groups=Math.ceil(B/64);
  return {
    encode(pass,tick) {
      if(tick%PERIOD)return;
      reset(pass,1);
      reap(pass,groups);
      for(const run of scene.retireHooks)run(pass,groups);
      contacts.buildGrid(pass);
      sketch(pass,groups);
      propose(pass,groups);
      allocate(pass,1);
      extend(pass,groups);
      for(const run of scene.spawnHooks)run(pass,groups);
      contacts.buildGrid(pass);
    },
    async census(readScene) {
      const snap=await readScene(scene,['records','stats','live','edges','clock']);
      const v=new Uint32Array(snap.stats.buffer), a=new Uint32Array(snap.records.buffer);
      let population=0,cells=0,links=0,juveniles=0,evolved=0;
      for(let i=0;i<a.length;i+=RECORD_WORDS) {
        if(!a[i+1]||!snap.live[4*a[i]+2])continue;
        population++;
        if(a[i+12]>a[i+15])evolved++;
        if(a[i+13]<a[i+14])juveniles++;
      }
      for(let i=2;i<snap.live.length;i+=4)cells+=snap.live[i];
      for(let i=0;i<snap.edges.length;i+=4){
        const x=snap.edges[i],y=snap.edges[i+1];
        if(x!==y && snap.live[4*x+2] && snap.live[4*y+2])links++;
      }
      return {tick:new Uint32Array(snap.clock.buffer)[0], population,cells,links,juveniles,
        peakPopulation:v[2],births:v[3],deaths:v[4]+v[1]-population,grown:v[5],regrown:v[6],
        mutations:v[7],capacityBlocked:v[8],maxGeneration:v[9],lostTips:v[10],mineralBlocked:v[11],
        descendantGrowth:v[12],evolved,structuralBirths:v[13],inheritedPlans:v[14],
        addedCells:v[15],prunedCells:v[16],repeatedBirths:v[17],reattachments:v[18],
        recursiveBirths:v[19],shaftSplits:v[20],shaftMerges:v[21],bodyCapacity:B,cellCapacity:N,edgeCapacity:L};
    }
  };
}
