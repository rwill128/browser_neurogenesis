import { candidateLayout, VIOLET_BUILD_SHARE } from './gpuMorphology.mjs';
import { seedRadius, seedWGSL } from './gpuSeeds.mjs';

// The clearance pass must test the exact same endpoints that rebase will
// install. A split redirects the distal half in its old slot, pruning can
// restore both its endpoint and length, and a moved tip changes its socket.
export const hatchEdgeWGSL = /* wgsl */`
struct HatchEdge {
  ends:vec2u,
  rest:f32, // negative: inherited; zero: measure the new pose; positive: restored
}
fn hatchEdge(job:Birth,k:u32)->HatchEdge {
  if(job.graft.w==8u && k>=job.graft.z){
    return HatchEdge(vec2u(requests.drafts[job.parent].tips[k-job.graft.z].xy),0.);
  }
  let uv=vec2u(edges[sourceEdge(job,k)].xy)-job.src;
  var ij=vec2u(childLocal(job,uv.x),childLocal(job,uv.y));
  var rest=-1.;
  if(isNewEdge(job,k) || (job.graft.w==3u && k+1u==job.links)){
    let t=select(0u,k-job.graft.z,isNewEdge(job,k));
    ij=vec2u(u32(requests.drafts[job.parent].tips[t].z),job.edit.x+t);
    rest=0.;
  }
  if(job.graft.w==4u || job.graft.w==5u || job.graft.w==11u){
    for(var t=0u;t<job.edit.y+job.edit.z;t++){
      let tip=requests.drafts[job.parent].tips[t];
      if(abs(tip.w)!=f32(k+2u)){continue;}
      if(job.graft.w!=5u){ij.x=job.edit.x+t;rest=0.;}
      else{ij.x=u32(tip.z);rest=tip.x;}
      break;
    }
  }
  return HatchEdge(ij,rest);
}
`;

