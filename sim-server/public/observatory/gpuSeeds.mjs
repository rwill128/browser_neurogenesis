import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { SEED_RADIUS } from './seedTravel.mjs';

// One slot travels with each funded embryo. Its normal mesh holds its
// complete inherited program while the folded cells have no live surface.
// State 0 is a body (or free slot), 1 a seed, 2 a meal pending retirement.
export const seedWGSL = /* wgsl */`
struct Seed {
  genes:vec4f, // dispersal probability, buoyancy, dormancy, coat
  motion:vec4f, // center and velocity in the same units as loose food
  origin:vec2f, released:u32, state:u32,
  reserve:f32, diet:f32, timer:u32, inertia:f32,
}
`;
export const seedRadius = scene => SEED_RADIUS*(scene.world.bodyScale ?? 1);

export function setupSeeds(scene) {
  const {bodyCapacity,world,bodies,storage}=scene;
  const table = new Float32Array(scene.rebuilding ? 0 : bodyCapacity*16);
  if(!scene.rebuilding) for(const [slot,body] of bodies.entries()){
    const draw=mulberry32((world.seed^Math.imul(body.id+1,0x37b7e9))>>>0);
    const g=body.dispersalGenes ?? {};
    // Start with a range of strategies, including direct reproduction.
    // This switch is independent of the seed's future travel time.
    const chance=.8*Math.max(0,1.1*draw()-.1)**2;
    table.set([chance,g.buoyancy??draw(),g.dormancy??draw(),g.coat??draw()],16*slot);
    table[16*slot+13]=g.digestion??draw();
    table[16*slot+15]=g.inertia??draw();
  }
  scene.seeds=storage('Seed dispersal',table,64*bodyCapacity);
  scene.seedStats=storage('Seed totals',64);
}

// Each dormant slot is mutually exclusive with growth and ordinary birth.
// Proposals therefore still fit in one job per slot. The allocator treats a
// sprout like a growth request, subject to the same simultaneous reservations.
export const seedJobsWGSL = /* wgsl */`
const RELEASE=0xfffffffeu;
const SPROUT=0xfffffffdu;
`;

