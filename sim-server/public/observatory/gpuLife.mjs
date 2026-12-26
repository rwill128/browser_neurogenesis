import { bodyKernel } from './gpuBodyDispatch.mjs';
import { TRANSPORT_INTERVAL, RECOVERY_INTERVAL, RECOVERY_SHARE } from './solute.mjs';
import { createGreenTransport, greenLight, publishGreen } from './gpuGreen.mjs';
import { leafLinkWGSL } from './gpuLeafLinks.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { tissueBasalRate } from '../full-sim/js/classes/weaponGenes.mjs';
import { membraneUpkeep } from '../full-sim/js/classes/membrane.mjs';
import { machineryCost } from '../full-sim/js/classes/recycling.mjs';
import { linkTransport } from '../full-sim/js/engine/circulation.mjs';
import { fangUpkeepFactor, fangUpkeepWGSL } from './gpuFangUpkeep.mjs';
import { indexSpringsWGSL } from './gpuElastic.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';

// Each passive tip and its attached strut draw one combined upkeep bill.
const BLUE_UPKEEP_SHARE = .1, VIOLET_UPKEEP_SHARE = .4;
const feedingFang = p => p.nodeType===NodeType.PREDATOR && !p.thorn;
const passive = p => p.nodeType===BLUE_ARMOR || p.nodeType===VIOLET_POISON;