// Compact only organisms that can afford at least one action. Reuse the
// existing request arena: place holds center, bud scale and search radius;
// bill holds reserves, living size, offspring grant and bud construction.
// No cell geometry is read back, including when both actions are possible.
export const VIOLET_REGROW_TICKS = 240;
export function collectCandidates(scene,requests,biology,wounds,period) {
  const cfg=scene.world.fluid.config;
  return scene.kernel('Find funded nursery candidates',biology+candidateLayout(scene)+/* wgsl */`
@group(0) @binding(0) var<storage> animals:array<Animal>;
@group(0) @binding(1) var<storage> pose:array<vec4f>;
@group(0) @binding(2) var<storage> live:array<vec4f>;
@group(0) @binding(3) var<storage> plan:array<Cell>;
@group(0) @binding(4) var<storage> clock:array<u32>;
@group(0) @binding(5) var<storage,read_write> requests:Candidates;
@group(0) @binding(6) var<storage> wounds:array<u32>;
${scene.seeds ? seedWGSL+'@group(0) @binding(7) var<storage> bank:array<Seed>;' : ''}
const span=vec2f(${scene.width},${scene.height});
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=arrayLength(&animals)){return;}
  let b=animals[id.x];let s=b.span;
  if(s.y==0u || b.phase.y==0u){return;}
  let now=clock[0];
  let repair=b.history.w!=0u;
  let next=select(b.phase.y,b.history.w-1u,repair);
  var grow=now>=b.time.z && next<b.phase.z;
  if(grow){grow=repair||f32(now-b.time.x)*b.traits.z>=plan[b.time.w+next].stage.x;}
  // Rotate through spent tips so one obstructed site cannot block the others.
  // The wound timestamp and missing part both survive a save/load.
  let visit=now/${period}u;
  var gland=b.phase.x;
  var glandFrame=0u;
  // Older saves stored a nonnegative growth interval in extra.y. Only
  // actual poison carriers have a negative first-site index to search.
  if(b.extra.y<0.){
    let first=u32(-b.extra.y)-1u;
    let added=b.phase.x-first;
    for(var t=0u;t<added;t++){
      let j=first+(visit/2u+t)%added;
      let i=s.x+j;
      if(live[i].w>= -1. || now+1u-wounds[i]<${VIOLET_REGROW_TICKS}u){continue;}
      let anchor=u32(plan[i].rest.z);
      if(live[s.x+anchor].z==0.){continue;}
      // Use the first surviving reference distinct from the anchor. The
      // original orientation is available for every hatch cell.
      var frame=0u;
      while(frame<b.phase.x && (frame==anchor || live[s.x+frame].z==0.)){frame++;}
      if(frame==b.phase.x){continue;}
      gland=j;glandFrame=frame;break;
    }
  }
  if(!grow && now<b.time.y && gland==b.phase.x){return;}
  var origin=vec2f();
  var total=0.; var count=0.; var passive=0u; var stores=0.; var center=vec2f(0.);
  for(var k=s.x;k<s.x+b.phase.y;k++){
    passive+=u32(live[k].y==0.);
    if(live[k].z==0.){continue;}
    if(count==0.){origin=pose[k].xy;}
    total+=live[k].x;count+=1.;
    stores+=f32(live[k].y>0.);
    center+=delta(pose[k].xy-origin,span);
  }
  // An inert disk still affects the centroid and clearance. It cannot
  // make an embryo richer or raise the reserve needed to reproduce.
  // Missing poison still counts as passive in the inherited hatch plan.
  if(stores==0.){return;}
  let capacity=stores*b.extra.x;
  var job:Birth;
  job.id=now;job.parent=id.x;job.src=s.x;job.n=s.y;job.edgeSrc=s.z;job.links=s.w;
  job.parentId=b.line.x;job.founder=b.line.w;
  job.place=vec4f(origin+center/count,b.shape.x,b.traits.w);
  job.bill=vec4f(total,stores,0.,0.);
  if(grow){
    let row=plan[b.time.w+next].stage;
    var cost=row.y;
    if(repair){
      var start=next;
      while(start>b.phase.x && plan[b.time.w+start-1u].stage.z==row.z){start--;}
      cost/=row.z-f32(start);
    }
    if(total>=capacity*row.w && total>cost){
      // The placement pass uses the exact attachment and frame stored
      // in each instruction. Never grow a group from a missing joint's
      // stale pose. An unrelated brood can still use the inherited plan.
      let end=select(u32(row.z),next+1u,repair);
      for(var j=next;j<end;j++){
        let frame=vec2u(plan[b.time.w+j].rest.zw);
        if(live[s.x+frame.x].z==0. || live[s.x+frame.y].z==0.){grow=false;break;}
      }
      if(grow){
        job.dst=next;job.edgeDst=end;
        job.bill.w=cost;
      }
    }
  }
  // Alternate turns if both kinds of growth are due. A blocked bud
  // cannot keep a free poison site (or vice versa) from ever rebuilding.
  if(gland<b.phase.x && (job.edgeDst==0u || visit%2u==1u)){
    let c=plan[s.x+gland];
    let d=length(c.rest.xy-plan[s.x+u32(c.rest.z)].rest.xy);
    let stem=f32(${cfg.GROWTH_COST_PER_EDGE})+d*${cfg.GROWTH_COST_PER_EDGE_LENGTH};
    let cost=${cfg.GROWTH_ENERGY_COST_SCALAR*VIOLET_BUILD_SHARE}*select(stem,f32(${cfg.GROWTH_COST_PER_NODE}),live[s.x+gland].w== -2.);
    if(total>cost){
      job.dst=gland;job.edgeDst=gland+1u;
      job.graft.x=glandFrame;job.graft.w=10u;job.bill.w=cost;
    }
  }
  if(now>=b.time.y && total>=capacity*b.traits.x){
    let edit=requests.drafts[id.x].edit;
    let core=b.phase.x+edit.z-edit.y;
    let kind=requests.drafts[id.x].graft.w;
    if(kind==7u || kind==10u || kind==11u){passive+=edit.z;}
    if(edit.y>0u && live[s.x+edit.x].y==0.){passive-=edit.y;}
    let grant=min(capacity*${cfg.OFFSPRING_INITIAL_ENERGY_SHARE},b.extra.x*f32(core-passive));
    if(total>grant+requests.drafts[id.x].price.x){
      job.child=core;
      job.seed=core-passive; // reserve-bearing cells until placement
      job.bill.z=grant;
      ${scene.seeds ? `// One draw per brood, so a crowded site cannot reroll the route.
      let roll=draw(scramble(b.line.x)^scramble(b.history.x+1u)^${scene.world.seed>>>0}u);
      job.motif.w=u32(roll<bank[id.x].genes.x);` : ''}
    }
  }
  if(job.child>0u || job.edgeDst>job.dst){
    requests.data[atomicAdd(&requests.count,1u)]=job;
  }
}`,[scene.records,scene.positions,scene.live,scene.plan,scene.clock,requests,wounds,scene.seeds].filter(Boolean));
}

