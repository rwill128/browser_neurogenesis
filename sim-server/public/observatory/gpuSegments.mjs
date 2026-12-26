// Midpoints use the same periodic bins as cells. This transient index
// has one list entry per live spring, regardless of how many tiles it spans.
// It is rebuilt from the device pose and never serialized with the world.
export const segmentWGSL = /* wgsl */`
const SEGMENT_NEXT = 1u+CONTACT_BUCKETS;
fn segmentFirst(bin:vec2i)->u32 {
  return atomicLoad(&segments[1u+contactKey(bin)]);
}
fn segmentNext(k:u32)->u32 {
  return atomicLoad(&segments[SEGMENT_NEXT+k]);
}
fn segmentReach()->f32 {
  return bitcast<f32>(atomicLoad(&segments[0]));
}
fn segmentRadius(k:u32)->f32 {
  return bitcast<f32>(atomicLoad(&segments[SEGMENT_NEXT+arrayLength(&edges)+k]));
}
`;

export const RELAXATIONS=4;
export const segmentIndex = /* wgsl */`
@group(0) @binding(10) var<storage,read_write> segments:array<atomic<u32>>;
@compute @workgroup_size(128)
fn clearSegments(@builtin(global_invocation_id) tid:vec3u) {
  let i=contactIndex(tid);
  if(i<3u*B*${RELAXATIONS}u+1u){atomicStore(&segments[SEGMENT_NEXT+2u*L+i],0u);}
  if(i<=CONTACT_BUCKETS){
    atomicStore(&segments[i],select(CONTACT_NONE,0u,i==0u));
  }
}
@compute @workgroup_size(64)
fn indexSegments(@builtin(global_invocation_id) tid:vec3u) {
  let k=contactIndex(tid);
  if(k>=L){return;}
  let ab=vec2u(edges[k].xy);
  if(ab.x==ab.y){
    atomicStore(&segments[SEGMENT_NEXT+k],CONTACT_INACTIVE);
    return;
  }
  let radius=min(traits[ab.x].x,traits[ab.y].x)*data[B+R+k].x;
  atomicStore(&segments[SEGMENT_NEXT+arrayLength(&edges)+k],bitcast<u32>(radius));
  if(live[ab.x].z<=0. || live[ab.y].z<=0.){
    atomicStore(&segments[SEGMENT_NEXT+k],CONTACT_INACTIVE);
    return;
  }
  let a=pos[ab.x].xy;
  let halfArm=0.5*image(pos[ab.y].xy-a);
  let bucket=1u+contactKey(contactBin(a+halfArm));
  atomicStore(&segments[SEGMENT_NEXT+k],atomicExchange(&segments[bucket],k));
  atomicMax(&segments[0],bitcast<u32>(length(halfArm)+radius));
}
`;

