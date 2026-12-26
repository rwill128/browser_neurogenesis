import { NodeType } from '../full-sim/js/classes/constants.js';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { DIGESTER } from './gpuDigestion.mjs';
import { SWIVEL, SWIVEL_ROWS, EXTENSOR_ROWS } from './gpuSwivel.mjs';

// The morphology table uses -1 for dedicated thorns and 0 for feeding
// fangs. Both histograms use role + 1 as their index.
export const CELL_ROLES=Object.freeze([-1,...Object.values(NodeType),BLUE_ARMOR,VIOLET_POISON,DIGESTER,SWIVEL]);
// Keep the first 30 counters for population, inherited plans, defenses and links.
// The clock and cumulative statistics follow the two live histograms.
const CELLS=30, CARRIERS=CELLS+CELL_ROLES.length, COUNTS=CARRIERS+CELL_ROLES.length;
const plans=(u,i)=>({fang:u[i],mouth:u[i+1],leaf:u[i+2],mixed:u[i+3],none:u[i+4]});

export async function createPopulationCensus(scene,biology) {
  const {device,bodyCapacity:B,capacity:N,edgeCapacity:L,stats}=scene;
  const seedOffset=4*(COUNTS+1)+stats.size;
  const summary=scene.storage('Paused population',seedOffset+16,0,{save:false});
  // Only the paused cell finder reads these four words per organism. Never
  // transfer the two complete actuator tables for a tissue search.
  const joints=scene.swivels && scene.extensors;
  if(joints) scene.jointIndex=scene.storage('Paused joint activity',16*B,0,{save:false});
  const count=await scene.kernel('Count living cells, carriers and inherited plans',biology+/* wgsl */`
@group(0) @binding(0) var<storage> animals:array<Animal>;
@group(0) @binding(1) var<storage> live:array<vec4f>;
@group(0) @binding(2) var<storage> edges:array<vec4f>;
@group(0) @binding(3) var<storage> pattern:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> counts:array<atomic<u32>>;
${joints ? `
@group(0) @binding(5) var<storage> bearings:array<vec4f>;
@group(0) @binding(6) var<storage> sleeves:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> jointIndex:array<vec4f>;` : ''}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&animals)){return;}
  let b=animals[id.x];
  let s=b.span;
  if(s.y==0u){return;}
  atomicAdd(&counts[26],s.y);
  atomicAdd(&counts[27],s.w);
  var cells=0u;
  var links=0u;
  var tracking=0.;
  var telescopes=0u;
  var reach=vec2f(0.);
  var mask=0u;
  var seen=0u;
  var blue=false;
  var violet=false;
  var armed=false;
  for(var i=s.x;i<s.x+s.y;i++){
    let role=pattern[i].z;
    if(live[i].z>0.){
      cells++;
      ${joints ? `if(role==${SWIVEL}.){tracking+=f32(bearings[${SWIVEL_ROWS}u*(i+1u)-1u].y>0.);}` : ''}
      let bin=u32(role+1.);
      if(bin<${CELL_ROLES.length}u){
        atomicAdd(&counts[${CELLS}u+bin],1u);
        // A body with six chloroplasts contributes six cells, one carrier.
        let bit=1u<<bin;
        if((seen&bit)==0u){atomicAdd(&counts[${CARRIERS}u+bin],1u);}
        seen|=bit;
      }
    }
    // Dormant and injured parts still belong to the inherited plan.
    if(role==${BLUE_ARMOR}. && live[i].z>0.){blue=true;}
    if(role==${VIOLET_POISON}.){
      violet=true;
      armed=armed || live[i].z>0.;
    }
    if(role==${NodeType.PREDATOR}.){mask|=1u;}
    if(role==${NodeType.EATER}.){mask|=2u;}
    if(role==${NodeType.PHOTOSYNTHETIC}.){mask|=4u;}
  }
  // Older saves can have a missing first cell and live tissue elsewhere.
  if(cells==0u){return;}
  for(var i=s.z;i<s.z+s.w;i++){
    let e=vec2u(edges[i].xy);
    if(e.x==e.y || live[e.x].z<=0. || live[e.y].z<=0.){continue;}
    links++;
    ${joints ? `
    let k=${EXTENSOR_ROWS}u*i;
    let limit=sleeves[k].x;
    if(limit>0.){
      telescopes++;
      let extension=sleeves[k+${EXTENSOR_ROWS-1}u].x;
      if(extension>reach.x || (extension==reach.x && limit>reach.y)){reach=vec2f(extension,limit);}
    }` : ''}
  }
  ${joints ? `
  if(telescopes>0u){
    atomicAdd(&counts[28],telescopes);
    atomicAdd(&counts[29],1u);
  }
  jointIndex[id.x]=vec4f(tracking,f32(telescopes),reach);` : ''}
  atomicAdd(&counts[0],1u);
  atomicAdd(&counts[1],cells);
  atomicAdd(&counts[2],links);
  if(b.phase.y<b.phase.z){atomicAdd(&counts[3],1u);}
  if(b.phase.x>b.phase.w){atomicAdd(&counts[4],1u);}
  let category=select(select(3u,4u,mask==0u),firstTrailingBit(mask),countOneBits(mask)==1u);
  atomicAdd(&counts[5u+category],1u);
  if(b.history.x>0u){atomicAdd(&counts[10u+category],1u);}
  if(blue){
    atomicAdd(&counts[15],1u);
    if(b.history.x>0u){atomicAdd(&counts[16],1u);}
  }
  if(violet){
    atomicAdd(&counts[17],1u);
    if(b.history.x>0u){atomicAdd(&counts[18],1u);}
    if(armed){atomicAdd(&counts[19],1u);}
  }
}`,[scene.records,scene.live,scene.edges,scene.pattern,summary,
    ...(joints ? [scene.swivels,scene.extensors,scene.jointIndex] : [])]);

  return async readScene=>{
    const encoder=device.createCommandEncoder();
    encoder.clearBuffer(summary,0,4*COUNTS);
    // Contact counters belong to this viewing session. Opening an archive
    // resets them while preserving the actual state of every poison tip.
    const view=scene.fangView;
    if(view?.poison!=null)encoder.copyBufferToBuffer(view.events,4*view.poison,summary,4*20,24);
    encoder.copyBufferToBuffer(scene.clock,0,summary,4*COUNTS,4);
    encoder.copyBufferToBuffer(stats,0,summary,4*(COUNTS+1),stats.size);
    if(scene.seedStats)encoder.copyBufferToBuffer(scene.seedStats,0,summary,seedOffset,16);
    const pass=encoder.beginComputePass();
    count(pass,Math.ceil(B/64));
    pass.end();
    device.queue.submit([encoder.finish()]);
    const data=await readScene({device,summary},['summary']);
    const u=new Uint32Array(data.summary.buffer,data.summary.byteOffset,data.summary.length);
    const [population,cells,links,juveniles,evolved]=u;
    const v=u.subarray(COUNTS+1);
    const [seedsReleased,seedsSprouted,seedsEaten,seedsDispersed]=u.subarray(seedOffset/4);
    // Count only active bodies as living. Seeds already hold their own
    // mesh slots, so subtract them from the gap between reservations and
    // living bodies before counting deaths pending the next cleanup.
    const seeds=(seedsReleased-seedsSprouted-seedsEaten)>>>0;
    return {tick:u[COUNTS],population,cells,links,juveniles,evolved,
      seeds,seedsReleased,seedsSprouted,seedsEaten,seedsDispersed,
      cellCounts:Array.from(u.subarray(CELLS,CARRIERS)),
      carrierCounts:Array.from(u.subarray(CARRIERS,COUNTS)),
      feedingPlans:plans(u,5),reproducingPlans:plans(u,10),
      blueArmor:u[15],blueArmorParents:u[16],
      violetPoison:u[17],violetPoisonParents:u[18],violetReady:u[19],
      violetTipHits:u[20],violetStemHits:u[21],poisonDeaths:u[22],
      preyEaten:u[23],cellsEaten:u[24],linkKills:u[25],
      peakPopulation:v[2],births:v[3],deaths:v[4]+v[1]-seeds-population,grown:v[5],regrown:v[6],
      mutations:v[7],capacityBlocked:v[8],maxGeneration:v[9],lostTips:v[10],mineralBlocked:v[11],
      descendantGrowth:v[12],structuralBirths:v[13],inheritedPlans:v[14],
      addedCells:v[15],prunedCells:v[16],repeatedBirths:v[17],reattachments:v[18],
      recursiveBirths:v[19],shaftSplits:v[20],shaftMerges:v[21],roleBirths:v[22],changedRoles:v[23],
      reservedBodies:v[1],reservedCells:u[26],reservedLinks:u[27],
      extensibleLinks:u[28],extensibleBodies:u[29],
      bodyCapacity:B,cellCapacity:N,edgeCapacity:L};
  };
}
