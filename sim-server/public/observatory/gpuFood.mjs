import { NodeType } from '../full-sim/js/classes/constants.js';
import { FOOD_RANGE } from '../full-sim/js/classes/foodCourse.mjs';
import { motionPhenotype } from '../full-sim/js/classes/geneticMotion.mjs';
import { feedingRadius } from '../full-sim/js/classes/mouthFringe.mjs';
import { feedingActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { MAX_PARTICLE_RADIUS } from '../full-sim/js/classes/Particle.js';
import { grainMass, looseStock } from '../full-sim/js/classes/plankton.mjs';
import { CAPACITY, FOOD_YIELD } from '../full-sim/js/classes/provisions.mjs';
import { planktonFlux, PROPOSALS } from './foodLight.mjs';
import { foodVents, ventTiles } from './foodVents.mjs';
import { climateShader } from './gpuClimate.mjs';
import { seedSight } from './gpuSeedFeeding.mjs';

const WORD = 4294967296;
const LANES = 64;

// Each body owns one contiguous range of live cells. Only functional mouths
// participate in the grid query. Their chosen direction drives the other
// cells via cues.xy, with the signed genetic turn and lead already applied.
// The pursuit pass uses z (rhythm remaining) and w (opening meal value).
function mouthTable({bodies, points, world, bodyCapacity, capacity}) {
  // Keep the 14-word mouth records contiguous. Append a separate row of
  // four floats per body for prey stock, digestion, participating guts and intake.
  const body = new Float32Array(18 * (bodyCapacity ?? bodies.length));
  const indices = new Uint32Array(body.buffer);
  const mouth = new Float32Array(4 * (capacity ?? points.length));
  let first = 0;
  for (const [i, b] of bodies.entries()) {
    const base = 14 * i, end = first + b.massPoints.length;
    const g = b.motionGene && motionPhenotype(b.motionGene);
    const s = b.surfaceGenes ?? {};
    // Keep a compact eater list inside the owning slot. Newly allocated
    // slots may begin at any cell, independent of the body index.
    let cursor = first;
    indices.set([first, end, first], base);
    for (let j = first; j < end; j++) {
      const p = points[j];
      if (p.nodeType !== NodeType.EATER || p.detached) continue;
      const activity = feedingActivity({...p, localPower: 1}) * Math.max(0, 1 - (p.venomLoad ?? 0));
      mouth.set([j,p.radius,feedingRadius(p.radius,s.fringe,world.rules),activity],4*cursor++);
    }
    indices[base+3] = cursor;
    if (g?.foodSense !== undefined) {
      body.set([g.foodApproach,g.foodCross,g.foodLead],base+4);
      body[base+12] = +g.foodSense;
    }
    body.set([b.tunedDepth ?? s.optimum ?? 0, .32 + .75 * (s.breadth ?? 0) ** 2,
      s.affinity ?? 0, b.provisions ? .25 * (s.packing ?? 0) : 0, b.provisions?.held ?? 0], base+7);
    body[base+13] = s.fringe ?? 0;
    first = end;
  }
  return [body,mouth];
}

// Grid holds bin heads, next indices, winning claims, a free stack, and
// three words for the stack pointer, simulation tick and emission carry.
// Empty slots stay off the lists. Only the drift pass returns freed slots.
function packStock(world, count, bins) {
  const grains = new Float32Array(10 * count);
  const words = new Uint32Array(grains.buffer);
  const grid = new Uint32Array(bins + count * 3 + 3);
  let free = 0, maxRadius = MAX_PARTICLE_RADIUS;
  for (let j = count - 1; j >= 0; j--) {
    const q = world.state.particles[j];
    if (!q || !(looseStock(q) > 0)) {
      grid[bins + count * 2 + free++] = j;
      continue;
    }
    maxRadius = Math.max(maxRadius, q.radius);
    grains.set([q.vel.x, q.vel.y, q.life, q.foodFraction ?? 1], j * 10);
    const age = q.walkAge ?? 0, key = q.walkKey ?? j;
    words.set([age, age / WORD, key, key / WORD, Number(q.planktonEnergy !== undefined), 1], j * 10 + 4);
  }
  grid.set([free, world.tick], grid.length-3);
  new Float32Array(grid.buffer)[grid.length-1] = world.checkpoint?.emissionDebt ?? 0;
  return { grains, grid, maxRadius };
}

function terrainTable({world, fieldSize:n, width, height}, emit) {
  const f = world.fluid, depth = f.depthField ?? world.state.depthField;
  const terrain = new Float32Array(n * n * 4);
  // Sample the original continuous source at cell centres once. New
  // particles draw their energy from the live flow plane at emission.
  const flux = emit && !world.spacing && planktonFlux(world.seed, f, depth, world.targetNutrients ?? world.state.nutrientField);
  for (let i = 0; i < n*n; i++) {
    terrain[4*i] = depth[i];
    terrain[4*i+1] = f.land?.[i] ?? 0;
    if (flux) terrain[4*i+2] = flux((i%n + .5)*width/n, (Math.floor(i/n) + .5)*height/n);
    if (emit) terrain[4*i+3] = f.climate?.delayAtIndex(i) ?? 0;
  }
  if (emit && world.spacing) {
    const {to,flux} = world.spacing;
    for (let i=0; i<to.length; i++) terrain[4*to[i]+2] = flux[i];
  }
  return terrain;
}

export const mouthActivity = /* wgsl */`
fn activity(b:Body, m:vec4f) -> f32 {
  let state = live[u32(m.x)];
  if (state.z <= 0. || state.y <= 0.) { return 0.; }
  let ratio = state.x/state.y;
  return m.w * select(smoothstep(.02,.30,ratio),smoothstep(.02,.07,ratio),b.end-b.first==1u);
}
`;

export const digestionRecord = /* wgsl */`
struct Body {
  first:u32, end:u32, fromMouth:u32, toMouth:u32,
  axis:vec2f, lead:f32, tuned:f32, breadth:f32, affinity:f32, packing:f32, held:f32, sense:f32, fringe:f32,
}
`;

async function inheritMouths(scene,bodies,mouths) {
  const table = /* wgsl */`
${digestionRecord}
// Scalar alignment keeps this tail contiguous even for an odd body count.
struct Table { bodies:array<Body,${scene.bodyCapacity}>, prey:array<array<f32,4>> }
@group(0) @binding(1) var<storage,read_write> digestion:Table;`;
  await scene.onSpawn('Feeding inheritance',[bodies,mouths,scene.traits], /* wgsl */`
${table}
@group(0) @binding(2) var<storage,read_write> mouths:array<vec4f>;
@group(0) @binding(3) var<storage> geometry:array<vec4f>;
fn spawn(job:Birth) {
  let source = digestion.bodies[job.parent];
  var b = source;
  b.first = job.dst; b.end = job.dst+job.n;
  b.fromMouth = job.dst; b.toMouth = job.dst;
  b.held = 0.;
  // Same locus as membrane transport in gpuLife.
  b.tuned = clamp(vary(b.tuned,1000u,job.seed),0.,1.);
  if (mutated(1300u,job.seed)) { b.sense=1.-b.sense; }
  b.axis.x = clamp(vary(b.axis.x,1301u,job.seed),-1.,1.);
  b.axis.y = clamp(vary(b.axis.y,1302u,job.seed),-1.,1.);
  if (mutated(1303u,job.seed)) { b.lead = 30.*clamp(vary(b.lead/30.,1303u,job.seed),-1.,1.); }
  b.packing = .25*clamp(vary(4.*b.packing,1304u,job.seed),0.,1.);
  b.fringe = clamp(vary(b.fringe,4401u,job.seed),0.,1.);
  // A single mouth can seed several new tips. Rebuild in child order so
  // deleted tips disappear and dormant visits shift with the hatch plan.
  if (source.toMouth>source.fromMouth) {
    var lookup:array<u32,64>;
    for (var k=source.fromMouth; k<source.toMouth; k++) {
      lookup[u32(mouths[k].x)-job.src]=k+1u;
    }
    for (var j=0u; j<job.n; j++) {
      if (isBlueBirth(job,j) || isVioletBirth(job,j) || isNewSwivel(job,j)) { continue; }
      let slot=lookup[sourceTissue(job,j)-job.src];
      if (slot==0u) { continue; }
      // Inherit the fringe without the parent's venom or fouling load.
      let donor=mouths[slot-1u];
      let radius=geometry[sourcePoint(job,j)].x;
      let reach=radius*(1.+f32(${feedingRadius(1,1,scene.world.rules)-1})*b.fringe);
      mouths[b.toMouth]=vec4f(f32(job.dst+j),radius,select(donor.z,reach,b.fringe!=source.fringe || donor.y!=radius),1.);
      b.toMouth++;
    }
  }
  digestion.bodies[job.child]=b;
  digestion.prey[job.child]=array<f32,4>();
}`);
  await scene.onRetire('Retire feeding',[bodies], /* wgsl */`
${table}
fn retire(job:Birth) {
  digestion.bodies[job.parent]=Body();
  digestion.prey[job.parent]=array<f32,4>();
}`);
}

export async function createGpuFood(scene) {
  const {device, world, width, height, bodies, positions, live, food, cues, flow} = scene;
  const bodyCount = scene.bodyCapacity ?? bodies.length;
  const cols = Math.max(1, Math.floor(width / 40)), rows = Math.max(1, Math.floor(height / 40));
  const bins = cols*rows, count = Math.floor(food.size / 16);
  if (count < world.state.particles.length) throw new RangeError('Insufficient resident food slots.');
  const proposals = (world.area ?? 0) * 42 * (world.controls?.food ?? 100) * PROPOSALS / 6000;
  const [body, mouth] = mouthTable(scene);
  const {grains, grid, maxRadius} = packStock(world, count, bins);
  const terrain = terrainTable(scene, proposals > 0);
  // The vent clocks, release areas and shelf remap are fixed geography.
  // Keep one binding outside the archive, with four tile indices per vec4.
  const sites = scene.foodVents = proposals>0 ? world.spacing?.vents ?? foodVents(world) : [];
  const to = proposals>0 && world.spacing?.to;
  const patches = sites.map(s=>ventTiles(world,s));
  let cursor = 8*sites.length+(to ? to.length : 0);
  const words = patches.reduce((sum,tiles)=>sum+tiles.length,cursor);
  const geography = new Uint32Array(4*Math.ceil(words/4));
  const centers = new Float32Array(geography.buffer);
  if (to) geography.set(to,8*sites.length);
  sites.forEach(({x,y,period,phase},i)=>{
    centers.set([x,y,period,phase],4*i);
    geography.set([cursor,patches[i].length],4*(sites.length+i));
    geography.set(patches[i],cursor);
    cursor+=patches[i].length;
  });
  const vents = scene.storage('Offshore vents',geography,0,{save:false});
  const ventStart = Math.ceil(proposals);
  const sight = scene.seeds && seedSight(scene,bins,count,digestionRecord);
  const code = foodShader(scene, {cols, rows, count, maxRadius, proposals, ventStart, vents:sites.length, sight});
  const module = device.createShaderModule({label:'Resident food', code});
  const errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
  if (errors.length) throw new Error(errors.map(m => 'gpuFood ' + m.lineNum + ': ' + m.message).join('\n'));

  const owned = [];
  function storage(label, data) {
    const buffer = device.createBuffer({label, size: Math.max(64, data.byteLength),
      usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, mappedAtCreation:true});
    owned.push(buffer);
    scene.track?.(buffer);
    new data.constructor(buffer.getMappedRange()).set(data);
    buffer.unmap();
    return buffer;
  }
  function destroy() { for (const buffer of owned) buffer.destroy(); }
  try {
    const resources = [food, storage('Particle state', grains), storage('Food bins', grid),
      positions, live, storage('Digestion', body), storage('Mouths', mouth), cues,
      storage('Food source', terrain), flow, vents, scene.seedSight?.buffer, scene.seeds];
    scene.foodGrid = resources[2];
    if (scene.dynamic) await inheritMouths(scene,resources[5],resources[6]);
    // Each entry point uses at most eight storage buffers, including on
    // devices with the baseline WebGPU limits.
    const stages = await Promise.all([
      ['openGrid', Math.max(bins, ventStart+sites.length), sight ? [0,1,2,8,9,10,11] : [0,1,2,8,9,10]],
      ['indexFood', Math.max(count,sight ? bodyCount : 1), sight ? [0,1,2,11,12] : [0,1,2]],
      ['seek', bodyCount, sight ? [0,2,3,4,5,6,7,11] : [0,1,2,3,4,5,6,7]],
      ['feed', bodyCount, [0,1,2,3,4,5,6,8]],
      ['drift', count, [0,1,2,8,9]],
    ].map(async ([entryPoint, n, bindings]) => {
      const pipeline = await device.createComputePipelineAsync({
        label:'Food ' + entryPoint, layout:'auto', compute:{module, entryPoint},
      });
      const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:bindings.map(binding => ({binding, resource:{buffer:resources[binding]}}))});
      return {pipeline, group, groups: Math.ceil(n / LANES)};
    }));
    return {
      encode(pass) {
        for (const {pipeline,group,groups} of stages) {
          if (!groups) continue;
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.dispatchWorkgroups(groups);
        }
      },
      destroy,
    };
  } catch (error) { destroy(); throw error; }
}