// The same four periodic, bilinear claims per leaf as solarBudget.mjs.
// All leaves (including neighbours on the same plant) enter before payout.
export async function createGpuLife(scene) {
  const {bodies,points,links,world,width,height,fieldSize:n,storage,kernel} = scene;
  const cfg = world.fluid.config;
  const blueUpkeep = cfg.BASE_NODE_EXISTENCE_COST*BLUE_UPKEEP_SHARE;
  const violetUpkeep = cfg.BASE_NODE_EXISTENCE_COST*VIOLET_UPKEEP_SHARE;
  const N=scene.capacity ?? points.length, B=scene.bodyCapacity ?? bodies.length;
  const nx = Math.round(width/40), ny = Math.round(height/40);
  const perTick = world.state.spatialGrid.nutrientExchange.perUnit/60;
  // The grain is one 65536th of one cell's demand. Integer claims make
  // scarce material independent of invocation order.
  const sunlight = storage('Local light and dissolved nutrient claims',4*(nx*ny+n*n));
  const adjacency = points.map(()=>[]), transport = new Float32Array(links.length);
  const arcs = B+3*N, edgeSlots = scene.edgeCapacity ?? links.length;
  let edge = 0;
  for (const {a,b,spring:s} of links) {
    const conductance = linkTransport(s)*(1-(s.fray ?? 0))/8;
    transport[edge++] = conductance;
    if (passive(points[a]) || passive(points[b])) continue;
    adjacency[a].push([b,conductance]); adjacency[b].push([a,conductance]);
  }
  const ranges = [], genes = [], channels = [];
  let first = 0;
  for (const b of bodies) {
    // Independent founder stream. Include dormant leaves in the same
    // opening draw so growth and repair never resample a cell's trait.
    const green = mulberry32(world.seed ^ 0x47524e00 ^ Math.imul(b.id,0x9e3779b9));
    const s = b.surfaceGenes;
    const overhead = membraneUpkeep(s);
    const tissues=b.massPoints.filter(p=>!p.gpuBud && !passive(p));
    const fangFactor=fangUpkeepFactor(tissues.filter(feedingFang).length,tissues.length);
    ranges.push(first,b.massPoints.length,b.tunedDepth ?? s.optimum,.32+.75*s.breadth**2);
    for (const p of b.massPoints) {
      const i = genes.length/12;
      const start = arcs+channels.length/4;
      if (passive(p)) {
        genes.push(p.radius,0,p.nodeType===VIOLET_POISON ? violetUpkeep : blueUpkeep,0, 0,0,0,0, start,start,0,0);
        continue;
      }
      const upkeep = tissueBasalRate(cfg.BASE_NODE_EXISTENCE_COST,p,world.rules)*(1+overhead);
      // Negative distinguishes a green emitter from every old coating
      // value in this word. Keep the rest of the graph at its save offsets.
      const leaf = p.nodeType===NodeType.PHOTOSYNTHETIC;
      const emits = leaf && (p.greenEmission ?? green()<.25);
      genes.push(p.radius,leaf ? p.radius/5 : 0,upkeep,s.affinity,
        emits ? -1 : 0,0,s.recycling,machineryCost(s.recycling),
        start,start+adjacency[i].length,0,feedingFang(p) ? fangFactor : 0);
      for(const [j,g] of adjacency[i]) channels.push(j-first,
        g/Math.max(adjacency[i].length,adjacency[j].length),(p.radius+points[j].radius)**2,0);
    }
    first+=b.massPoints.length;
  }
  const data = new Float32Array(4*B+12*N+channels.length);
  data.set(ranges); data.set(genes,4*B); data.set(channels,4*B+12*N);
  const rates = storage('Metabolism and vascular graph',data,16*(arcs+2*edgeSlots));
  // The archive identifies this buffer by its original name.
  const stores = storage('Reclaimed material and surface repair',new Float32Array(points.flatMap(p=>
    [p.reclaim ?? 0,0,0,0])),16*N);
  if (scene.dynamic) {
    scene.metabolism=rates;
    scene.recycling=stores;
    // Inherit the material of a spring, independently of how many
    // branches once shared either endpoint's reserves.
    const raw = storage('Vascular conductance',transport,4*edgeSlots);
    await scene.onRetire('Retire vascular range',[rates],`
@group(0) @binding(1) var<storage,read_write> rates:array<vec4f>;
fn retire(job:Birth){ rates[job.parent]=vec4f(0.); }`);
    await scene.onSpawn('Inherit metabolism',[rates,stores,scene.edges,raw,scene.live],`
@group(0) @binding(1) var<storage,read_write> graph:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> stores:array<vec4f>;
@group(0) @binding(3) var<storage> edges:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> transport:array<f32>;
@group(0) @binding(5) var<storage> live:array<vec4f>;
${fangUpkeepWGSL(B)}
${indexSpringsWGSL}
fn spawn(job:Birth){
  let p=graph[job.parent];
  graph[job.child]=vec4f(f32(job.dst),f32(job.n),clamp(vary(p.z,1000u,job.seed),0.,1.),p.w);
  for(var j=0u;j<job.n;j++){
    let donor=sourcePoint(job,j);
    let a=indexRow(donor); let b=indexRow(job.dst+j);
    var tissue=graph[a-2u];
    stores[job.dst+j]=vec4f(0.);
    // Inherited and newly sprouted defenses discard the donor's physiology.
    if(live[job.dst+j].y==0.){
      let rate=select(f32(${blueUpkeep}),f32(${violetUpkeep}),live[job.dst+j].w<0.);
      graph[b-2u]=vec4f(tissue.x,0.,rate,0.);
      graph[b-1u]=vec4f(0.);
      graph[b]=vec4f(0.);
      continue;
    }
    let organ=sourceTissue(job,j);
    if(organ!=donor){
      let rates=graph[indexRow(organ)-2u];
      tissue.y=select(0.,tissue.x/5.,rates.y>0.);
      tissue.z=rates.z;
    }
    let differentiated=isNewGut(job,j) || isNewSwivel(job,j);
    if(differentiated){
      tissue.y=0.;
      tissue.z=f32(${cfg.BASE_NODE_EXISTENCE_COST});
    }
    // A copied leaf carries its donor's switch, even if it replaces a
    // different organ in place. Only variant births can flip a switch.
    var green=0.;
    if(tissue.y>0.){
      let emits=graph[indexRow(organ)-1u].x<0.;
      green=select(0.,-1.,emits!=mutated(0x47524e00u+j,job.seed));
    }
    graph[b-2u]=tissue;
    graph[b-1u]=vec4f(green,0.,graph[a-1u].zw);
    graph[b]=vec4f(0.,0.,0.,select(0.,1.,!differentiated && graph[indexRow(organ)].w>0.));
  }
  priceFangs(job.dst,job.n);
  indexSprings(job,${arcs}u);
  for(var k=0u;k<job.links;k++){
    let slot=job.edgeDst+k;
    let endpoints=vec2u(edges[slot].xy);
    let a=endpoints.x; let b=endpoints.y;
    if(a==b){continue;}
    let g=transport[sourceEdge(job,k)];
    transport[slot]=g;
    // An armor strut neither conducts nor reduces flow into other limbs.
    if(live[a].y==0. || live[b].y==0.){continue;}
    let r=graph[indexRow(a)-2u].x+graph[indexRow(b)-2u].x;
    appendSpring(a,vec4f(f32(b-job.dst),g,r*r,0.));
    appendSpring(b,vec4f(f32(a-job.dst),g,r*r,0.));
  }
  // Symmetric normalization keeps the two ends' withdrawals and
  // deposits equal, including when many copied limbs share an anchor.
  for(var i=job.dst;i<job.dst+job.n;i++){
    let ab=vec2u(graph[indexRow(i)].xy);
    for(var j=ab.x;j<ab.y;j++){
      let cd=vec2u(graph[indexRow(job.dst+u32(graph[j].x))].xy);
      graph[j].y/=f32(max(ab.y-ab.x,cd.y-cd.x));
    }
  }
}`);
  }
  const claims = /* wgsl */`
const dims = vec2u(${nx},${ny});
const span = vec2f(${width},${height});
@group(0) @binding(0) var<storage,read_write> sun:array<atomic<u32>>;
@group(0) @binding(1) var<storage> pose:array<vec4f>;
@group(0) @binding(2) var<storage> info:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> life:array<vec4f>;
fn harvest(xy:vec2f,r:f32,deposit:bool)->f32 {
  let uv = (xy/span-floor(xy/span))*vec2f(dims);
  let a = vec2u(uv)%dims; let b = (a+vec2u(1))%dims;
  let f=fract(uv); let g=vec2f(1)-f;
  let site=vec4u(a.x,a.x,b.x,b.x)+vec4u(a.y,b.y,a.y,b.y)*dims.x;
  let demand=r*vec4f(g.x*g.y,g.x*f.y,f.x*g.y,f.x*f.y);
  var payout=0.;
  for(var k=0;k<4;k++) {
    if(deposit){atomicAdd(&sun[site[k]],u32(ceil(65536.*demand[k])));}
    else {payout+=demand[k]*min(1.,${65536*width*height/(nx*ny*1600)}/max(1.,f32(atomicLoad(&sun[site[k]]))));}
  }
  return payout;
}`;
  const clear = await kernel('Reset light', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> sun:array<u32>;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x<arrayLength(&sun)){sun[id.x]=0u;}
}`,[sunlight]);
  const slots = [sunlight,scene.positions,rates,scene.live];
  const collect = await kernel('Canopy demand',claims+ /* wgsl */`
