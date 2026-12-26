import { linkCost } from '../full-sim/js/engine/linkGenes.mjs';
import { DIGESTER } from './gpuDigestion.mjs';
import { SWIVEL, tissueLocus } from './gpuSwivel.mjs';

// Resident-only tissue codes. Leave the reference simulator's enum alone.
export const BLUE_ARMOR = 11;
export const VIOLET_POISON = 12;
const BLUE_BUILD_SHARE = .4;
export const VIOLET_BUILD_SHARE = 1.6;

// The nursery only needs a short list of differences. The accepted plan
// itself belongs to the child, including all its unexpressed growth stages.
export const DRAFT_BYTES = 64 + 16*16;
export const candidateLayout = scene => /* wgsl */`
struct Sketch {
  edit:vec4u, graft:vec4u, motif:vec4u,
  price:vec4f, // construction cost, radius, shift to the new centroid
  // xy pose, z proximal cell. Sign of w gives reflection. A magnitude
  // above one also carries the index of a split shaft plus two. When
  // rejoining a shaft, x carries the original resting length instead.
  tips:array<vec4f,16>,
}
struct Candidates {
  count:atomic<u32>, data:array<Birth,${scene.bodyCapacity}>, drafts:array<Sketch>
}
fn moved(job:Birth,j:u32)->bool {
  return isNewPoint(job,j) || (job.graft.w==3u && j==job.edit.x);
}
`;

export const variantWGSL = ({world}) => /* wgsl */`
fn variant(now:u32,id:u32)->u32 {
  let rnd=scramble(now^scramble(id)^${world.seed>>>0}u);
  return select(0u,max(1u,scramble(rnd+55u)),draw(rnd)<${world.controls.mutation/100});
}
`;

export function morphologyStorage(scene) {
  const {capacity:N,edgeCapacity:L,bodies,links}=scene;
  const rows=new Float32Array(4*(N+L));
  let j=0;
  for(const b of bodies) for(const [i,p] of b.massPoints.entries()){
    const site=b.blueprintPoints?.[i];
    const f=site?.frameSite??0, s=site?.segmentSite??0;
    const locus=tissueLocus(site);
    rows.set([locus,Math.sign(f||s)||1,p.nodeType===0 && p.thorn ? -1 : p.nodeType,0],4*j++);
  }
  // Edges store construction cost per unit, net cost of a purchased
  // segment, and the old length and index needed to undo a split.
  for(const [i,{spring}] of links.entries()){
    rows.set([linkCost(spring,1),0,0,spring.isRigid ? -1 : 0],4*(N+i));
  }
  if(!rows.every(Number.isFinite))throw Error('Nonfinite inherited tissue cost or locus');
  scene.pattern=scene.storage('Branch loci and construction prices',rows);
}

// A socket can be any hatch cell, including a previous insertion. Copy
// the distal end of a joint or the pair at its ends. A repeated mutation
// shares donor tissues, angle and length across homologous sockets.
// Only whole sketches that fit the resting mesh can reach the allocator.
function materials({world:{fluid:{config:cfg}}}) {
  return /* wgsl */`
fn charge(k:u32,d:f32)->f32 {
  return pattern[N+k].x*d+${cfg.GROWTH_ENERGY_COST_SCALAR}*(
    f32(${cfg.GROWTH_COST_PER_NODE+cfg.GROWTH_COST_PER_EDGE})+${cfg.GROWTH_COST_PER_EDGE_LENGTH}*d);
}
fn defenseCost(d:f32,disk:bool,violet:bool)->f32 {
  let rate=select(f32(${cfg.GROWTH_ENERGY_COST_SCALAR*BLUE_BUILD_SHARE}),f32(${cfg.GROWTH_ENERGY_COST_SCALAR*VIOLET_BUILD_SHARE}),violet);
  return rate*(
    select(0.,f32(${cfg.GROWTH_COST_PER_NODE}),disk)+f32(${cfg.GROWTH_COST_PER_EDGE})+${cfg.GROWTH_COST_PER_EDGE_LENGTH}*d);
}
fn splitCost(k:u32,remaining:f32,original:f32,stem:bool)->f32 {
  if(stem){return defenseCost(remaining,false,true)-defenseCost(original,false,true);}
  return pattern[N+k].x*(remaining-original);
}`;
}

