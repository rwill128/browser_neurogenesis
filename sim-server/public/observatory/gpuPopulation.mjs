import { NodeType } from '../full-sim/js/classes/constants.js';
import { BLUE_ARMOR } from './gpuMorphology.mjs';

// The pause panel needs totals, not the whole arena. The first fifteen
// words hold five counts and two five-way histograms. Two more count
// organisms with blue armor and how many have reproduced. The clock and
// cumulative statistics are copied alongside them in the same submission.
const COUNTS=17;
const plans=(u,i)=>({fang:u[i],mouth:u[i+1],leaf:u[i+2],mixed:u[i+3],none:u[i+4]});

export async function createPopulationCensus(scene,biology) {
  const {device,bodyCapacity:B,capacity:N,edgeCapacity:L,stats}=scene;
  const summary=scene.storage('Paused population',4*(COUNTS+1)+stats.size,0,{save:false});
  const count=await scene.kernel('Count living bodies and feeding plans',biology+/* wgsl */`
@group(0) @binding(0) var<storage> animals:array<Animal>;
@group(0) @binding(1) var<storage> live:array<vec4f>;
@group(0) @binding(2) var<storage> edges:array<vec4f>;
@group(0) @binding(3) var<storage> pattern:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> counts:array<atomic<u32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&animals)){return;}
  let b=animals[id.x];
  let s=b.span;
  if(s.y==0u || live[s.x].z<=0.){return;}
  var cells=0u;
  var links=0u;
  var mask=0u;
  var blue=false;
  for(var i=s.x;i<s.x+s.y;i++){
    cells+=u32(live[i].z>0.);
    // Include dormant and injured parts in the inherited plan. The
    // morphology table gives nonfeeding thorns their own code (-1).
    let role=pattern[i].z;
    if(role==${BLUE_ARMOR}. && live[i].z>0.){blue=true;}
    if(role==${NodeType.PREDATOR}.){mask|=1u;}
    if(role==${NodeType.EATER}.){mask|=2u;}
    if(role==${NodeType.PHOTOSYNTHETIC}.){mask|=4u;}
  }
  for(var i=s.z;i<s.z+s.w;i++){
    let e=vec2u(edges[i].xy);
    links+=u32(e.x!=e.y && live[e.x].z>0. && live[e.y].z>0.);
  }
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
}`,[scene.records,scene.live,scene.edges,scene.pattern,summary]);

  return async readScene=>{
    const encoder=device.createCommandEncoder();
    encoder.clearBuffer(summary,0,4*COUNTS);
    encoder.copyBufferToBuffer(scene.clock,0,summary,4*COUNTS,4);
    encoder.copyBufferToBuffer(stats,0,summary,4*(COUNTS+1),stats.size);
    const pass=encoder.beginComputePass();
    count(pass,Math.ceil(B/64));
    pass.end();
    device.queue.submit([encoder.finish()]);
    const data=await readScene({device,summary},['summary']);
    const u=new Uint32Array(data.summary.buffer,data.summary.byteOffset,data.summary.length);
    const [population,cells,links,juveniles,evolved]=u;
    const v=u.subarray(COUNTS+1);
    return {tick:u[COUNTS],population,cells,links,juveniles,evolved,
      feedingPlans:plans(u,5),reproducingPlans:plans(u,10),
      blueArmor:u[15],blueArmorParents:u[16],
      peakPopulation:v[2],births:v[3],deaths:v[4]+v[1]-population,grown:v[5],regrown:v[6],
      mutations:v[7],capacityBlocked:v[8],maxGeneration:v[9],lostTips:v[10],mineralBlocked:v[11],
      descendantGrowth:v[12],structuralBirths:v[13],inheritedPlans:v[14],
      addedCells:v[15],prunedCells:v[16],repeatedBirths:v[17],reattachments:v[18],
      recursiveBirths:v[19],shaftSplits:v[20],shaftMerges:v[21],roleBirths:v[22],changedRoles:v[23],
      bodyCapacity:B,cellCapacity:N,edgeCapacity:L};
  };
}