@group(0) @binding(4) var<storage> green:array<f32>;
@group(0) @binding(5) var<storage,read_write> stores:array<vec4f>;
@group(0) @binding(6) var<storage> geometry:array<vec4f>;
${greenLight(scene)}
${leafLinkWGSL(B,'info','life')}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if(i>=${N}u || life[i].z==0.) {return;}
  let leaf=info[${B}u+3u*i].y;
  if(leaf>0.) {
    harvest(pose[i].xy,leaf,true);
    // Read a consistent live mesh before settlement writes any reserves.
    // These two temporary conversion gains never increase the light bid.
    let first=u32(info[u32(geometry[i].z)].x);
    stores[i].y=greenBoost(pose[i].xy);
    stores[i].z=leafLinkBonus(leafNeighborCount(i,first));
  }
}`,[...slots,scene.green,stores,scene.traits]);
  const settle = await bodyKernel(scene,B,'Local metabolism and circulation',claims+ /* wgsl */`
@group(0) @binding(4) var<storage> field:array<vec4f>;
@group(0) @binding(5) var<storage> bed:array<vec2f>;
@group(0) @binding(6) var<storage> motor:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> stores:array<vec4f>;
var<workgroup> reserve:array<f32,64>;
var<workgroup> capacity:array<f32,64>;
var<workgroup> spill:f32;
var<workgroup> remaining:f32;
fn updateBody(slot:u32,lane:u32) {
  let body=info[slot]; let start=u32(body.x); let count=u32(body.y);
  let i=start+lane; let row=${B}u+3u*i;
  let valid=lane<count && life[i].z>0.;
  var amount=0.; var poison=0.; var cap=0.;
  if(valid && life[i].y==0.) {
    // Charge the body through the shared balance, without making a
    // nutrient claim or harvesting sunlight here.
    amount=-info[row].z/60.;
    poison=life[i].w;
  } else if(valid) {
    let cell=life[i]; cap=cell.y;
    let p=pose[i].xy; let genes=info[row]; let costs=info[row+1];
    let xy=vec2u((p/span-floor(p/span))*${n})%${n}u;
    let k=xy.x+${n}u*xy.y;
    let z=bed[k+1].x; let land=bed[k+1].y;
    let nutrient=max(${cfg.MIN_NUTRIENT_VALUE},field[k].w*${cfg.globalNutrientMultiplier});
    let supply=mix(nutrient,1.12*nutrient/(.33+nutrient),genes.w);
    let offset=(z-body.z)/body.w;
    let fit=.35+.65/(1.+offset*offset);
    let demand=1.+.25*max(0.,1.-supply)+.75*(1.-fit);
    let price=1./mix(supply*fit,max(1.,supply)/demand,smoothstep(.15,.6,z));
    let stock=stores[i].x; let reused=min(60.*stock,stock*price/(1.+stock*price));
    let cost=genes.z*max(1.,info[row+2].w)*(1.+.5*land)*(mix(price,1.,reused)+costs.w);
    atomicAdd(&sun[${nx*ny}u+k],u32(round((1.-reused)*65536.)));
    var income=0.;
    if(genes.y>0.) {
      let light=field[k].z*(1.-smoothstep(.47,.82,z));
      // Convert the leaf's existing share more efficiently. Neighbours
      // still split the same light and deep water still yields zero.
      income=harvest(p,genes.y,false)*light*${cfg.PHOTOSYNTHESIS_EFFICIENCY*cfg.globalLightMultiplier}*(1.+stores[i].y+stores[i].z);
    }
    stores[i].w=reused;
    amount=cell.x+(income-cost)/60.-motor[i].z;
  }
  capacity[lane]=cap;
  reserve[lane]=amount;
  workgroupBarrier();
  // Settle deficits against the liquid total and distribute meal overflow
  // into spare capacity before diffusion along each joint.
  if(lane==0u) {
    var total=0.; var held=0.;
    var room=0.;
    for(var j=0u;j<count;j++){
      room+=capacity[j];total+=reserve[j];held+=clamp(reserve[j],0.,capacity[j]);
    }
    remaining=clamp(total,0.,room);
    spill=select((remaining-held)/max(held,1e-8),(remaining-held)/max(room-held,1e-8),remaining>held);
  }
  workgroupBarrier();
  let held=clamp(amount,0.,cap);
  let before=held+spill*select(held,cap-held,spill>0.);
  reserve[lane]=before;
  workgroupBarrier();
  if(valid) {
    let graph=vec2u(info[row+2].xy);
    var delta=0.;
    for(var j=graph.x;j<graph.y;j++) {
      let link=info[j];
      let next=u32(link.x);
      if(capacity[next]==0.){continue;}
      let d=pose[i].xy-pose[start+next].xy;
      let r=d-span*round(d/span);
      delta+=(reserve[next]-before)*link.y*min(1.,link.z/max(1e-8,dot(r,r)));
    }
    life[i]=vec4f(max(0.,before+delta),cap,select(0.,1.,remaining>0.),poison);
  }
}`,[...slots,scene.flow,scene.clock,scene.forces,stores]);
  const solver=world.fluid.solver;
  const bed = storage('Nutrient recovery targets',world.targetNutrients ?? world.state.nutrientField);
  const deliver = await kernel('Settle nutrient competition', /* wgsl */`