export function prepareEdits(scene,requests,biology) {
  return scene.kernel('Draft heritable changes to the hatch mesh',
    biology+candidateLayout(scene)+variantWGSL(scene)+/* wgsl */`
@group(0) @binding(0) var<storage> animals:array<Animal>;
@group(0) @binding(1) var<storage> clock:array<u32>;
@group(0) @binding(2) var<storage> plan:array<Cell>;
@group(0) @binding(3) var<storage> edges:array<vec4f>;
@group(0) @binding(4) var<storage> pattern:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> requests:Candidates;
const N=${scene.capacity}u;
// Plans, radii and springs already use physical distances. Scale only
// the extra margins and the maximum span of a new armor brace.
const bodyScale=f32(${scene.world.bodyScale ?? 1});
const tipGap=.12*bodyScale;
const armGap=.35*bodyScale;
${materials(scene)}
fn segmentDistance(p:vec2f,a:vec2f,b:vec2f)->f32 {
  let v=b-a;
  return length(p-a-v*clamp(dot(p-a,v)/max(dot(v,v),1e-6),0.,1.));
}
fn cross2(a:vec2f,b:vec2f)->f32{return a.x*b.y-b.x*a.y;}
fn crosses(a:vec2f,b:vec2f,x:vec2f,y:vec2f)->bool{
  return cross2(b-a,x-a)*cross2(b-a,y-a)<0. && cross2(y-x,a-x)*cross2(y-x,b-x)<0.;
}
const BLUE=${BLUE_ARMOR}.;
const VIOLET=${VIOLET_POISON}.;
fn passive(i:u32)->bool {return pattern[i].z==BLUE || pattern[i].z==VIOLET;}
// Plates can branch from any permanent cell. A disposable poison dose
// vanishes on contact, so it cannot carry a permanent spring.
fn support(i:u32,violet:bool,moving:bool)->bool {
  let role=pattern[i].z;
  if(violet){return role==2. || role==BLUE;}
  // A new plate at a poison site subdivides its stem. Relocating a
  // single terminal cannot also redirect the stem.
  return !moving || role!=VIOLET;
}
// An inherited arm can acquire a pivot before any relative has one.
// Re-use the role masks for independent and homologous changes, including
// scheduled buds. A pivot can lose the role even after pruning its arm.
fn swivelEdit(slot:u32,m:u32,s:vec4u)->bool {
  var seen=vec2u(0u);
  var joints=vec2u(0u);
  var stems=vec2u(0u);
  for(var k=s.z;k<s.z+s.w;k++){
    let uv=vec2u(edges[k].xy)-s.x;
    if(uv.x==uv.y){continue;}
    for(var side=0u;side<2u;side++){
      let j=uv[side];
      let word=j/32u;
      let bit=1u<<(j%32u);
      joints[word]|=seen[word]&bit;
      seen[word]|=bit;
      if(pattern[s.x+uv[1u-side]].z==VIOLET){stems[word]|=bit;}
    }
  }
  joints &= ~stems;
  var donor=0u;var donors=0u;
  var pivot=0u;var pivots=0u;
  var joint=0u;var choices=0u;
  for(var j=0u;j<s.y;j++){
    let code=pattern[s.x+j].z;
    if(code==${SWIVEL}.){
      pivots++;
      if(scramble(m+6800u+j)%pivots==0u){pivot=j;}
    }
    if(code<0. || code>=BLUE){continue;}
    donors++;
    if(scramble(m+6900u+j)%donors==0u){donor=j;}
    if((joints[j/32u]&(1u<<(j%32u)))==0u){continue;}
    choices++;
    if(scramble(m+7000u+j)%choices==0u){joint=j;}
  }
  if(donors==0u || (pivots==0u && choices==0u)){return false;}
  let gain=choices>0u && (pivots==0u || draw(m+6701u)<.5);
  let first=select(pivot,joint,gain);
  let site=pattern[s.x+first];
  var mask=vec2u(0u);
  mask[first/32u]=1u<<(first%32u);
  if(site.x!=0. && draw(m+6702u)<.65){
    for(var j=0u;j<s.y;j++){
      let p=pattern[s.x+j];
      if(p.x!=site.x || p.z!=site.z){continue;}
      let bit=1u<<(j%32u);
      if(!gain || (joints[j/32u]&bit)!=0u){mask[j/32u]|=bit;}
    }
  }
  requests.drafts[slot].graft.w=6u;
  requests.drafts[slot].motif=vec4u(mask,select(donor,NEW_SWIVEL,gain),countOneBits(mask.x)+countOneBits(mask.y));
  return true;
}
// A lateral brace is a genuine spring. A repeated edit can join several
// pairs at the same separation, without assuming a center or a ring.
// The nursery checks these spans against other organisms before payment.
fn brace(slot:u32,m:u32,first:u32)->bool {
  let b=animals[slot];let s=b.span;let n=b.phase.x;
  let tag=pattern[s.x+first].x;
  let repeat=tag!=0. && draw(m+7111u)<.72;
  var limit=24.*bodyScale;var count=0u;var chargeSum=0.;
  var donor=0u;
  for(var t=0u;t<n && count<8u;t++){
    let i=(first+t)%n;
    if(t>0u && (!repeat || pattern[s.x+i].x!=tag || pattern[s.x+i].z!=BLUE)){continue;}
    let a=plan[s.x+i].rest.xy;
    var best=limit;var to=n;
    for(var j=b.phase.w;j<n;j++){
      if(j==i || pattern[s.x+j].z!=BLUE){continue;}
      let z=plan[s.x+j].rest.xy;let d=length(a-z);
      if(d>=best){continue;}
      var ok=true;
      for(var k=s.z;k<s.z+s.w;k++){
        let uv=vec2u(edges[k].xy)-s.x;
        if(max(uv.x,uv.y)>=n){continue;}
        if(any(uv==vec2u(i))){
          donor=k-s.z;
          if(any(uv==vec2u(j))){ok=false;break;}
        }
        if(crosses(a,z,plan[s.x+uv.x].rest.xy,plan[s.x+uv.y].rest.xy)){ok=false;break;}
      }
      if(!ok){continue;}
      for(var k=0u;k<count;k++){
        let uv=vec2u(requests.drafts[slot].tips[k].xy);
        if((uv.x==j && uv.y==i) || crosses(a,z,plan[s.x+uv.x].rest.xy,plan[s.x+uv.y].rest.xy)){ok=false;break;}
      }
      if(!ok){continue;}
      for(var k=0u;k<n;k++){
        if(k==i || k==j){continue;}
        let c=plan[s.x+k];
        if(segmentDistance(c.rest.xy,a,z)<c.arm.z+armGap){ok=false;break;}
      }
      if(ok){best=d;to=j;}
    }
    if(to==n){continue;}
    requests.drafts[slot].tips[count]=vec4f(f32(i),f32(to),best,0.);
    chargeSum+=defenseCost(best,false,false);
    limit=best+.01*bodyScale;
    count++;
    if(!repeat){break;}
  }
  if(count==0u){return false;}
  requests.drafts[slot].graft=vec4u(donor,s.y,s.w,8u);
  requests.drafts[slot].motif=vec4u(1u,0u,0u,count);
  requests.drafts[slot].price.x+=chargeSum;
  return true;
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let slot=id.x;
  if(slot>=arrayLength(&animals)){return;}
  let b=animals[slot]; let s=b.span; let now=clock[0];
  if(s.y==0u || now<b.time.y){return;}
  requests.drafts[slot].edit=vec4u(0u);
  requests.drafts[slot].graft=vec4u(0u,s.y,s.w,0u);
  requests.drafts[slot].motif=vec4u(0u);
  requests.drafts[slot].price=vec4f(b.shape.zw,0.,0.);
  let m=variant(now,b.line.x);
  if(m==0u){return;}
  // Keep one quarter of variants for changes of role. A quarter of
  // these try a swivel before falling back to feeding organs.
  if(draw(m+751u)>.75){
    if(${scene.seedSwivelNodes!==false} && draw(m+6700u)<.25 && swivelEdit(slot,m,s)){return;}
    var donor=0u; var best=0xffffffffu;
    var fang=0u; var fangs=0u; var gut=0u; var guts=0u; var other=false;
    let origin=scramble(m+6100u)%s.y;
    for(var t=0u;t<s.y;t++){
      let j=(origin+t)%s.y;
      let code=pattern[s.x+j].z;
      if(code==${DIGESTER}.){
        guts++;
        if(scramble(m+6400u+j)%guts==0u){gut=j;}
      }
      if(code<0. || code>2.){continue;}
      if(code==0.){
        fangs++;
        if(scramble(m+6500u+j)%fangs==0u){fang=j;}
      }else{other=true;}
      // One draw per intake function, independent of its copy count.
      let rank=scramble(m+6101u+u32(code));
      if(rank<best){best=rank;donor=j;}
    }
    if(best==0xffffffffu){return;}
    // Fang specialists previously had no alternate diet to copy. They can
    // now trade one tooth for digestion or restore it from a sibling tooth.
    // Mixed diets keep half their draws for the larger diet changes below.
    if((fangs+guts)>0u && (!other || draw(m+6600u)<.5)){
      let gain=fangs>0u && (guts==0u || draw(m+6601u)<.5);
      let site=select(gut,fang,gain);
      var mask=vec2u(0u);
      mask[site/32u]=1u<<(site%32u);
      let replacement=select(donor,fang,fangs>0u);
      requests.drafts[slot].graft.w=6u;
      requests.drafts[slot].motif=vec4u(mask,select(replacement,NEW_GUT,gain),1u);
      return;
    }
    let role=pattern[s.x+donor].z;
    var targetSite=0u;var choices=0u;
    for(var j=0u;j<s.y;j++){
      let code=pattern[s.x+j].z;
      if(code<0. || code>2. || code==role){continue;}
      choices++;
      if(scramble(m+6200u+j)%choices==0u){targetSite=j;}
    }
    if(choices==0u){return;}
    // Change a single site, all copies of that tissue or the whole
    // feeding program. A single locus can thus outlive its founder role.
    let mode=draw(m+6300u);
    let old=pattern[s.x+targetSite].z;
    var bits=vec2u(0u);
    for(var j=0u;j<s.y;j++){
      let code=pattern[s.x+j].z;
      if(code<0. || code>2. || code==role){continue;}
      if(mode<.25 && j!=targetSite){continue;}
      if(mode<.5 && code!=old){continue;}
      bits[j/32u] |= 1u<<(j%32u);
    }
    // Armor stays in place through changes of diet. Only a direct
    // poison stem still needs its supporting chloroplast.
    if(role!=2. && b.phase.x>b.phase.w){
      for(var k=s.z;k<s.z+s.w;k++){
        let uv=vec2u(edges[k].xy);
        if(pattern[uv.y].z==VIOLET){
          let j=uv.x-s.x;
          bits[j/32u] &= ~(1u<<(j%32u));
        }
      }
      if(all(bits==vec2u(0u))){return;}
    }
    requests.drafts[slot].graft.w=6u;
    requests.drafts[slot].motif=vec4u(bits,donor,countOneBits(bits.x)+countOneBits(bits.y));
    return;
  }
  if(s.w==0u){return;}
  let n=b.phase.x; let base=b.phase.w;
  var start=n; var remove=0u; var add=0u;
  var kind=1u;
  var price=b.shape.z;
  // 1 extend, 2 prune, 3 move a terminal, 4 subdivide, 5 rejoin,
  // 7 sprout armor, 8 join blue neighbors, 9 undo braces, 10 sprout poison,
  // 11 insert a plate under a disposable poison tip.
  let mode=draw(m+752u);
  let last=pattern[N+s.z+s.w-1u].w;
  if(n>base && (mode<.22 || s.y>=64u)){
    // Reverse order keeps every remaining branch rooted. Brace rows
    // record their ordinal below -1, the marker for original rigid rods.
    if(last< -1.){
      let count=u32(-last)-1u;
      for(var j=0u;j<count;j++){price-=pattern[N+s.z+s.w-1u-j].y;}
      requests.drafts[slot].graft.w=9u;
      requests.drafts[slot].motif.w=count;
      requests.drafts[slot].price.x=max(0.,price);
      return;
    }
    kind=2u;
    start=u32(pattern[s.x+n-1u].w);
    if(start<base || start>=n){return;}
    remove=n-start;
    for(var t=0u;t<remove;t++){
      let k=s.z+s.w-remove+t;
      let row=pattern[N+k];
      price-=row.y;
      if(row.w>0.){
        // Rejoining a poison stem must leave the gland on a viable
        // support, even after earlier cells changed feeding roles.
        if(pattern[s.x+start+t].z==BLUE && !support(u32(edges[k].x),true,false)){return;}
        kind=5u;
      }
      requests.drafts[slot].tips[t]=vec4f(row.z,0.,edges[k].x-f32(s.x),row.w+1.);
    }
  }else if(n>base && mode<.46 && last==0.){
    // Only move a terminal cell. Earlier groups can carry descendants.
    kind=3u; start=n-1u;
    price-=pattern[N+s.z+s.w-1u].y;
  }
  var donor=0u; var firstEdge=0u; var motif=vec4u(0u);
  var tips:array<vec4f,16>;
  if(remove==0u){
    var roots:array<u32,8>;
    var shafts:array<u32,8>;
    var originalLinks=s.w-(n-base);
    var blueCount=0u;var blueSite=0u;
    for(var j=base;j<n;j++){
      if(pattern[s.x+j].z!=BLUE){continue;}
      blueCount++;
      if(scramble(m+7100u+j)%blueCount==0u){blueSite=j;}
    }
    if(blueCount>0u){
      for(var k=s.z;k<s.z+s.w;k++){originalLinks-=u32(pattern[N+k].w< -1.);}
      if(blueCount>1u && draw(m+7101u)<.3 && brace(slot,m,blueSite)){return;}
    }
    // Keep the original 32% blue draw. The next 16% try violet instead.
    // Each poison tip owns exactly one stem so it can be spent in isolation.
    let roll=draw(m+7102u);
    let growDefense=kind==1u && roll<.48;
    let moveDefense=kind==3u && passive(s.x+n-1u);
    let wantsViolet=select(roll>=.32,pattern[s.x+n-1u].z==VIOLET,moveDefense);
    var supportStart=n;
    if(growDefense || moveDefense){
      let offset=scramble(m+7103u)%start;
      for(var j=0u;j<start;j++){
        let u=(offset+j)%start;
        if(support(s.x+u,wantsViolet,moveDefense)){supportStart=u;break;}
      }
    }
    if(moveDefense && supportStart==n){return;}
    let defense=supportStart<n;
    let violet=defense && wantsViolet;
    let trySplit=!defense && kind==1u && originalLinks>0u && draw(m+753u)<.35;
    var ok=false;
    for(var attempt=0u;attempt<6u;attempt++){
      let r=scramble(m+attempt+4096u);
      let splitShaft=trySplit && attempt<4u;
      var root=scramble(r)%start;
      if(kind==1u && n>base && draw(r+10u)<.55){root=base+scramble(r+11u)%(n-base);}
      if(defense){
        if(attempt==0u || !support(s.x+root,violet,moveDefense)){root=supportStart;}
      }else if(passive(s.x+root)){continue;}
      if(kind==3u && u32(edges[s.z+s.w-1u].x)==s.x+root){continue;}
      roots[0]=root;
      let group=pattern[s.x+root].x;
      var copies=1u;
      let splitStem=pattern[s.x+root].z==VIOLET;
      let split=splitShaft || splitStem;
      if(splitShaft){
        // Find a soft shaft with enough length to fit another organ.
        // Only the original edge table can be redirected. It can be
        // split many times and the edits undone in reverse order.
        let offset=scramble(r+25u)%originalLinks;
        var picked=originalLinks;
        for(var j=0u;j<originalLinks;j++){
          let k=(offset+j)%originalLinks;
          let e=edges[s.z+k]; let uv=vec2u(e.xy)-s.x;
          if(max(uv.x,uv.y)>=n || pattern[N+s.z+k].w<0.){continue;}
          let a=plan[s.x+uv.x];let z=plan[s.x+uv.y];
          if(length(a.rest.xy-z.rest.xy)>a.arm.z+z.arm.z+2.*plan[s.x+root].arm.z+.3*bodyScale){
            picked=k;break;
          }
        }
        if(picked==originalLinks){continue;}
        shafts[0]=picked;
        let uv=vec2u(edges[s.z+picked].xy)-s.x;
        let tags=vec2f(pattern[s.x+uv.x].x,pattern[s.x+uv.y].x);
        if(any(tags>vec2f(0.)) && draw(r+26u)<.68){
          for(var j=0u;j<originalLinks;j++){
            let pq=vec2u(edges[s.z+j].xy)-s.x;
            if(j==picked || max(pq.x,pq.y)>=n || pattern[N+s.z+j].w<0.){continue;}
            let pairTags=vec2f(pattern[s.x+pq.x].x,pattern[s.x+pq.y].x);
            if(all(pairTags==tags) || all(pairTags==tags.yx)){
              if(copies==8u){copies=9u;break;}
              shafts[copies]=j;copies++;
            }
          }
          if(copies>8u){continue;}
        }
        for(var j=0u;j<copies;j++){roots[j]=u32(edges[s.z+shafts[j]].x)-s.x;}
      }else if(kind==1u && group!=0. && draw(r+12u)<.68){
        for(var j=0u;j<n;j++){
          if(j!=root && pattern[s.x+j].x==group){
            if(defense && !support(s.x+j,violet,false)){continue;}
            if(splitStem!=(pattern[s.x+j].z==VIOLET)){continue;}
            if(!defense && passive(s.x+j)){continue;}
            if(copies==8u){copies=9u;break;}
            roots[copies]=j;copies++;
          }
        }
        if(copies>8u){continue;}
      }
      if(splitStem){
        // Keep the expendable dose outermost. Use the same split,
        // clearance and reversal machinery as an ordinary shaft.
        for(var j=0u;j<copies;j++){
          let tip=plan[s.x+roots[j]].rest;
          shafts[j]=u32(tip.w);
          roots[j]=u32(tip.z);
        }
        root=roots[0];
      }
      let pair=!splitStem && !violet && kind==1u && draw(r+13u)<.46 && s.y+2u*copies<=64u;
      let unit=select(1u,2u,pair);
      let count=copies*unit;
      add=select(0u,count,kind==1u);
      if(s.y+add>64u){continue;}
      let second=scramble(r+14u)%s.w;
      let ij=vec2u(edges[s.z+second].xy)-s.x;
      let proximal=select(ij.x,ij.y,draw(r+15u)<.5);
      let distal=select(ij.x+ij.y-proximal,root,defense);
      donor=select(proximal,start,kind==3u);
      if(defense && kind==1u){donor=root;}
      firstEdge=select(second,s.w-1u,kind==3u);
      if(split){
        donor=root;firstEdge=shafts[0];
      }else if(pair){
        // Prefer the actual feeding joint of the proximal donor.
        for(var k=0u;k<s.w;k++){
          let e=vec2u(edges[s.z+k].xy);
          if(k!=second && any(e==vec2u(s.x+donor))){firstEdge=k;break;}
        }
      }
      // Check both final tissue donors, including the side branch of
      // a split shaft. Only defense edits can introduce passive tissue.
      if(!defense && (passive(s.x+donor) || (pair && passive(s.x+distal)))){continue;}
      motif=vec4u(unit,distal,second,copies);
      let angle=(draw(r+16u)-.5)*3.9;
      let bend=(draw(r+17u)-.5)*2.6;
      let scale=.78+.64*draw(r+18u);
      var cost=0.; ok=true;
      for(var t=0u;t<count;t++){
        let anchor=roots[t/unit];
        let end=t%unit==1u;
        var hand=pattern[s.x+anchor].y;
        let socket=select(anchor,start+t-1u,end);
        var a=plan[s.x+anchor].rest.xy;
        var arm=a;
        var socketEdge=s.w;
        if(split){
          socketEdge=shafts[t/unit];
          let far=u32(edges[s.z+socketEdge].y);
          arm=plan[far].rest.xy-a;
          if(pattern[far].x!=0.){hand=pattern[far].y;}
        }
        if(end){a=tips[t-1u].xy;}
        if(dot(arm,arm)<1e-5){arm=vec2f(1.,0.);}
        let theta=hand*select(angle+select(0.,bend,end),1.5707963+bend*.6,split);
        let dir=turn(normalize(arm),vec2f(cos(theta),sin(theta)));
        let rad=plan[s.x+select(donor,distal,end)].arm.z;
        let originRadius=plan[s.x+select(anchor,donor,end)].arm.z;
        let k=s.z+select(firstEdge,second,end);
        var d=max(originRadius+rad+armGap,edges[k].z*scale);
        var p=a+d*dir;
        if(split && !end){
          let e=edges[s.z+socketEdge];
          let far=plan[u32(e.y)];
          let lo=originRadius+rad+tipGap;
          let hi=length(arm)-far.arm.z-rad-tipGap;
          if(hi<lo){ok=false;break;}
          d=mix(lo,hi,.25+.5*draw(r+27u));
          p=a+normalize(arm)*d;
          cost+=splitCost(s.z+socketEdge,length(arm)-d,e.z,splitStem);
          hand*=f32(socketEdge+2u);
        }
        // Reject crossings and buried tips, including earlier copies in this sketch.
        for(var j=0u;j<start;j++){
          if(j==socket){continue;}
          let c=plan[s.x+j];
          if(length(p-c.rest.xy)<rad+c.arm.z+tipGap || segmentDistance(c.rest.xy,a,p)<c.arm.z){ok=false;break;}
        }
        if(!ok){break;}
        for(var j=0u;j<s.w;j++){
          if(j==socketEdge){continue;}
          let uv=vec2u(edges[s.z+j].xy)-s.x;
          if(max(uv.x,uv.y)>=start){continue;}
          let x=plan[s.x+uv.x].rest.xy; let y=plan[s.x+uv.y].rest.xy;
          if(segmentDistance(p,x,y)<rad || crosses(a,p,x,y)){ok=false;break;}
        }
        if(!ok){break;}
        for(var j=0u;j<t;j++){
          let u=u32(tips[j].z); let v=tips[j].xy;
          var x=vec2f(0.);
          if(u<start){x=plan[s.x+u].rest.xy;}else{x=tips[u-start].xy;}
          let rr=plan[s.x+select(donor,distal,j%unit==1u)].arm.z;
          if(length(p-v)<rad+rr+tipGap || segmentDistance(p,x,v)<rad || crosses(a,p,x,v)
            || (start+j!=socket && segmentDistance(v,a,p)<rr)){ok=false;break;}
        }
        if(!ok){break;}
        tips[t]=vec4f(p,f32(socket),hand);
        cost+=select(charge(k,d),defenseCost(d,true,violet),defense);
      }
      if(ok){
        if(split){kind=select(4u,11u,splitStem);}
        if(defense && kind==1u){kind=select(7u,10u,violet);}
        price+=cost;
        break;
      }
    }
    if(!ok){return;}
    for(var t=0u;t<motif.x*motif.w;t++){requests.drafts[slot].tips[t]=tips[t];}
  }
  let end=n+add-remove;
  var shift=vec2f(0.);
  for(var j=0u;j<start;j++){shift+=plan[s.x+j].rest.xy;}
  for(var j=start;j<end;j++){shift+=tips[j-start].xy;}
  shift/=f32(end);
  var radius=0.;
  for(var j=0u;j<start;j++){
    let c=plan[s.x+j];radius=max(radius,length(c.rest.xy-shift)+c.arm.z);
  }
  for(var j=start;j<end;j++){
    let t=j-start;
    let d=select(donor,motif.y,t%motif.x==1u);
    radius=max(radius,length(tips[t].xy-shift)+plan[s.x+d].arm.z);
  }
  requests.drafts[slot].edit=vec4u(start,remove,add,donor);
  requests.drafts[slot].graft=vec4u(firstEdge,s.y,s.w,kind);
  requests.drafts[slot].motif=motif;
  requests.drafts[slot].price=vec4f(max(0.,price),radius,shift);
}
`,[scene.records,scene.clock,scene.plan,scene.edges,scene.pattern,requests]);
}

