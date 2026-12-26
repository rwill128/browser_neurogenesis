import { SWIVEL } from './gpuSwivel.mjs';
import { Founder } from './founders.mjs';

// A bearing chooses two connected arms in its own rest mesh. A new stalk,
// a deleted brace or an inserted node can all change those addresses.
// Rebuild them on the device at birth, never copy parent slot numbers.
const genetics = scene => /* wgsl */`
const N=${scene.capacity}u;
const JOINT=${SWIVEL}.;
@group(0) @binding(1) var<storage> plan:array<vec4f>;
@group(0) @binding(2) var<storage> pattern:array<vec4f>;
@group(0) @binding(3) var<storage> links:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> pivots:array<Bearing>;
@group(0) @binding(5) var<storage,read_write> rods:array<Rod>;
@group(0) @binding(6) var<storage> tissue:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> last:array<vec2u>;
// Detect an actual change in the living mesh on nursery visits. Oversize
// bodies are always rechecked, so the cache never limits development.
fn living(s:vec4u)->vec2u{
  var mask=vec2u();
  for(var j=0u;j<min(s.y,64u);j++){
    if(tissue[s.x+j].z>0.){mask[j/32u]|=1u<<(j%32u);}
  }
  return mask;
}
fn dice(key:u32)->f32{
  var v=key;
  v=(v^(v>>16u))*0x7feb352du; v=(v^(v>>15u))*0x846ca68bu;
  return f32((v^(v>>16u))>>8u)/16777216.;
}
fn genes(key:u32)->Bearing{
  var g=Bearing();
  // Range in radians, slew per tick, torque fraction, signed response.
  g.motor=vec4f(.45+1.7*dice(key),.032+.125*dice(key+1u),.25+.75*dice(key+2u),
    select(.5+.5*dice(key+3u),-.95,dice(key+4u)<.15));
  g.sense=vec4f(11.*dice(key+5u),dice(key+6u),.64*(dice(key+7u)-.5),dice(key+8u));
  g.weights=2.*vec4f(dice(key+9u),dice(key+10u),dice(key+11u),dice(key+12u))-1.;
  return g;
}
fn sprout(key:u32)->Rod{
  var r=Rod();
  r.rate=vec4f(.35+1.05*dice(key),.045+.20*dice(key+1u),
               .025+.10*dice(key+2u),.65+.95*dice(key+3u));
  r.tune=vec4f(.22+.76*dice(key+4u),.46+.54*dice(key+5u),0.,0.);
  return r;
}
fn shift(v:f32,lo:f32,hi:f32,key:u32)->f32{
  if(dice(key)>.045){return v;}
  return clamp(v+(dice(key+317u)-.5)*.4*(hi-lo),lo,hi);
}
fn tweak(gene:Bearing,key:u32)->Bearing{
  var g=gene;
  g.motor.x=shift(g.motor.x,.12,2.55,key);
  g.motor.y=shift(g.motor.y,.01,.24,key+1u);
  g.motor.z=shift(g.motor.z,.08,1.,key+2u);
  g.motor.w=shift(g.motor.w,-1.,1.,key+3u);
  if(dice(key+4u)<.025){g.motor.w=-g.motor.w;}
  g.sense.x=shift(g.sense.x,0.,24.,key+5u);
  g.sense.y=shift(g.sense.y,0.,1.,key+6u);
  g.sense.z=shift(g.sense.z,-1.6,1.6,key+7u);
  g.sense.w=shift(g.sense.w,0.,1.,key+8u);
  for(var j=0u;j<4u;j++){g.weights[j]=shift(g.weights[j],-1.,1.,key+9u+j);}
  return g;
}
fn tweakRod(gene:Rod,key:u32)->Rod{
  if(dice(key)<.035){
    if(gene.rate.x>0.){return Rod();}
    return sprout(key+72u);
  }
  if(gene.rate.x<=0.){return Rod();}
  var r=gene;
  r.rate.x=shift(r.rate.x,.15,1.65,key+1u);
  r.rate.y=shift(r.rate.y,.01,.35,key+2u);
  r.rate.z=shift(r.rate.z,.01,.24,key+3u);
  r.rate.w=shift(r.rate.w,.25,2.,key+4u);
  r.tune.x=shift(r.tune.x,-.45,.997,key+5u);
  r.tune.y=shift(r.tune.y,.25,1.,key+6u);
  return r;
}
fn rest(p:u32)->vec2f{return plan[p*3u].xy;}
fn locus(p:u32,first:u32)->u32 {
  let site=u32(pattern[p].x);
  return select(128u+p-first,site,site!=0u);
}
// Follow an outward branch to its working end. Stop at a fork rather
// than treating all of the tissues on the far side as a single organ.
fn terminal(pivot:u32,arm:u32,s:vec4u)->u32{
  var a=pivot; var b=arm;
  for(var t=0u;t<s.y;t++){
    var found=b;
    for(var j=s.z;j<s.z+s.w;j++){
      let ij=vec2u(links[j].xy);
      if(ij.x==ij.y || (ij.x!=b && ij.y!=b)){continue;}
      let other=ij.x+ij.y-b;
      if(other==a || tissue[other].z<=0.){continue;}
      if(found!=b || other==pivot || dot(rest(other)-rest(b),rest(b)-rest(pivot))<=0.){return b;}
      found=other;
    }
    if(found==b){break;}
    a=b;b=found;
  }
  return b;
}
fn mount(i:u32,s:vec4u)->vec4f{
  if(tissue[i].z<=0.){return vec4f();}
  var support=i;var arm=i;
  var low=1e15;var high=-1e15;
  for(var k=s.z;k<s.z+s.w;k++){
    let ij=vec2u(links[k].xy);
    if(ij.x==ij.y || (ij.x!=i && ij.y!=i)){continue;}
    let p=ij.x+ij.y-i;
    if(tissue[p].z<=0.){continue;}
    let axis=rest(p);
    let r=dot(axis,axis)+.0001*f32(p-s.x);
    if(r<low){low=r;support=p;}
    if(r>=high){high=r;arm=p;}
  }
  if(arm==support){return vec4f();}
  let a=rest(i)-rest(support); let b=rest(arm)-rest(i);
  let tip=terminal(i,arm,s);
  return vec4f(vec3f(vec3u(support,arm,tip)-vec3u(s.x)+1u),atan2(a.x*b.y-a.y*b.x,dot(a,b)));
}
fn orient(k:u32,s:vec4u,r:Rod)->Rod{
  let ij=vec2u(links[k].xy);
  if(r.rate.x<=0. || ij.x==ij.y || pattern[N+k].w<0.){return Rod();}
  let l=rest(ij.x);let h=rest(ij.y);
  let reverse=dot(l,l)>dot(h,h);
  let a=select(ij.x,ij.y,reverse);
  let b=select(ij.y,ij.x,reverse);
  var result=r;
  result.tune.z=f32(a-s.x+1u);
  result.tune.w=f32(terminal(a,b,s)-s.x+1u);
  result.state=vec4f();
  return result;
}
`;