const geometryWGSL = /* wgsl */`
fn periodic(d:vec2f)->vec2f {return d-floor(d/CONTACT_SPAN+.5)*CONTACT_SPAN;}
fn cross2(a:vec2f,b:vec2f)->f32 {return a.x*b.y-a.y*b.x;}
fn nearAxis(p:vec2f,h:vec2f,gap2:f32)->bool {
  // Axis runs from -h to h. A disk uses the same test with h = 0.
  let d=p-h*clamp(dot(p,h)/max(1e-16,dot(h,h)),-1.,1.);
  return dot(d,d)<gap2;
}
fn overlap(h:vec2f,c:vec2f,k:vec2f,gap2:f32)->bool {
  // In 2D the closest pair contains an endpoint unless the interiors
  // intersect. Include parallel and collinear capsules, not just crossings.
  let area=abs(cross2(h,k));
  if(abs(cross2(c,k))<area && abs(cross2(c,h))<area){return true;}
  return nearAxis(c+k,h,gap2)||nearAxis(c-k,h,gap2)||
         nearAxis(c+h,k,gap2)||nearAxis(c-h,k,gap2);
}
fn clearSpan(a:vec2f,b:vec2f,r:f32,anchor:u32)->bool {
  let h=.5*periodic(b-a);let center=a+h;
  let extent=abs(h)+r;
  let reach=extent+contactReach()+.001;
  let lo=contactBin(center-reach);
  let hi=min(lo+CONTACT_DIMS,contactBin(center+reach)+vec2i(1));
  for(var y=lo.y;y<hi.y;y++){
    for(var x=lo.x;x<hi.x;x++){
      for(var i=contactFirst(vec2i(x,y));i!=CONTACT_NONE;i=contactNext(i)){
        if(i==anchor){continue;}
        let gap=r+shape[i].x;
        let d=periodic(pose[i].xy-center);
        if(nearAxis(d,h,gap*gap)){return false;}
      }
    }
  }
  // A long link can cross the entire search box with both of its
  // endpoints outside it. Its midpoint is indexed with a measured reach.
  let span=extent+segmentReach()+.001;
  let first=contactBin(center-span);
  let stop=min(first+CONTACT_DIMS,contactBin(center+span)+vec2i(1));
  for(var y=first.y;y<stop.y;y++){
    for(var x=first.x;x<stop.x;x++){
      for(var j=segmentFirst(vec2i(x,y));j!=CONTACT_NONE;j=segmentNext(j)){
        let ij=vec2u(edges[j].xy);
        if(any(ij==vec2u(anchor))){continue;}
        let origin=pose[ij.x].xy;
        let k=.5*periodic(pose[ij.y].xy-origin);
        let c=periodic(origin+k-center);
        let gap=r+segmentRadius(j);
        let bound=abs(h)+abs(k)+gap;
        if(any(abs(c)>bound)){continue;}
        if(overlap(h,c,k,gap*gap)){return false;}
        // Near the antipode, two very long diagonals can also meet a
        // second periodic image of the same segment.
        let other=abs(c)+bound>=CONTACT_SPAN;
        if(any(other)){
          let alt=c-sign(c)*CONTACT_SPAN;
          if(other.x && overlap(h,vec2f(alt.x,c.y),k,gap*gap)){return false;}
          if(other.y && overlap(h,vec2f(c.x,alt.y),k,gap*gap)){return false;}
          if(all(other) && overlap(h,alt,k,gap*gap)){return false;}
        }
      }
    }
  }
  return true;
}
fn clearSite(p:vec2f,r:f32)->bool {
  return plan.reef[tile(p)]>=r && clearSpan(p,p,r,CONTACT_NONE);
}
fn widthOf(k:u32,a:u32,b:u32)->f32 {
  let ij=vec2u(edges[k].xy);
  let old=min(shape[ij.x].x,shape[ij.y].x);
  return segmentRadius(k)*min(shape[a].x,shape[b].x)/max(old,1e-8);
}
`;