export async function createSeeds(scene,biology,requests,growth) {
  const {kernel,seeds,seedStats,bodyCapacity:B,records,live,clock,flow,plan,headers,stats,pattern}=scene;
  const groups=Math.ceil(B/64);
  const cfg=scene.world.fluid.config;
  const common=biology+seedWGSL+`
const span=vec2f(${scene.width},${scene.height});
const F=${scene.fieldSize}u;
const cell=span/f32(F);
const radius=f32(${seedRadius(scene)});
// Low 16 bits hold a delay of up to 15,360 ticks. The next two
// record the most recent opening check for inspection while paused.
const onlyLight=0x80000000u;
fn tile(p:vec2i)->u32 {
  let ij=vec2u((p+vec2i(i32(F)))%vec2i(i32(F)));
  return ij.y*F+ij.x;
}
struct Terrain { tick:u32, pad:u32, bed:array<vec2f> }
`;
  const inspect=await kernel('Test seed habitat and retire consumed embryos',common+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> bank:array<Seed>;
@group(0) @binding(1) var<storage,read_write> animals:array<Animal>;
@group(0) @binding(2) var<storage> terrain:Terrain;
@group(0) @binding(3) var<storage> field:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> totals:array<atomic<u32>>;
@group(0) @binding(5) var<storage,read_write> lost:Batch;
@group(0) @binding(6) var<storage,read_write> requests:Batch;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if(i>=arrayLength(&bank)){return;}
  let state=bank[i].state;
  if(state==0u){return;}
  let b=animals[i];
  var job:Birth;
  job.parent=i;job.src=b.span.x;job.n=b.span.y;job.edgeSrc=b.span.z;job.links=b.span.w;
  if(state==2u){
    job.child=RELEASE;
    lost.data[atomicAdd(&lost.count,1u)]=job;
    animals[i]=Animal();
    bank[i]=Seed();
    atomicAdd(&totals[2],1u);
    return;
  }
  let s=bank[i];
  let age=terrain.tick-s.released;
  if(age<(s.timer & 65535u)){return;}
  let k=tile(vec2i(floor(s.motion.xy/cell)));
  let nutrient=field[k].w*${cfg.globalNutrientMultiplier};
  let light=field[k].z*${cfg.globalLightMultiplier}*(1.-smoothstep(.47,.82,terrain.bed[k].x));
  // A light specialist waits for usable sun. A mouth or fang can open
  // in darkness. The parent already paid the material bill at release.
  let timer=s.timer & (onlyLight|65535u);
  if((s.timer & onlyLight)!=0u && light<.08+.16*s.genes.z){
    bank[i].timer=timer | (1u<<16u);return;
  }
  if(nutrient<${cfg.REPRO_RESOURCE_MIN_NUTRIENT}*(.45+.55*s.genes.z)){
    bank[i].timer=timer | (2u<<16u);return;
  }
  bank[i].timer=timer | (3u<<16u);
  let angle=6.2831853*draw(scramble(b.line.x)^terrain.tick);
  job.child=SPROUT;job.id=terrain.tick;job.dst=b.phase.x;
  job.place=vec4f(s.motion.xy,cos(angle),sin(angle));
  job.bill=vec4f(s.reserve,0.,0.,b.shape.w);
  requests.data[atomicAdd(&requests.count,1u)]=job;
}`,[seeds,records,clock,flow,seedStats,scene.lost,requests]);

  // Run only after the ordinary mutation, inheritance and tissue shaders.
  // The hatch program is independent of future injury or death of the parent.
  const finish=await kernel('Fold paid embryos and register successful openings',common+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> bank:array<Seed>;
@group(0) @binding(1) var<storage,read_write> animals:array<Animal>;
@group(0) @binding(2) var<storage,read_write> cells:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> ranges:array<vec4u>;
@group(0) @binding(4) var<storage,read_write> totals:array<atomic<u32>>;
@group(0) @binding(5) var<storage,read_write> jobs:Batch;
@group(0) @binding(6) var<storage,read_write> extended:Batch;
@group(0) @binding(7) var<storage> pattern:array<vec4f>;
fn allele(x:f32,key:u32,cycle:bool)->f32 {
  if(draw(key)>.25){return x;}
  let y=x+.24*(draw(key+1u)-draw(key+2u));
  return select(clamp(y,0.,1.),fract(y),cycle);
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if(i<atomicLoad(&extended.count)){
    let job=extended.data[i];
    if(job.graft.w==SPROUT){
      let s=bank[job.parent];
      if(length(delta(job.place.xy-s.origin,span))>=100.){atomicAdd(&totals[3],1u);}
      atomicAdd(&totals[1],1u);
      bank[job.parent].state=0u;
      bank[job.parent].reserve=0.;
      ranges[job.parent].y=job.n;
    }
  }
  if(i>=atomicLoad(&jobs.count)){return;}
  let j=jobs.data[i];
  let p=bank[j.parent];
  var s:Seed;
  s.genes=p.genes;s.diet=p.diet;s.inertia=p.inertia;
  if(j.seed!=0u){
    let m=j.seed^0x53505254u;
    s.genes=vec4f(allele(p.genes.x,m,false),allele(p.genes.y,m+3u,false),
      allele(p.genes.z,m+6u,false),allele(p.genes.w,m+9u,true));
    s.diet=allele(p.diet,m+12u,true);
    s.inertia=allele(p.inertia,m+15u,false);
  }
  if(j.bill.w<0.){
    let child=animals[j.child];
    let g=s.genes;
    let drift=30.*exp2(9.*g.y);
    let ready=108.+288.*g.z;
    s.timer=u32(ceil(max(drift,ready)));
    s.origin=j.place.xy;s.motion=vec4f(s.origin,j.place.zw*.14);
    s.reserve=child.extra.w;s.released=child.time.x;s.state=1u;
    var green=false;var eater=false;
    for(var k=j.dst;k<j.dst+child.phase.x;k++){
      let role=pattern[k].z;
      green=green || role==2.;
      eater=eater || role==0. || role==1.;
      cells[k].x=0.;cells[k].z=0.;
    }
    if(green && !eater){s.timer|=onlyLight;}
    animals[j.child].phase.y=0u;
    animals[j.child].time.y=0xffffffffu;
    ranges[j.child].y=0u;
    atomicAdd(&totals[0],1u);
  }
  bank[j.child]=s;
}`,[seeds,records,live,headers,seedStats,scene.jobs,growth,pattern]);

  const drift=await kernel('Advect dormant seeds in the projected current',common+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> bank:array<Seed>;
@group(0) @binding(1) var<storage> terrain:Terrain;
@group(0) @binding(2) var<storage> field:array<vec4f>;
struct Program { cells:array<Cell,${scene.capacity}>, reef:array<f32> }
@group(0) @binding(3) var<storage> program:Program;
@group(0) @binding(4) var<storage> totals:array<u32>;
@group(0) @binding(5) var<storage,read_write> stats:array<u32>;
fn clearance(p:vec2f)->f32{return program.reef[tile(vec2i(floor(wrap(p,span)/cell)))];}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if(i==0u){
    let dormant=totals[0]-totals[1]-totals[2];
    stats[2]=max(stats[2],stats[1]-dormant);
  }
  if(i>=arrayLength(&bank) || bank[i].state!=1u || bank[i].released==terrain.tick){return;}
  let s=bank[i];
  let p=s.motion.xy;
  let q=p/cell-.5;let w=fract(q);let a=vec2i(floor(q));
  let u=mix(mix(field[tile(a)].xy,field[tile(a+vec2i(1,0))].xy,w.x),
            mix(field[tile(a+vec2i(0,1))].xy,field[tile(a+vec2i(1,1))].xy,w.x),w.y);
  let water=u*cell*(${scene.world.fluid.referenceSize}/100.);
  let bankDrag=clamp(2.*terrain.bed[tile(vec2i(floor(p/cell)))].y,0.,1.);
  let response=.08*exp2(5.*s.inertia);
  let wet=(1.-bankDrag)/response;
  let rate=wet+10.*bankDrag;
  var v=mix(s.motion.zw,water*(wet/rate),1.-exp(-rate/60.));
  // Test short intervals so an impulse cannot jump across a reef. Slide
  // on an unobstructed axis, otherwise rebound from the blocked face.
  let steps=max(1u,u32(ceil(length(v)*(100./60.)/radius)));
  var pos=p;
  for(var step=0u;step<steps;step++){
    let d=v*(100./60.)/f32(steps);
    if(clearance(pos+d)>=radius){pos+=d;}
    else{
      if(clearance(pos+vec2f(d.x,0.))>=radius){pos.x+=d.x;}else{v.x*=-.12;}
      if(clearance(pos+vec2f(0.,d.y))>=radius){pos.y+=d.y;}else{v.y*=-.12;}
    }
    pos=wrap(pos,span);
  }
  bank[i].motion=vec4f(pos,v);
}`,[seeds,clock,flow,plan,seedStats,stats]);

  // Saves made before seed storage existed contain no propagules. Give
  // their living residents inheritable traits without changing their mesh.
  const backfill=await kernel('Initialize dispersal genes in older worlds',common+/* wgsl */`
@group(0) @binding(0) var<storage,read_write> bank:array<Seed>;
@group(0) @binding(1) var<storage> animals:array<Animal>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if(i>=arrayLength(&bank) || animals[i].span.y==0u){return;}
  let key=scramble(animals[i].line.w^${scene.world.seed>>>0}u);
  let g=max(0.,1.1*draw(key)-.1);
  bank[i].genes=vec4f(.8*g*g,draw(key+1u),draw(key+2u),draw(key+3u));
  bank[i].diet=draw(key+4u);bank[i].inertia=draw(key+5u);
}`,[seeds,records]);
  return {
    inspect:pass=>inspect(pass,groups),
    finish:pass=>finish(pass,groups),
    drift:pass=>drift(pass,groups),
    backfill(){
      const encoder=scene.device.createCommandEncoder(),pass=encoder.beginComputePass();
      backfill(pass,groups);pass.end();scene.device.queue.submit([encoder.finish()]);
    },
  };
}