export function copyPlan(scene,requests,types) {
  return scene.onSpawn('Write the inherited plan and remap buds',
    [scene.plan,scene.pattern,requests,scene.records,scene.edges],types+candidateLayout(scene)+/* wgsl */`
@group(0) @binding(1) var<storage,read_write> plan:array<Cell>;
@group(0) @binding(2) var<storage,read_write> pattern:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> requests:Candidates;
@group(0) @binding(4) var<storage> animals:array<Animal>;
@group(0) @binding(5) var<storage> edges:array<vec4f>;
const N=${scene.capacity}u;
${materials(scene)}
fn spawn(job:Birth) {
  let core=animals[job.parent].phase.x+job.edit.z-job.edit.y;
  let shift=requests.drafts[job.parent].price.zw;
  for(var j=0u;j<job.n;j++){
    let src=sourcePoint(job,j);
    var c=plan[src];
    var locus=pattern[src];
    locus.z=select(pattern[sourceTissue(job,j)].z,${BLUE_ARMOR}.,isBlueBirth(job,j));
    if(isVioletBirth(job,j)){locus.z=${VIOLET_POISON}.;}
    if(isNewGut(job,j)){locus.z=${DIGESTER}.;}
    if(isNewSwivel(job,j)){locus.z=${SWIVEL}.;}
    if(moved(job,j)){
      let t=j-job.edit.x;
      let tip=requests.drafts[job.parent].tips[t];
      c=Cell(vec4f(tip.xy,0.,0.),vec4f(0.,0.,c.arm.z,0.),vec4f(0.));
      // A violet tip stores its local anchor and stem for regrowth.
      // Further edits only append or remove later groups, leaving these
      // local indices stable for every inherited, unmoved tip.
      if(locus.z==${VIOLET_POISON}.){
        c.rest.z=tip.z;
        c.rest.w=f32(select(job.links-1u,job.graft.z+t,isNewPoint(job,j)));
      }
      // The two organs of a repeated unit have distinct homology groups.
      if(isNewPoint(job,j)){
        locus=vec4f(f32(128u+job.edit.x+t%job.motif.x),sign(tip.w),locus.z,f32(job.edit.x));
      }else{
        locus.x=0.;locus.y=tip.w;
      }
    }else if(locus.z==${VIOLET_POISON}. && (job.graft.w==11u || job.graft.w==5u)){
      // The stem keeps its edge index. Repair must follow its new
      // endpoint after insertion or the old one after pruning.
      for(var t=0u;t<job.edit.y+job.edit.z;t++){
        let tip=requests.drafts[job.parent].tips[t];
        if(abs(tip.w)==c.rest.w+2.){
          c.rest.z=select(tip.z,f32(job.edit.x+t),job.graft.w==11u);
          break;
        }
      }
    }else if(j>=core){
      c.rest.z=f32(childLocal(job,u32(c.rest.z)));
      c.rest.w=f32(childLocal(job,u32(c.rest.w)));
      c.stage.z+=f32(job.edit.z)-f32(job.edit.y);
    }
    c.rest=vec4f(c.rest.xy-shift,c.rest.zw);
    plan[job.dst+j]=c;
    pattern[job.dst+j]=locus;
  }
  for(var k=0u;k<job.links;k++){
    var price=pattern[N+sourceEdge(job,k)];
    if(job.graft.w==8u && k>=job.graft.z){
      let t=k-job.graft.z;
      price=vec4f(0.,defenseCost(requests.drafts[job.parent].tips[t].z,false,false),0.,-f32(t+2u));
    }else if(isNewEdge(job,k) || (job.graft.w==3u && k+1u==job.links)){
      let t=select(0u,k-job.graft.z,isNewEdge(job,k));
      let a=u32(requests.drafts[job.parent].tips[t].z);
      let len=length(plan[job.dst+a].rest.xy-plan[job.dst+job.edit.x+t].rest.xy);
      price=vec4f(price.x,charge(sourceEdge(job,k),len),0.,0.);
      let role=pattern[job.dst+job.edit.x+t].z;
      if(role==${BLUE_ARMOR}. || role==${VIOLET_POISON}.){price.y=defenseCost(len,true,role==${VIOLET_POISON}.);}
      let code=abs(requests.drafts[job.parent].tips[t].w);
      if(code>1.){
        let idx=job.edgeSrc+u32(code)-2u;
        let e=edges[idx];
        let far=plan[u32(e.y)].rest.xy;
        let mid=requests.drafts[job.parent].tips[t].xy;
        price.y+=splitCost(idx,length(far-mid),e.z,job.graft.w==11u);
        price.z=e.z;
        price.w=code-1.;
      }
    }
    pattern[N+job.edgeDst+k]=price;
  }
}`);
}