export function placeCandidates(scene,contacts,requests,biology) {
  const cfg=scene.world.fluid.config;
  return scene.kernel('Fit whole hatch meshes and buds between living tissues',biology+candidateLayout(scene)+/* wgsl */`
struct Program { cells:array<Cell,${scene.capacity}>, reef:array<f32> }
@group(0) @binding(0) var<storage,read_write> grid:array<atomic<u32>>;
@group(0) @binding(1) var<storage,read_write> segments:array<atomic<u32>>;
@group(0) @binding(2) var<storage> pose:array<vec4f>;
@group(0) @binding(3) var<storage> edges:array<vec4f>;
@group(0) @binding(4) var<storage> plan:Program;
@group(0) @binding(5) var<storage,read_write> requests:Candidates;
@group(0) @binding(6) var<storage> shape:array<vec4f>;
${contacts.gridWGSL}
${contacts.segmentWGSL}
${hatchEdgeWGSL}
const F=${scene.fieldSize}u;
const budGap=.15*f32(${scene.world.bodyScale ?? 1});
fn tile(p:vec2f)->u32 {
  let v=vec2u(fract(p/CONTACT_SPAN)*f32(F))%F;
  return v.x+v.y*F;
}
${geometryWGSL}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=atomicLoad(&requests.count)){return;}
  var job=requests.data[id.x];
  // The allocator ignores rejected requests. No reserve, nutrient or
  // space is debited until all geometry tests and reservations succeed.
  requests.data[id.x].n=0u;
  let center=job.place.xy;
  if(job.child==SPROUT){
    // A folded seed needs room for the whole hatch mesh, including
    // connecting struts. Rejection leaves the same embryo in the current.
    for(var j=0u;j<job.dst;j++){
      let c=plan.cells[job.src+j];
      let p=center+turn(job.place.zw,c.rest.xy);
      if(!clearSite(p,c.arm.z+${cfg.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS})){return;}
    }
    for(var k=job.edgeSrc;k<job.edgeSrc+job.links;k++){
      let ij=vec2u(edges[k].xy);
      if(ij.x==ij.y || max(ij.x,ij.y)>=job.src+job.dst){continue;}
      let a=center+turn(job.place.zw,plan.cells[ij.x].rest.xy);
      let b=center+turn(job.place.zw,plan.cells[ij.y].rest.xy);
      if(!clearSpan(a,b,segmentRadius(k),CONTACT_NONE)){return;}
    }
    job.graft.w=SPROUT;job.child=job.parent;
    requests.data[id.x]=job;return;
  }
  let total=job.bill.x;let count=job.bill.y;
  let next=job.dst;let end=job.edgeDst;
  if(end>next && job.graft.w==10u){
    // A spent violet appendage has no physical presence. Reconstruct its
    // direction in the current body frame, never from its stale impact pose.
    let c=plan.cells[job.src+next];
    let anchor=job.src+u32(c.rest.z);
    let framePoint=job.src+job.graft.x;
    let a=pose[anchor].xy;
    let rest=plan.cells[anchor].rest.xy;
    let before=rest-plan.cells[framePoint].rest.xy;
    let after=periodic(a-pose[framePoint].xy);
    let width=segmentRadius(job.edgeSrc+u32(c.rest.w));
    let scale=length(before)*length(after);
    if(scale>1e-6){
      let rotation=vec2f(dot(before,after),cross2(before,after))/scale;
      let p=a+turn(rotation,c.rest.xy-rest);
      if(clearSite(p,c.arm.z+budGap) && clearSpan(a,p,width,anchor)){
        let radius=max(length(periodic(center-a))+width,length(periodic(center-p))+c.arm.z);
        job.child=job.parent;job.place=vec4f(center,p);
        let cost=job.bill.w;
        job.bill=vec4f(0.,(total-cost)/total,cost,radius);
        requests.data[id.x]=job;return;
      }
    }
  }else if(end>next){
    var radius=0.;var ok=true;
    var buds:array<vec2f,8>;
    for(var j=next;j<end;j++){
      let c=plan.cells[job.src+j];
      let anchor=job.src+u32(c.rest.z);
      let a=pose[anchor].xy;
      let d=delta(a-pose[job.src+u32(c.rest.w)].xy,CONTACT_SPAN);
      if(dot(d,d)<1e-8){ok=false;break;}
      let p=a+turn(normalize(d),c.arm.xy*job.place.z);
      if(!clearSite(p,c.arm.z+budGap)){ok=false;break;}
      var width=0.;
      for(var k=job.edgeSrc;k<job.edgeSrc+job.links;k++){
        let ij=vec2u(edges[k].xy);
        if(any(ij==vec2u(anchor)) && any(ij==vec2u(job.src+j))){width=segmentRadius(k);break;}
      }
      if(!clearSpan(a,p,width,anchor)){ok=false;break;}
      for(var h=next;h<j;h++){
        if(length(delta(buds[h-next]-p,CONTACT_SPAN))<c.arm.z+plan.cells[job.src+h].arm.z){ok=false;}
      }
      buds[j-next]=p;
      // Reserve the full new strut as well as the bud against other
      // simultaneous proposals. Its anchor can be farther from center.
      radius=max(radius,max(length(periodic(center-a))+width,length(periodic(center-p))+c.arm.z));
    }
    if(ok){
      let cost=job.bill.w;
      let grant=(total-cost)/(count+f32(end-next));
      job.child=job.parent;job.place=vec4f(center,0.,0.);
      job.bill=vec4f(grant,count*grant/total,cost,radius);
      requests.data[id.x]=job;return;
    }
  }
  let core=job.child;
  if(core==0u){return;}
  let release=job.motif.w!=0u;
  job.edit=requests.drafts[job.parent].edit;
  job.graft=requests.drafts[job.parent].graft;
  job.motif=requests.drafts[job.parent].motif;
  let cost=requests.drafts[job.parent].price;
  job.n+=job.edit.z-job.edit.y;
  job.links+=job.edit.z-job.edit.y;
  if(job.graft.w==8u){job.links+=job.motif.w;}
  if(job.graft.w==9u){job.links-=job.motif.w;}
  let stores=job.seed;
  // All depths pay the same material bill. Settlement checks the parent's
  // local supply, the hatch site's stock and any provisions carried in.
  job.seed=tile(center);
  let grant=job.bill.z;
  let fee=grant+cost.x;
  let rnd=scramble(job.parentId^scramble(job.id)^${scene.world.seed>>>0}u);
  var cells:array<vec2f,64>;
  for(var attempt=0u;attempt<${cfg.OFFSPRING_PLACEMENT_ATTEMPTS}u;attempt++){
    let angle=6.2831853*draw(rnd+attempt*3u);
    let r=job.place.w*(.5+.5*draw(rnd+attempt*3u+1u));
    let pos=wrap(center+r*vec2f(cos(angle),sin(angle)),CONTACT_SPAN);
    let spin=6.2831853*draw(rnd+attempt*3u+2u);
    let dir=vec2f(cos(spin),sin(spin));
    if(release){
      let rSeed=f32(${seedRadius(scene)});
      if(!clearSite(pos,rSeed)){continue;}
      job.child=RELEASE;
      job.place=vec4f(pos,dir);
      job.bill=vec4f(grant/f32(stores),(total-fee)*(1.-${cfg.REPRODUCTION_ADDITIONAL_COST_FACTOR})/total,fee,rSeed);
      requests.data[id.x]=job;return;
    }
    var ok=true;
    for(var j=0u;j<core;j++){
      let c=plan.cells[sourcePoint(job,j)];
      var xy=c.rest.xy;
      if(moved(job,j)){xy=requests.drafts[job.parent].tips[j-job.edit.x].xy;}
      let p=pos+turn(dir,xy-cost.zw);
      if(!clearSite(p,c.arm.z+${cfg.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS})){ok=false;break;}
      cells[j]=p;
    }
    if(!ok){continue;}
    for(var k=0u;k<job.links;k++){
      let ij=hatchEdge(job,k).ends;
      if(ij.x==ij.y || max(ij.x,ij.y)>=core){continue;}
      let width=widthOf(sourceEdge(job,k),sourcePoint(job,ij.x),sourcePoint(job,ij.y));
      if(!clearSpan(cells[ij.x],cells[ij.y],width,CONTACT_NONE)){ok=false;break;}
    }
    if(ok){
      job.child=0xffffffffu;
      job.place=vec4f(pos,dir);
      job.bill=vec4f(grant/f32(stores),(total-fee)*(1.-${cfg.REPRODUCTION_ADDITIONAL_COST_FACTOR})/total,fee,cost.y);
      requests.data[id.x]=job;return;
    }
  }
}`,[contacts.grid,contacts.segments,scene.positions,scene.edges,scene.plan,requests,scene.traits]);
}