function foodShader({world, width, height, fieldSize, bodies, bodyCapacity}, {cols, rows, count, maxRadius, proposals, ventStart, vents, sight}) {
  const f = world.fluid, config = f.config ?? {};
  const n = world.spacing?.n;
  // Keep the original random position within each source tile. A proposal
  // in the new sea would either be wasted or add another food source.
  const remap = n && proposals>0 ? /* wgsl */`
fn movedTile(q:vec2i) -> u32 {
  let idx0=(q+vec2i(${n}))%vec2i(${n});
  let k=u32(idx0.y*${n}+idx0.x);
  return geography[${2*vents}u+k/4u][k%4u];
}
// A channel separates former neighbors. Interpolate the climate on
// the original four tiles, even in a later food shortage.
fn sourceWeather(p:vec2f) -> f32 {
  let pos = p/cell - .5;
  let q = vec2i(floor(pos));
  let t = fract(pos);
  return mix(mix(terrain[movedTile(q)].w,terrain[movedTile(q+vec2i(1,0))].w,t.x),
             mix(terrain[movedTile(q+vec2i(0,1))].w,terrain[movedTile(q+vec2i(1,1))].w,t.x),t.y);
}` : '';
  const proposal = remap ? /* wgsl */`
  let original = vec2f(${width*n/fieldSize}, ${height*n/fieldSize});
  let draw = vec2f(a.xy)*invWord*original;
  let old = draw-floor(draw/original)*original;
  let tile = floor(old/cell);
  let site = movedTile(vec2i(tile));
  let dst = vec2u(site%u32(side),site/u32(side));
  let p = wrap(old+(vec2f(dst)-tile)*cell);
  let delay = u32(round(sourceWeather(old)));` : /* wgsl */`
  let p = wrap(vec2f(a.xy)*invWord*span);
  let site = idx(vec2i(floor(p/cell)));
  let delay = u32(round(terrainAt(p).w));`;
  return /* wgsl */ `
const span = vec2f(${width}, ${height});
const dim = vec2i(${cols}, ${rows});
const scale = span / vec2f(dim);
const side = ${fieldSize}i;
const cell = span / f32(side);
const bins = ${cols*rows}u;
const count = ${count}u;
const claims = bins + count;
const stack = claims + count;
const top = stack + count;
const tick = top + 1u;
const carry = top + 2u;
const nBodies = ${bodyCapacity ?? bodies.length}u;
const step = 100.0 / 60.0;
const attempts = f32(${proposals});
const seed = ${world.seed >>> 0}u;
const tidalMass = f32(${grainMass(world.rules, f.land)});
const unit = f32(${FOOD_YIELD});
const dry = ${!!f.land};
const invWord = 1.0 / 4294967296.0;
struct Grain {
  v:vec2f, life:f32, fraction:f32, age:vec2u, key:vec2u, plankton:u32, occupied:u32,
}
${digestionRecord}
@group(0) @binding(0) var<storage, read_write> food:array<vec4f>;
@group(0) @binding(1) var<storage, read_write> grains:array<Grain>;
@group(0) @binding(2) var<storage, read_write> grid:array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> pose:array<vec4f>;
@group(0) @binding(4) var<storage, read_write> live:array<vec4f>;
@group(0) @binding(5) var<storage, read_write> bodies:array<Body>;
@group(0) @binding(6) var<storage, read> mouths:array<vec4f>;
@group(0) @binding(7) var<storage, read_write> cues:array<vec4f>;
@group(0) @binding(8) var<storage, read> terrain:array<vec4f>;
@group(0) @binding(9) var<storage, read> flow:array<vec4f>;
@group(0) @binding(10) var<storage, read> geography:array<vec4u>;
const ventGrain = 2u;
${sight?.declarations ?? ''}

fn wrap(p:vec2f) -> vec2f { return p - floor(p/span)*span; }
fn offset(p:vec2f) -> vec2f { return p - round(p/span)*span; }
fn idx(q:vec2i) -> u32 {
  let a = (q % vec2i(side) + vec2i(side)) % vec2i(side);
  return u32(a.x + side*a.y);
}
fn corners(cellPos:vec2f) -> vec4u {
  let q = vec2i(floor(cellPos));
  return vec4u(idx(q), idx(q+vec2i(1,0)), idx(q+vec2i(0,1)), idx(q+vec2i(1,1)));
}
fn bilinear(a:vec2f,b:vec2f,c:vec2f,d:vec2f,t:vec2f) -> vec2f {
  return mix(mix(a,b,t.x),mix(c,d,t.x),t.y);
}
fn terrainAt(p:vec2f) -> vec4f {
  let q = p/cell - .5;
  let i = corners(q);
  let t = fract(q);
  return mix(mix(terrain[i.x],terrain[i.y],t.x),mix(terrain[i.z],terrain[i.w],t.x),t.y);
}

// Same Philox4x32-10 stream as counterRandom.mjs. Split 16-bit limbs
// for the upper word of the unsigned product, without f64 or i64.
fn upper(a:vec2u,b:vec2u) -> vec2u {
  let mask = vec2u(65535u);
  let shift = vec2u(16u);
  let lo = a & mask; let hi = a >> shift;
  let bl = b & mask; let bh = b >> shift;
  let cross0 = hi*bl + ((lo*bl) >> shift);
  let cross1 = lo*bh + (cross0 & mask);
  return hi*bh + (cross0 >> shift) + (cross1 >> shift);
}
fn randomBlock(counter:vec4u,key:vec2u) -> vec4u {
  var v = counter;
  var k = key;
  let m = vec2u(0xcd9e8d57u, 0xd2511f53u);
  for (var i=0; i<10; i++) {
    let high = upper(v.zx,m) ^ v.yw ^ k;
    let low = v.zx * m;
    v = vec4u(high.x, low.x, high.y, low.y);
    k += vec2u(0x9e3779b9u,0xbb67ae85u);
  }
  return v;
}

${climateShader(world)}

// Share the finite pool and all downstream stock accounting. Vent proposals
// have a separate counter stream so their pulses cannot move shelf proposals.
fn emit(p:vec2f,v:vec2f,stock:f32,kind:u32,a:vec4u,b:vec4u) {
  // A successful proposal takes a vacant slot. No grain ever replaces
  // a living one, and a full sea accumulates no backlog of attempts.
  var vacant = atomicLoad(&grid[top]);
  loop {
    if (vacant == 0u) { return; }
    let taken = atomicCompareExchangeWeak(&grid[top],vacant,vacant-1u);
    if (taken.exchanged) { break; }
    vacant = taken.old_value;
  }
  let j = atomicLoad(&grid[stack+vacant-1u]);
  let radius = .5 + f32(b.z)*invWord*(f32(${MAX_PARTICLE_RADIUS})-.5);
  grains[j] = Grain(v,1.,1.,vec2u(0),vec2u(b.x,a.w>>11u),kind,1u);
  food[j] = vec4f(p,radius,unit*tidalMass*stock);
}

${remap}
fn fountain(index:u32,now:u32) {
  let source=bitcast<vec4f>(geography[index]);
  let key=vec2u(seed,0x56454e54u);
  let a=randomBlock(vec4u(now,0u,index,0u),key);
  let phase=source.w+6.2831853*f32(now%u32(source.z))/source.z;
  let crest=max(0.,cos(phase));
  let rate=(.055+.49*crest*crest*crest*crest)*f32(${(world.controls?.food??100)/100});
  let delay=u32(round(terrainAt(source.xy).w));
  if(f32(a.z)*invWord>=rate*climate(now,delay,false)){return;}
  let b=randomBlock(vec4u(now,0u,index,1u),key);
  // Reuse only the two original position draws. One chooses a patch
  // tile uniformly, the other supplies independent sub-tile coordinates.
  let fieldRange=geography[${vents}u+index].xy;
  if(fieldRange.y==0u){return;}
  let k=fieldRange.x+min(u32(f32(a.x)*invWord*f32(fieldRange.y)),fieldRange.y-1u);
  let tile=geography[k/4u][k%4u];
  let jitter=(vec2f(vec2u(a.y&65535u,a.y>>16u))+.5)/65536.;
  let p=wrap((vec2f(vec2u(tile%u32(side),tile/u32(side)))+jitter)*cell);
  // A jet fans out as it clears the seabed. Its bearing wanders more
  // slowly than its pulses, leaving the ambient flow to carry the plume.
  let turn=6.2831853*f32(now%(7u*u32(source.z)))/(7.*source.z);
  let angle=source.w+turn+.42*sin(phase)+(f32(b.y)*invWord-.5)*1.18;
  let v=vec2f(cos(angle),sin(angle))*(.65+2.2*f32(b.w)*invWord);
  // This material comes from below the bed. It doesn't require dissolved
  // nutrients in the receiving water or raise them for photosynthesis.
  emit(p,v,.85+.5*f32(a.w)*invWord,ventGrain,a,b);
}

@compute @workgroup_size(${LANES})
fn openGrid(@builtin(global_invocation_id) id:vec3u) {
  let slot = id.x;
  ${sight?.clear ?? ''}
  if (slot < bins) { atomicStore(&grid[slot], 0u); }
  if (slot >= ${ventStart+vents}u) { return; }
  let now = atomicLoad(&grid[tick])+1u;
  if (slot >= ${ventStart}u) { fountain(slot-${ventStart}u,now); return; }
  if (slot >= u32(attempts + bitcast<f32>(atomicLoad(&grid[carry])))) { return; }
  let key = vec2u(seed,0x504c4e4bu);
  let a = randomBlock(vec4u(now,0u,slot,0u),key);
  ${proposal}
  // Interpolate only the weather delay. A shelf cannot leak production
  // into an adjacent tile whose depth excludes plankton.
  if (f32(a.z)*invWord >= terrain[site].z * climate(now,delay,false)) { return; }
  let b = randomBlock(vec4u(now,0u,slot,1u),key);
  let v = vec2f(f32(a.w),f32(b.x))*invWord*.2 - .1;
  emit(p,v,clamp(flow[site].w,.1,2.),1u,a,b);
}

fn bin(q:vec2i) -> u32 {
  let b = (q % dim + dim) % dim;
  return u32(b.x + dim.x*b.y);
}
@compute @workgroup_size(${LANES})
fn indexFood(@builtin(global_invocation_id) id:vec3u) {
  let j = id.x;
  ${sight?.index ?? ''}
  if (j == 0u) {
    atomicAdd(&grid[tick], 1u);
    let debt = bitcast<f32>(atomicLoad(&grid[carry])) + attempts;
    atomicStore(&grid[carry],bitcast<u32>(fract(debt)));
  }
  if (j >= count || grains[j].occupied == 0u || food[j].w <= 0.) { return; }
  ${sight ? 'sight.velocities[j]=grains[j].v;' : ''}
  let h = bin(vec2i(floor(food[j].xy/scale)));
  atomicStore(&grid[claims+j],0u);
  atomicStore(&grid[bins+j],atomicExchange(&grid[h],j+1u));
}

fn headroom(b:Body) -> f32 {
  var room = 0.;
  for (var i=b.first; i<b.end; i++) {
    let cellState = live[i];
    if (cellState.z > 0.) { room += cellState.y - cellState.x; }
  }
  return room;
}
${mouthActivity}
fn bounds(pos:vec2f, reach:f32) -> vec4i {
  let low = vec2i(floor((pos-reach)/scale));
  let high = vec2i(floor((pos+reach)/scale)) + vec2i(1);
  return vec4i(low,min(low+dim,high));
}
fn bearing(delta:vec2f,velocity:vec2f,axis:vec2f,lead:f32,radius:f32,gain:f32,meal:f32)->vec4f {
  let v = delta + velocity*step*lead;
  let direction = (v*axis.x + vec2f(-v.y,v.x)*axis.y)*inverseSqrt(radius*radius+dot(v,v));
  return vec4f(direction,1.-min(1.,gain),meal);
}

// Sensing and claims use one immutable opening snapshot. A lower-ranked
// body cannot eat a grain until the next tick if the winner only takes
// part of it. Atomic priority follows reverse population order.
@compute @workgroup_size(${LANES})
fn seek(@builtin(global_invocation_id) id:vec3u) {
  let i = id.x;
  if (i >= nBodies) { return; }
  let b = bodies[i];
  if (b.first == b.end) { return; }
  let gain = length(b.axis);
  let sense = b.sense > 0. && gain > 0.;
  let axis = b.axis/max(1.,gain);
  let hungry = b.fromMouth < b.toMouth && headroom(b) > 0.;
  var distance2 = f32(${FOOD_RANGE ** 2});
  var choice = count;
  var winning = b.toMouth;
  let idle = vec4f(0.,0.,1.,0.);
  var cue = idle;
  ${sight ? 'var bite=Bite(nBodies,0u,0.,1e20);' : ''}
  for (var k=b.fromMouth; k<b.toMouth; k++) {
    let m = mouths[k];
    let power=activity(b,m);
    if (power <= 0.) { continue; }
    let p = pose[u32(m.x)].xy;
    let reach= ${sight ? 'max(m.y+husk,m.z+f32('+maxRadius+'))' : 'm.z+f32('+maxRadius+')'};
    let search = bounds(p,max(reach,select(0.,sqrt(distance2),sense)));
    for (var y=search.y; y<search.w; y++) {
      for (var x=search.x; x<search.z; x++) {
        let h=bin(vec2i(x,y));
        var next = atomicLoad(&grid[h]);
        while (next != 0u) {
          let j = next - 1u;
          next = atomicLoad(&grid[bins+j]);
          let q = food[j];
          let delta = offset(q.xy-p);
          let d = dot(delta,delta);
          if (hungry && d <= (q.z+m.z)*(q.z+m.z)) { atomicMax(&grid[claims+j], i+1u); }
          if (sense && (d < distance2 || (k == winning && d == distance2 && j < choice))) {
            choice = j; winning = k; distance2 = d;
            cue = bearing(delta,${sight ? 'sight.velocities[j]' : 'grains[j].v'},axis,b.lead,m.y,gain,q.w);
          }
        }
        ${sight?.search ?? ''}
      }
    }
  }
  ${sight?.claim ?? ''}
  for (var j=b.first; j<b.end; j++) {
    cues[j] = select(idle,cue,live[j].z>0.);
  }
}

@compute @workgroup_size(${LANES})
fn feed(@builtin(global_invocation_id) id:vec3u) {
  let i = id.x;
  if (i >= nBodies) { return; }
  let b = bodies[i];
  if (b.fromMouth == b.toMouth) { return; }
  var room = headroom(b);
  var held = b.held;
  for (var k=b.fromMouth; k<b.toMouth && room>0.; k++) {
    let m = mouths[k];
    let power = activity(b,m);
    if (power <= 0.) { continue; }
    let point = u32(m.x);
    let p = pose[point].xy;
    let search = bounds(p, m.z+f32(${maxRadius}));
    let depth = terrain[idx(vec2i(floor(p/cell)))].x;
    let pressure = (depth-b.tuned)/b.breadth;
    let uptake = .35+.65/(1.+pressure*pressure);
    for (var y=search.y; y<search.w && room>0.; y++) {
      for (var x=search.x; x<search.z && room>0.; x++) {
        var next = atomicLoad(&grid[bin(vec2i(x,y))]);
        while (next != 0u && room>0.) {
          let j = next-1u;
          next = atomicLoad(&grid[bins+j]);
          // Only the claiming invocation may touch mutable particle data.
          if (atomicLoad(&grid[claims+j]) != i+1u) { continue; }
          let q = food[j];
          let delta = offset(q.xy-p);
          if (q.w <= 0. || dot(delta,delta) > (q.z+m.z)*(q.z+m.z)) { continue; }
          let fraction = grains[j].fraction;
          let base = unit * select(1.,tidalMass,grains[j].plankton != 0u);
          let n = q.w / (fraction*base);
          let available = min(q.w, base * fraction * uptake * mix(n,1.12*n/(.33+n),b.affinity));
          let meal = min(room, available * min(1.,power / fraction));
          if (meal <= 0.) { continue; }
          let left = (available-meal)/available;
          let saved = min(max(0.,f32(${CAPACITY})-held), b.packing*meal);
          let net = meal - saved;
          let total = live[point].x + net;
          if (left >= 1. || total <= live[point].x) { continue; }
          live[point].x = total;
          room -= net;
          held += saved;
          food[j] = vec4f(q.xy, q.z*sqrt(left), q.w*left);
          grains[j].fraction = fraction*left;
        }
      }
    }
  }
  bodies[i].held = held;
}

// Follow the unwrapped path to the first dry contact, rather than
// teleporting a grain across a narrow coast under a fast current.
fn beach(p:vec2f, d:vec2f) -> f32 {
  let size = abs(d/cell);
  let taps = clamp(i32(ceil(max(size.x,size.y))),1,16);
  for (var k=1; k<=taps; k++) {
    var hi = f32(k)/f32(taps);
    if (terrainAt(p+d*hi).y < .5) { continue; }
    var lo = f32(k-1)/f32(taps);
    for (var a=0; a<8; a++) {
      let mid = (hi+lo)*.5;
      if (terrainAt(p+d*mid).y < .5) { lo=mid; } else { hi=mid; }
    }
    return lo;
  }
  return 1.;
}
@compute @workgroup_size(${LANES})
fn drift(@builtin(global_invocation_id) id:vec3u) {
  let j = id.x;
  if (j >= count || grains[j].occupied == 0u) { return; }
  let q = food[j];
  if (q.w > 0.) {
    let g = grains[j];
    let t = q.xy/cell-.5;
    let i = corners(t);
    let water = bilinear(flow[i.x].xy,flow[i.y].xy,flow[i.z].xy,flow[i.w].xy,fract(t))
                *cell*f32(${f.referenceSize})/100.;
    let dice = vec3f(randomBlock(vec4u(g.age,0u,0x57414c4bu),g.key).xyz)*invWord;
    var drag = f32(${config.PARTICLE_FLUID_INFLUENCE ?? .26});
    if (g.plankton==ventGrain && g.age.x<60u) {
      drag *= mix(.14,1.,smoothstep(18.,60.,f32(g.age.x)));
    }
    var v = mix(g.v,water,drag) + (dice.xy-.5)*.05;
    var wet = 1.;
    if (dry) { wet = max(0.,1.-2.*terrainAt(q.xy).y); v *= wet; }
    var spoil = 1.;
    if (g.plankton != 0u && wet > 0.) {
      spoil -= .7*smoothstep(.47,.82,terrain[idx(vec2i(floor(q.xy/cell)))].x);
    }
    let decay = f32(${config.PARTICLE_BASE_LIFE_DECAY ?? .0005}) + dice.z*f32(${config.PARTICLE_LIFE_DECAY_RANDOM_FACTOR ?? .0014});
    let life = g.life - select(decay*spoil,0.,${!!config.IS_PARTICLE_LIFE_INFINITE});
    if (life > 0.) {
      var d = step*v;
      if (dry && wet > 0.) { d *= beach(q.xy,d); }
      food[j] = vec4f(wrap(q.xy+d),q.zw);
      grains[j].v = v;
      grains[j].age = g.age + vec2u(1u,select(0u,1u,g.age.x == 0xffffffffu));
      grains[j].life = life;
      return;
    }
  }
  food[j] = vec4f(0.);
  grains[j].occupied = 0u;
  atomicStore(&grid[stack+atomicAdd(&grid[top],1u)],j);
}
`;
}