@group(0) @binding(0) var<storage> claims:array<u32>;
@group(0) @binding(1) var<storage> pose:array<vec4f>;
@group(0) @binding(2) var<storage> info:array<vec4f>;
@group(0) @binding(3) var<storage> life:array<vec4f>;
@group(0) @binding(4) var<storage> field:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> stores:array<vec4f>;
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x; if(i>=${N}u || life[i].z==0. || life[i].y==0.){return;}
  let uv=fract(pose[i].xy/vec2f(${width},${height}));
  let cell=vec2u(uv*${n})%${n}u;
  let k=cell.x+cell.y*${n}u;
  let demand=f32(claims[${nx*ny}u+k])*${perTick/65536};
  let share=min(1.,field[k].w/max(1e-20,demand));
  let recycling=info[${B+1}u+3u*i].z;
  let used=stores[i].w;
  let collected=.9*recycling*mix(used,1.,share);
  stores[i].x=clamp(stores[i].x+(collected-used)/60.,0.,1.5*recycling);
}`,[sunlight,scene.positions,rates,scene.live,scene.flow,stores]);
  const debit = await kernel('Charge material', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> claims:array<u32>;
@group(0) @binding(1) var<storage,read_write> field:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> scratch:array<f32>;
@group(0) @binding(3) var<storage> tick:array<u32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x; if(i>=${n*n}u){return;}
  let slot=${nx*ny}u+i;
  let stock=max(0.,field[i].w-f32(claims[slot])*${perTick/65536});
  claims[slot]=0u;
  if(tick[0]%${TRANSPORT_INTERVAL}u==0u){scratch[i]=stock;}
  else {field[i].w=stock;}
}`,[sunlight,scene.flow,solver.temp,scene.clock]);
  const dye = await createGreenTransport(scene,rates,sunlight,nx*ny);
  const publish = await kernel('Release carried nutrients and green dye', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> field:array<vec4f>;
@group(0) @binding(1) var<storage> scratch:array<f32>;
@group(0) @binding(2) var<storage> bed:array<f32>;
@group(0) @binding(3) var<storage> tick:array<u32>;
@group(0) @binding(4) var<storage,read_write> sources:array<u32>;
@group(0) @binding(5) var<storage,read_write> green:array<f32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x; if(i>=${n*n}u){return;}
  ${publishGreen(nx*ny)}
  let v=scratch[${n*n}u+i];
  field[i].w=select(v,mix(v,bed[i],${RECOVERY_SHARE}),tick[0]%${RECOVERY_INTERVAL}u==0u);
}`,[scene.flow,solver.temp,bed,scene.clock,sunlight,scene.green]);
  let step = world.tick;
  return {encode(pass,tick=++step){
    clear(pass,Math.ceil(nx*ny/128));
    collect(pass,Math.ceil(N/128));
    settle(pass);
    deliver(pass,Math.ceil(N/128));
    debit(pass,Math.ceil(n*n/256));
    if (tick%TRANSPORT_INTERVAL===0) {
      pass.setBindGroup(0,solver.group);
      pass.setPipeline(solver.pipelines.carry);
      pass.dispatchWorkgroups(Math.ceil(n/8),Math.ceil(n/8));
      dye(pass);
      publish(pass,Math.ceil(n*n/256));
    }
  }};
}