export async function jointInheritance(scene,layout){
  const {records,plan,pattern,edges,swivels,extensors}=scene;
  const last=scene.storage('Last joint layout',8*scene.bodyCapacity,0,{save:false});
  const buffers=[plan,pattern,edges,swivels,extensors,scene.live,last];
  const common=layout+genetics(scene);
  const seed=await scene.kernel('Differentiate bearings and sliding struts',common+/* wgsl */`
@group(0) @binding(0) var<storage> records:array<vec4u>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let slot=id.x;
  if(slot>=${scene.bodyCapacity}u){return;}
  let s=records[8u*slot];
  if(s.y==0u){return;}
  last[slot]=living(s);
  let seed=${scene.world.seed>>>0}u^((1u+records[8u*slot+1u].x)*0x973c9f3du);
  for(var i=s.x;i<s.x+s.y;i++){
    var p=genes(seed^(locus(i,s.x)*0x159a55e5u));
    if(pattern[i].z==JOINT){p.frame=mount(i,s);}
    pivots[i]=p;
  }
  for(var k=s.z;k<s.z+s.w;k++){
    let ij=vec2u(links[k].xy);
    let key=seed^((locus(ij.x,s.x)*71u+locus(ij.y,s.x))*0xa4c1c813u);
    var r=Rod();
    if(${scene.seedSwivelNodes && scene.bodies[0] instanceof Founder} && dice(key)<.055){r=sprout(key+73u);}
    rods[k]=orient(k,s,r);
  }
}`,[records,...buffers]);
  await scene.onSpawn('Inherit articulated anatomy',buffers,common+/* wgsl */`
fn spawn(job:Birth){
  let s=vec4u(job.dst,job.n,job.edgeDst,job.links);
  last[job.child]=living(s);
  let repeat=draw(job.seed+25103u)<.52;
  for(var j=0u;j<s.y;j++){
    let i=s.x+j;
    var p=pivots[sourcePoint(job,j)];
    p.state=vec4f(); p.frame=vec4f();
    let key=job.seed^(select(256u+j,locus(i,s.x),repeat)*0x65477191u);
    // Old saves carry no motor genes. Give a newly differentiated
    // locus its starting variation without activating ancestral tissue.
    if(p.motor.x==0.){p=genes(key);}
    if(job.seed!=0u){p=tweak(p,key);}
    if(pattern[i].z==JOINT){p.frame=mount(i,s);}
    pivots[i]=p;
  }
  for(var j=0u;j<s.w;j++){
    let k=s.z+j;
    var r=rods[sourceEdge(job,j)];
    if(job.seed!=0u){
      let ij=vec2u(links[k].xy);
      let site=select(65536u+j,locus(ij.x,s.x)*71u+locus(ij.y,s.x),repeat);
      r=tweakRod(r,job.seed^(site*0x895ab2bdu));
    }
    rods[k]=orient(k,s,r);
  }
}`);
  // The growth and wound passes both run before this hook. Reroute
  // only changed bodies. Keep the live actuator state and inherited DNA.
  const remount=await scene.kernel('Reconnect joints after growth or damage',common+/* wgsl */`
@group(0) @binding(0) var<storage> records:array<vec4u>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let slot=id.x;
  if(slot>=${scene.bodyCapacity}u){return;}
  let s=records[8u*slot];
  if(s.y==0u){return;}
  let now=living(s);
  if(s.y<=64u && all(now==last[slot])){return;}
  last[slot]=now;
  for(var i=s.x;i<s.x+s.y;i++){
    if(pattern[i].z==JOINT){
      let frame=mount(i,s);
      if(any(frame.xyz!=pivots[i].frame.xyz)){pivots[i].state=vec4f();}
      pivots[i].frame=frame;
    }
  }
  for(var k=s.z;k<s.z+s.w;k++){
    if(rods[k].rate.x>0.){rods[k].tune=orient(k,s,rods[k]).tune;}
  }
}`,[records,...buffers]);
  scene.spawnHooks.push(remount);
  if(!scene.rebuilding){
    const encoder=scene.device.createCommandEncoder();
    const pass=encoder.beginComputePass();
    seed(pass,Math.ceil(scene.bodies.length/64));pass.end();
    scene.device.queue.submit([encoder.finish()]);
  }
}
