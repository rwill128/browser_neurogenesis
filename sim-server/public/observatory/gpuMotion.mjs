import { bodyKernel } from './gpuBodyDispatch.mjs';
import { NodeType as N, MovementType } from '../full-sim/js/classes/constants.js';
import { motionPhenotype, motorOffset } from '../full-sim/js/classes/geneticMotion.mjs';
import { rigidShare, waterSettings } from '../full-sim/js/classes/waterContact.mjs';
import { strokeShare, JET_MIN_EFFORT, SWIMMER_MIN_STRENGTH } from '../full-sim/js/classes/propulsion.mjs';
import { bodyHeading } from '../full-sim/js/classes/organSenses.mjs';
import { wakeScale } from './gpuWater.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { DIGESTER } from './gpuDigestion.mjs';
import { SWIVEL } from './gpuSwivel.mjs';

// Decode inherited quantities once. Each lane then samples the live water,
// target, local reserves and body frame without a motor command packet.
export async function createGpuMotion(scene) {
  const {bodies,world,storage,fieldSize:n} = scene;
  const cfg = world.fluid.config;
  const w = waterSettings(cfg,world.fluid,1/60);
  const jets = cfg.MAX_SWIMMER_OUTPUT_MAGNITUDE / cfg.MAX_JET_OUTPUT_MAGNITUDE *
    Math.sqrt(cfg.JET_NODE_ENERGY_COST/cfg.SWIMMER_NODE_ENERGY_COST);
  const water = Math.sqrt(w.sx*w.sy), swimWater = water*w.swimmerFeedback;
  const meta = [], tissue = [];
  const bodyCount = scene.bodyCapacity ?? bodies.length;
  const tissueStart = 4 * bodyCount;
  for (const [slot,b] of bodies.entries()) {
    // The opening reference pose includes expressed tissue only.
    const founder = scene.dynamic ? world.population[slot] : b;
    const g = motionPhenotype(founder.motionGene), center = founder.getAveragePosition();
    const angle = bodyHeading(founder,center);
    meta.push(tissue.length/12,b.massPoints.length,b.waterCoupling ?? 1,strokeShare(b.motorImpulseMagnitudeCap),
      g.period,g.phase,g.drive,g.pulse,
      angle+g.bearing,g.sweep,g.motionGain ?? 0,g.jetOffset ?? Math.PI,
      g.depthDrive ?? 0,b.fluidEntrainment,b.fluidCurrentStrength,0);
    for(const p of b.massPoints) {
      const gate = p.movementType===MovementType.FLOATING ? 1 : p.movementType===MovementType.NEUTRAL ? w.neutral : 0;
      const rigid = rigidShare(p);
      tissue.push(p.isFixed ? 0 : p.mass,gate*(1+rigid*w.boost),rigid,p.nodeType,
        p.pos.x-center.x,p.pos.y-center.y,motorOffset(p,founder.motionGene),p.maxEffectiveJetVelocity ?? 2,
        b._computeEffectiveActuationInterval(p,"node"),0,0,0);
    }
  }
  const data = new Float32Array(4*tissueStart + 12*(scene.capacity ?? tissue.length/12));
  data.set(meta);
  data.set(tissue, 4*tissueStart);
  const genes = storage('Body frame and motor genes',data);
  if (scene.dynamic) {
    // Cooldowns, the current motor request and the phase clock belong to
    // the individual. Its offspring inherit the oscillator, not the stroke.
    await scene.onSpawn('Motor inheritance',[genes,scene.clock,scene.positions,scene.edges], /* wgsl */`
@group(0) @binding(1) var<storage,read_write> motors:array<vec4f>;
@group(0) @binding(2) var<storage,read> time:array<u32>;
@group(0) @binding(3) var<storage,read> pose:array<vec4f>;
@group(0) @binding(4) var<storage,read> edges:array<vec4f>;
fn spawn(job:Birth) {
  let a=4u*job.parent; let b=4u*job.child;
  let root=motors[a]; let rhythm=motors[a+1]; let aim=motors[a+2]; let carry=motors[a+3];
  let pace=clamp(vary(log2(256./rhythm.x)*.25,1200u,job.seed),0.,1.);
  let tau=6.283185307;
  motors[b]=vec4f(f32(job.dst),f32(job.n),root.zw);
  motors[b+1]=vec4f(round(256.*exp2(-4.*pace)),
    select(rhythm.y,tau*fract(vary(rhythm.y/tau,1201u,job.seed)),mutated(1201u,job.seed)),
    clamp(vary(rhythm.z,1202u,job.seed),-1.,1.),
    clamp(vary(rhythm.w,1203u,job.seed),0.,1.));
  motors[b+2]=vec4f(vary(aim.x,1204u,job.seed),clamp(vary(aim.y,1205u,job.seed),0.,3.14159265),
    clamp(vary(aim.z,1206u,job.seed),-2.,2.),vary(aim.w,1207u,job.seed));
  motors[b+3]=vec4f(clamp(vary(carry.x,1208u,job.seed),-1.,1.),carry.yz,f32(time[0]));
  // Grafts add, move or remove soft springs. The remaining rigid count
  // stays fixed, but its share can change even at the same mesh size.
  let hasEdges=job.graft.z>0u;
  var degrees:array<vec2u,64>;
  if(hasEdges){
    for(var k=job.edgeSrc; k<job.edgeSrc+job.graft.z; k++){
      let ij=vec2u(edges[k].xy)-job.src;
      if(ij.x!=ij.y){degrees[ij.x].x++;degrees[ij.y].x++;}
    }
    for(var k=job.edgeDst; k<job.edgeDst+job.links; k++){
      let ij=vec2u(edges[k].xy)-job.dst;
      if(ij.x!=ij.y){degrees[ij.x].y++;degrees[ij.y].y++;}
    }
  }
  for(var j=0u;j<job.n;j++) {
    let donor=sourcePoint(job,j);
    let src=${tissueStart}u+3u*donor;
    let dst=${tissueStart}u+3u*(job.dst+j);
    var tissue=motors[src];
    // Keep the donor's mass and water drag, never a motor command.
    tissue.w=select(motors[${tissueStart}u+3u*sourceTissue(job,j)].w,${BLUE_ARMOR}.,isBlueBirth(job,j));
    if(isVioletBirth(job,j)){tissue.w=${VIOLET_POISON}.;}
    if(isNewGut(job,j)){tissue.w=${DIGESTER}.;}
    if(isNewSwivel(job,j)){tissue.w=${SWIVEL}.;}
    if(hasEdges && tissue.z>0. && (isNewPoint(job,j)||degrees[donor-job.src].x!=degrees[j].y)){
      let rods=select(round(tissue.z*f32(degrees[donor-job.src].x)),0.,isNewPoint(job,j));
      let rigid=min(1.,rods/f32(max(1u,degrees[j].y)));
      tissue.y*= (1.+rigid*${w.boost})/(1.+tissue.z*${w.boost});
      tissue.z=rigid;
    }
    motors[dst]=tissue;
    var site=motors[src+1];
    if(isNewPoint(job,j)){
      // The donor contributes the oscillator, but heading must compare
      // against this tip's own position in the unrotated hatch plan.
      let span=vec2f(${scene.width},${scene.height});
      let d=pose[job.dst+j].xy-job.place.xy;
      let r=d-span*round(d/span);
      let axis=job.place.zw;
      site=vec4f(dot(r,axis),dot(r,vec2f(-axis.y,axis.x)),site.zw);
    }
    motors[dst+1]=site;
    motors[dst+2]=vec4f(motors[src+2].x,0.,0.,0.);
  }
}`);
    await scene.onRetire('Retire motors',[genes], /* wgsl */`
@group(0) @binding(1) var<storage,read_write> motors:array<vec4f>;
fn retire(job:Birth) { motors[4u*job.parent]=vec4f(0.); }`);
  }
  const encode = await bodyKernel(scene,bodyCount,'Propulsion and water reaction', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> pose:array<vec4f>;
@group(0) @binding(1) var<storage,read_write> gene:array<vec4f>;
@group(0) @binding(2) var<storage> field:array<vec4f>;
@group(0) @binding(3) var<storage> cue:array<vec4f>;
@group(0) @binding(4) var<storage> life:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> load:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> wakes:array<atomic<i32>>;
@group(0) @binding(7) var<storage> bed:array<vec2f>;
const span = vec2f(${scene.width},${scene.height});
const scale = vec2f(${w.sx},${w.sy});
var<workgroup> sample:array<vec4f,64>;
var<workgroup> point:array<vec4f,64>;
var<workgroup> arm:array<vec2f,64>;
var<workgroup> thrust:array<vec2f,64>;
var<workgroup> center:vec2f;
var<workgroup> speed:vec2f;
var<workgroup> turn:f32;
var<workgroup> heading:f32;
var<workgroup> invM:f32;
var<workgroup> invI:f32;
var<workgroup> expense:f32;
var<workgroup> impulse:vec2f;
var<workgroup> spin:f32;
fn limit(v:vec2f,m:f32) -> vec2f {return v*min(1.,m*inverseSqrt(max(1e-16,dot(v,v))));}
fn rot(v:vec2f) -> vec2f {return vec2f(-v.y,v.x);}
fn frame(size:u32) {
  var mass=0.; var matches=vec2f(0); var inertia=0.; var torque=0.;

  center=vec2f(0); speed=vec2f(0);
  for(var j=0u;j<size;j++){
    let m=point[j].x;
    center+=sample[j].xy*m; speed+=sample[j].zw*m; mass+=m;
  }
  invM=1./max(1e-9,mass);
  center*=invM; speed*=invM;
  for(var j=0u;j<size;j++){
    let r=sample[j].xy-center; let m=point[j].x;
    inertia+=m*dot(r,r); torque+=m*dot(rot(r),sample[j].zw-speed);
    matches+=vec2f(dot(r,arm[j]),dot(r,rot(arm[j])));

  }
  heading=0.;
  if(dot(matches,matches)>1e-10){heading=atan2(matches.y,matches.x);}
  invI=select(0.,1./max(1e-10,inertia),inertia>1e-10); turn=torque*invI;
}
fn price(size:u32,share:f32){
  var motormass=0.; var levers=0.;
  for(var j=0u;j<size;j++){
    let dir=thrust[j];
    if(dot(dir,dir)>1e-12) {
      let m=point[j].x;
      let lever=dot(rot(sample[j].xy-center),normalize(dir));
      motormass+=m; levers+=m*lever*lever;
    }
  }
  let local=(1.-share)*(1.-share);
  expense=local+(1.-local)*min(1.,motormass*invM+levers*invI);
}
fn updateBody(slot:u32,lane:u32) {
  let h=slot*4u; let body=gene[h];
  let size=u32(body.y); let start=u32(body.x); let i=start+lane;
  let valid=lane<size && life[i].z>0.; let tag=${tissueStart}u+3u*i;
  var p=vec4f(0);
  if(valid) {
    p=pose[i];
    point[lane]=gene[tag];
    arm[lane]=gene[tag+1].xy;
    sample[lane]=p;
  } else if (lane<size) {
    // Empty slots and buds have no weight, stroke or heading vote. A
    // newly expressed motor must compute its own first decision.
    load[i]=vec4f(0.);
    gene[tag+2]=vec4f(gene[tag+2].x,0.,0.,0.);
  }
  workgroupBarrier();
  // An eaten first cell has no pose in the moving body.
  var first=0u;
  while(first<size && point[first].x==0.){first++;}
  let dr=sample[lane].xy-sample[min(first,63u)].xy;
  workgroupBarrier();
  sample[lane]=vec4f(dr-span*round(dr/span),p.zw);
  workgroupBarrier();
  if(lane==0u){frame(size);}
  workgroupBarrier();
  let m=point[lane].x;
  let r=sample[lane].xy-center;
  var push=vec2f(0); var force=vec2f(0); var bill=0.;
  let tick=bitcast<u32>(bed[0].x);
  var k=0u; var wake=vec2f(0); var outlet=1.; var cap=0.;
  if(valid && m>0.) {
    let tissue=point[lane]; let kind=tissue.w;
    let cell=vec2u(floor((p.xy-span*floor(p.xy/span))/scale))%${n}u;
    k=cell.x+cell.y*${n}u;
    let land=bed[k+1].y; let wet=1.-land;
    let water=field[k].xy*scale; let coupling=body.z;
    let carry=gene[h+3];
    var v=p.zw;
    if(tissue.y>0.) {
      let e=carry.y*wet;
      let flow=limit(water*(carry.z*e*tissue.y/60.),${w.carryCap});
      v=v*(1.-e)+(speed+rot(r)*turn)*e*(1.-coupling)+flow*coupling;
    }
    let rel=limit(v*60.-water,${w.speed});
    force=-rel*mix(${w.softDrag},${w.rigidDrag},tissue.z)*coupling*wet;
    wake=rel*mix(${w.softFeed},${w.rigidFeed},tissue.z)*coupling*wet/scale;
    if(kind==${N.SWIMMER} || kind==${N.JET} || kind==${N.FOOT}) {
      let g=gene[h+1]; let aim=gene[h+2]; let site=gene[tag+1];
      let age=tick-u32(carry.w);
      let phase=g.y+6.283185307*f32(age%u32(g.x))/g.x+site.z;
      let angle=heading+aim.x+aim.y*cos(phase);
      let axis=vec2f(cos(angle),sin(angle))+speed*aim.z*inverseSqrt(.0025+dot(speed,speed));
      let rhythm=max(0.,tanh(g.z+g.w*sin(phase)+carry.x*bed[k+1].x));
      let signal=cue[i];
      let keep=clamp(signal.z,0.,1.);
      let raw=axis*inverseSqrt(max(1e-12,dot(axis,axis)))*rhythm*keep+signal.xy;
      let capacity=smoothstep(.02,.30,life[i].x/max(1e-6,life[i].y));
      // Genetic cooldowns hold the requested vector. The local reserve
      // can still weaken an existing stroke between decisions.
      let memory=gene[tag+2];
      let due=memory.w==0. || (age-1u)%max(1u,u32(memory.x))==0u;
      let request=select(memory.yz,limit(raw,1.),due);
      if(due){ gene[tag+2]=vec4f(memory.x,request,1.); }
      let cmd=request*capacity;
      let effort=length(cmd);
      if(kind==${N.FOOT}) {
        let purchase=land*clamp(1.-dot(v,cmd)/max(effort,1e-9),0.,1.);
        force+=cmd*(1320.*m*purchase);
        bill=4.*purchase*effort*effort/60.;
      } else {
        let jet=kind==${N.JET};
        outlet=select(${swimWater},${water/jets},jet);

        let dir=select(cmd,cmd*cos(aim.w)+rot(cmd)*sin(aim.w),jet);
        let strength=select(${cfg.MAX_SWIMMER_OUTPUT_MAGNITUDE},${cfg.MAX_JET_OUTPUT_MAGNITUDE*jets},jet);
        if((jet && effort>${JET_MIN_EFFORT} && length(field[k].xy)<site.w) ||
           (!jet && effort*strength*wet>${SWIMMER_MIN_STRENGTH})){
          push=dir*strength*wet;
          cap=f32(select(${cfg.SWIMMER_TO_FLUID_IMPULSE_COMPONENT_CAP},${cfg.JET_TO_FLUID_IMPULSE_COMPONENT_CAP},jet));
        }
        let rate=select(f32(${cfg.SWIMMER_NODE_ENERGY_COST}),f32(${cfg.JET_NODE_ENERGY_COST}),jet);
        let pay=${cfg.ACTUATION_UPKEEP_COST_FRACTION}+select(0.,${cfg.ACTUATION_ACTIVATION_COST_MULTIPLIER},due);
        bill=rate*effort*effort*pay/60.;
      }
    }
    pose[i]=vec4f(p.xy,v/(1.+land*.1));
  }
  thrust[lane]=push;
  workgroupBarrier();
  if(lane==0u){price(size,body.w);}
  workgroupBarrier();
  if(valid) {
    if(cap>0.) {
      let gain=sqrt((1./m+${swimWater})/(expense/m+outlet));
      let outflow=clamp(-push*gain*outlet/scale,vec2f(-cap),vec2f(cap));
      push=vec2f(0);
      if(abs(outflow.x)+abs(outflow.y)>=${w.epsilon}) {
        wake+=outflow;
        push=-outflow*scale/outlet;
      }
    }
    if(abs(wake.x)+abs(wake.y)>=${w.epsilon}) {
      let q=vec2i(round(clamp(wake,vec2f(-${w.cap}),vec2f(${w.cap}))*${wakeScale}));
      atomicAdd(&wakes[k*2],q.x); atomicAdd(&wakes[k*2+1],q.y);
    }
  }
  thrust[lane]=push;
  workgroupBarrier();
  if(lane==0u) {
    impulse=vec2f(0); spin=0.;
    for(var j=0u;j<size;j++) {
      impulse+=thrust[j]; spin+=dot(rot(sample[j].xy-center),thrust[j]);
    }
  }
  workgroupBarrier();
  if(valid) {
    let sharedPush=m*(impulse*invM+rot(r)*spin*invI);
    load[i]=vec4f(force+60.*mix(push,sharedPush,body.w),bill,f32(tick));
  }
}`,[scene.positions,genes,scene.flow,scene.cues,scene.live,scene.forces,scene.wakes,scene.clock]);
  return { encode };
}