// The ordinary solver handles impacts, torque and finite-width struts.
// After its projection even a pair with clear endpoints can still form an
// X. Move the two meshes apart without adding a second impact velocity.
// Store corrections per body so that every joint keeps its resting length.
export const segmentBarrier = /* wgsl */`
const SEP_SCALE=16384.;
const DRIFT=SEGMENT_NEXT+2u*L;
fn shiftRow(body:u32,step:u32)->u32 {return DRIFT+1u+3u*(step*B+body);}
fn touched(body:u32)->bool {return atomicLoad(&segments[shiftRow(body,phase-1u)+2u])!=0u;}
fn accumulate(body:u32,d:vec2f) {
  let k=shiftRow(body,phase);
  let q=vec2i(round(SEP_SCALE*d));
  atomicAdd(&segments[k],bitcast<u32>(q.x));
  atomicAdd(&segments[k+1u],bitcast<u32>(q.y));
  atomicAdd(&segments[k+2u],1u);
}
fn ortho(a:vec2f,b:vec2f)->f32 {return dot(perp(a),b);}

// Signed distances to a separating line normal to the shortest escape.
// The two endpoints were on one side at tick opening for a new crossing.
// In an old tangle the opening pose can itself be crossed.
fn separation(a:vec2u,b:vec2u,d:vec2f,e:vec2f,f:vec2f,r:f32)->vec4f {
  let inv=inverseSqrt(dot(e,e));
  let n=perp(e)*inv;
  let x=dot(d,n);
  let y=dot(d+f,n);
  let old=perp(image(prior[a.y].xy-prior[a.x].xy));
  let before=dot(old,image(prior[b.x].xy-prior[a.x].xy));
  let after=dot(old,image(prior[b.y].xy-prior[a.x].xy));
  let positive=before>=0. && after>=0.;
  let negative=before<=0. && after<=0.;
  let signKnown=positive!=negative;
  let positiveGap=-min(x,y);
  let negativeGap=max(x,y);
  let plus=select(positiveGap<=negativeGap,positive,signKnown);
  let depth=.45*r+select(negativeGap,positiveGap,plus)+.035;
  return vec4f(select(-n,n,plus),depth,select(0.,1.,signKnown));
}
fn uncross(i:u32,j:u32,a:vec2u,b:vec2u,e:vec2f,d:vec2f,f:vec2f) {
  let sideA=ortho(e,d); let sideB=ortho(e,d+f);
  if(sideA*sideB>=0.){return;}
  let sideC=ortho(f,-d); let sideD=ortho(f,e-d);
  if(sideC*sideD>=0.){return;}
  let u=owner(a.x);let v=owner(b.x);
  let m=data[M+3u*u+1u];let k=data[M+3u*v+1u];
  let wu=select(m.x,0.,m.w==1.);
  let wv=select(k.x,0.,k.w==1.);
  let total=wu+wv;
  if(total<=0.){return;}
  let p=separation(a,b,d,e,f,segmentRadius(i));
  let q=separation(b,a,-d,f,e,segmentRadius(j));
  let useA=p.w>q.w || (p.w==q.w && p.z<=q.z);
  var direction=select(-q.xy,p.xy,useA);
  var depth=select(q.z,p.z,useA);
  if(p.w+q.w==0.){
    // Keep the final pass for new crossings induced by earlier shifts.
    if(phase+1u==${RELAXATIONS}u){return;}
    // In a knot, several opposing local normals can cancel. Give all
    // crossed links of that pair one common escape direction by projecting
    // the two spans on the line between their mass centers.
    let centers=image(data[M+3u*v].xy-data[M+3u*u].xy);
    if(dot(centers,centers)>.0001){
      direction=normalize(centers);
      depth=max(0.,dot(e,direction))-min(dot(d,direction),dot(d+f,direction))
        +segmentRadius(i)+segmentRadius(j)+.1;
    }
    depth=min(select(1.1,2.5,phase==0u),depth);
  }
  let push=direction*(depth/total);
  if(wu>0.){accumulate(u,-wu*push);}
  if(wv>0.){accumulate(v,wv*push);}
}

@compute @workgroup_size(64)
fn findCrossings(@builtin(global_invocation_id) tid:vec3u) {
  let i=contactIndex(tid);
  if(i>=L || segmentNext(i)==CONTACT_INACTIVE){return;}
  let a=vec2u(edges[i].xy);
  if(phase>0u && !touched(owner(a.x))){return;}
  let x=pos[a.x].xy;let e=image(pos[a.y].xy-x);
  let mid=x+.5*e;
  // The longer shaft owns the query. This bounds each search by its
  // own size even if an unusually long limb exists elsewhere on the map.
  let length2=dot(e,e);
  // Further passes need only the meshes that moved. Other segments
  // can be anywhere within the previous translation bound of their bin.
  var radius=.5*sqrt(length2);
  if(phase>0u){radius=segmentReach()+bitcast<f32>(atomicLoad(&segments[DRIFT]));}
  let extent=.5*abs(e)+radius+.001;
  let lo=contactBin(mid-extent);
  let stop=min(contactBin(mid+extent)+vec2i(1),lo+CONTACT_DIMS);
  for(var y=lo.y;y<stop.y;y++){
    for(var col=lo.x;col<stop.x;col++){
      for(var j=segmentFirst(vec2i(col,y));j!=CONTACT_NONE;j=segmentNext(j)){
        let b=vec2u(edges[j].xy);
        if(owner(a.x)==owner(b.x)){continue;}
        let d=image(pos[b.x].xy-x);
        let f=image(pos[b.y].xy-pos[b.x].xy);
        let other=dot(f,f);
        if(phase==0u){
          if(other>length2 || (other==length2 && j>=i)){continue;}
        }else if(j>=i && touched(owner(b.x))){continue;}
        uncross(i,j,a,b,e,d,f);
      }
    }
  }
}

@compute @workgroup_size(64)
fn separateMeshes(@builtin(global_invocation_id) tid:vec3u) {
  let body=contactIndex(tid);
  if(body>=B){return;}
  let k=shiftRow(body,phase);
  let count=atomicLoad(&segments[k+2u]);
  if(count==0u){return;}
  let q=vec2i(bitcast<i32>(atomicLoad(&segments[k])),bitcast<i32>(atomicLoad(&segments[k+1u])));
  let shift=vec2f(q)/(SEP_SCALE*f32(count));
  var distance=max(abs(shift.x),abs(shift.y));
  for(var j=0u;j<phase;j++){
    let row=shiftRow(body,j);
    let sum=vec2i(bitcast<i32>(atomicLoad(&segments[row])),bitcast<i32>(atomicLoad(&segments[row+1u])));
    let n=f32(max(1u,atomicLoad(&segments[row+2u])));
    distance+=f32(max(abs(sum.x),abs(sum.y)))/(SEP_SCALE*n);
  }
  atomicMax(&segments[DRIFT],bitcast<u32>(distance));
  var bound=0.;
  let span=vec2u(data[body].xy);
  for(var i=span.x;i<span.y;i++){
    if(live[i].z<=0. || !movable(i)){continue;}
    let p=pos[i];let xy=p.xy+shift;
    pos[i]=vec4f(xy-CONTACT_SPAN*floor(xy/CONTACT_SPAN),p.zw);
    let prev=bitcast<f32>(atomicLoad(&delta[16u*(B+i)]));
    bound=max(bound,traits[i].x+prev+distance);
  }
  atomicMax(&grid[0],bitcast<u32>(bound));
}
`;
