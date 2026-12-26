import { linkCost } from '../full-sim/js/engine/linkGenes.mjs';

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
    const locus=f ? Math.abs(f)%16+1 : s ? 32+Math.abs(s) : 0;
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
${materials(scene)}
fn segmentDistance(p:vec2f,a:vec2f,b:vec2f)->f32 {
  let v=b-a;
  return length(p-a-v*clamp(dot(p-a,v)/max(dot(v,v),1e-6),0.,1.));
}
fn cross2(a:vec2f,b:vec2f)->f32{return a.x*b.y-b.x*a.y;}
fn crosses(a:vec2f,b:vec2f,x:vec2f,y:vec2f)->bool{
  return cross2(b-a,x-a)*cross2(b-a,y-a)<0. && cross2(y-x,a-x)*cross2(y-x,b-x)<0.;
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
  // Use the quarter of variants previously reserved for non-structural
  // change. Give each available intake function one draw, regardless of
  // how many times a radial or segmented program repeats it. No organ
  // comes from outside this parent's genome. Exclude thorns (role -1).
  if(draw(m+751u)>.75){
    var donor=0u; var best=0xffffffffu;
    let origin=scramble(m+6100u)%s.y;
    for(var t=0u;t<s.y;t++){
      let j=(origin+t)%s.y;
      let code=pattern[s.x+j].z;
      if(code<0. || code>2.){continue;}
      let rank=scramble(m+6101u+u32(code));
      if(rank<best){best=rank;donor=j;}
    }
    if(best==0xffffffffu){return;}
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
    requests.drafts[slot].graft.w=6u;
    requests.drafts[slot].motif=vec4u(bits,donor,countOneBits(bits.x)+countOneBits(bits.y));
    return;
  }
  if(s.w==0u){return;}
  let n=b.phase.x; let base=b.phase.w;
  var start=n; var remove=0u; var add=0u;
  var kind=1u;
  var price=b.shape.z;
  // 1 extend, 2 prune, 3 move a terminal, 4 subdivide, 5 rejoin.
  let mode=draw(m+752u);
  if(n>base && (mode<.22 || s.y>=64u)){
    // Every addition appends one edge per cell. Previously reserved
    // developmental edges precede the entire evolving suffix.
    kind=2u;
    start=u32(pattern[s.x+n-1u].w);
    if(start<base || start>=n){return;}
    remove=n-start;
    for(var t=0u;t<remove;t++){
      let k=s.z+s.w-remove+t;
      let row=pattern[N+k];
      price-=row.y;
      if(row.w>0.){kind=5u;}
      requests.drafts[slot].tips[t]=vec4f(row.z,0.,edges[k].x-f32(s.x),row.w+1.);
    }
  }else if(n>base && mode<.46 && pattern[N+s.z+s.w-1u].w==0.){
    // Only move a terminal cell. Earlier groups can carry descendants.
    kind=3u; start=n-1u;
    price-=pattern[N+s.z+s.w-1u].y;
  }
  var donor=0u; var firstEdge=0u; var motif=vec4u(0u);
  var tips:array<vec4f,16>;
  if(remove==0u){
    var roots:array<u32,8>;
    var shafts:array<u32,8>;
    let originalLinks=s.w-(n-base);
    let trySplit=kind==1u && originalLinks>0u && draw(m+753u)<.35;
    var ok=false;
    for(var attempt=0u;attempt<6u;attempt++){
      let r=scramble(m+attempt+4096u);
      let split=trySplit && attempt<4u;
      var root=scramble(r)%start;
      if(kind==1u && n>base && draw(r+10u)<.55){root=base+scramble(r+11u)%(n-base);}
      if(kind==3u && u32(edges[s.z+s.w-1u].x)==s.x+root){continue;}
      roots[0]=root;
      let group=pattern[s.x+root].x;
      var copies=1u;
      if(split){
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
          if(length(a.rest.xy-z.rest.xy)>a.arm.z+z.arm.z+2.*plan[s.x+root].arm.z+.3){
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
            if(copies==8u){copies=9u;break;}
            roots[copies]=j;copies++;
          }
        }
        if(copies>8u){continue;}
      }
      let pair=kind==1u && draw(r+13u)<.46 && s.y+2u*copies<=64u;
      let unit=select(1u,2u,pair);
      let count=copies*unit;
      add=select(0u,count,kind==1u);
      if(s.y+add>64u){continue;}
      let second=scramble(r+14u)%s.w;
      let ij=vec2u(edges[s.z+second].xy)-s.x;
      let proximal=select(ij.x,ij.y,draw(r+15u)<.5);
      let distal=ij.x+ij.y-proximal;
      donor=select(proximal,start,kind==3u);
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
        var d=max(originRadius+rad+.35,edges[k].z*scale);
        var p=a+d*dir;
        if(split && !end){
          let e=edges[s.z+socketEdge];
          let far=plan[u32(e.y)];
          let lo=originRadius+rad+.12;
          let hi=length(arm)-far.arm.z-rad-.12;
          if(hi<lo){ok=false;break;}
          d=mix(lo,hi,.25+.5*draw(r+27u));
          p=a+normalize(arm)*d;
          cost+=pattern[N+s.z+socketEdge].x*(length(arm)-d-e.z);
          hand*=f32(socketEdge+2u);
        }
        // Reject crossings and buried tips, including earlier copies in this sketch.
        for(var j=0u;j<start;j++){
          if(j==socket){continue;}
          let c=plan[s.x+j];
          if(length(p-c.rest.xy)<rad+c.arm.z+.12 || segmentDistance(c.rest.xy,a,p)<c.arm.z){ok=false;break;}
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
          if(length(p-v)<rad+rr+.12 || segmentDistance(p,x,v)<rad || crosses(a,p,x,v)
            || (start+j!=socket && segmentDistance(v,a,p)<rr)){ok=false;break;}
        }
        if(!ok){break;}
        tips[t]=vec4f(p,f32(socket),hand);
        cost+=charge(k,d);
      }
      if(ok){
        if(split){kind=4u;}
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
    locus.z=pattern[sourceTissue(job,j)].z;
    if(moved(job,j)){
      let t=j-job.edit.x;
      let tip=requests.drafts[job.parent].tips[t];
      c=Cell(vec4f(tip.xy,0.,0.),vec4f(0.,0.,c.arm.z,0.),vec4f(0.));
      // The two organs of a repeated unit have distinct homology groups.
      if(isNewPoint(job,j)){
        locus=vec4f(f32(128u+job.edit.x+t%job.motif.x),sign(tip.w),locus.z,f32(job.edit.x));
      }else{
        locus.x=0.;locus.y=tip.w;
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
    if(isNewEdge(job,k) || (job.graft.w==3u && k+1u==job.links)){
      let t=select(0u,k-job.graft.z,isNewEdge(job,k));
      let a=u32(requests.drafts[job.parent].tips[t].z);
      let len=length(plan[job.dst+a].rest.xy-plan[job.dst+job.edit.x+t].rest.xy);
      price=vec4f(price.x,charge(sourceEdge(job,k),len),0.,0.);
      let code=abs(requests.drafts[job.parent].tips[t].w);
      if(code>1.){
        let idx=job.edgeSrc+u32(code)-2u;
        let e=edges[idx];
        let far=plan[u32(e.y)].rest.xy;
        let mid=requests.drafts[job.parent].tips[t].xy;
        price.y+=pattern[N+idx].x*(length(far-mid)-e.z);
        price.z=e.z;
        price.w=code-1.;
      }
    }
    pattern[N+job.edgeDst+k]=price;
  }
}`);
}
