// Full-world CPU comparison. Every founder, particle and current stays in
// the simulation. The only experimental intervention is a translation of
// some bodies at the start of the trial. A released body has no bank of
// origin until it visits one. To observe natural travel use --release 0.
// --seed 502223776 --fed --release 1 starts after a real prey meal in
// the R193 world. Output is JSON on stdout with summaries on stderr.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { browserScales, CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { DEEP_WATER } from '../sim-server/public/full-sim/js/engine/deepPassage.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { isThorn } from '../sim-server/public/full-sim/js/classes/weaponGenes.mjs';

const fang = p=>p.nodeType === N.PREDATOR && !isThorn(p) && !p.detached;
const fanged = b => b.massPoints.some(fang);
const distance = (w,a,b) => Math.hypot(wrapDelta(a.x-b.x,w.width),wrapDelta(a.y-b.y,w.height));
const index = ({fluid:f},x,y) => f.IX(Math.floor(x/f.scaleX), Math.floor(y/f.scaleY));
const edge = Math.fround(DEEP_WATER);
const offshore = (w,c) => w.state.depthField[index(w,c.x,c.y)] >= edge;
const bank = (w,c) => w.referenceBanks.bankAt(c.x,c.y);
const median = values => {
  if (!values.length) return null;
  values.sort((a,b)=>a-b);
  return (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
};
function bounds(body) {
  const center = body.getAveragePosition();
  let radius = 0;
  for (const p of body.massPoints)
    radius = Math.max(radius,Math.hypot(p.pos.x-center.x,p.pos.y-center.y)+p.radius);
  return {x:center.x,y:center.y,radius};
}

// Opening straight-line distance to the nearest major reference bank,
// including the wrapped edges. This is a lower bound on a viable route.
function measureGaps(w, rows) {
  if (!w.referenceBanks.count) return;
  const {size, scaleX, scaleY} = w.fluid;
  for (let i=0; i<size*size; i++) {
    const x = (i%size+.5)*scaleX, y = (Math.floor(i/size)+.5)*scaleY;
    if (!w.referenceBanks.bankAt(x,y)) continue;
    for (const row of rows) {
      const dx = Math.max(0,Math.abs(wrapDelta(row.x-x,w.width))-scaleX/2);
      const dy = Math.max(0,Math.abs(wrapDelta(row.y-y,w.height))-scaleY/2);
      row.gap = Math.min(row.gap ?? Infinity,Math.hypot(dx,dy));
    }
  }
}

// A private draw stream keeps the release independent of the world's RNG.
// Reject occupied sites, shallow cells, land, bright water and rocky edges.
// Move both Verlet positions. Never inject momentum, set reserves or aim a motor.
function releaseBodies(w, cohort) {
  const draw = mulberry32(w.seed ^ 0x5d3c710a);
  const occupied = new Map(w.population.map(b=>[b,bounds(b)]));
  for (const body of cohort) {
    const {x,y,radius} = occupied.get(body);
    let site;
    for (let attempt=0; attempt<2000; attempt++) {
      const p = {x:draw()*w.width,y:draw()*w.height,radius};
      if (!offshore(w,p) || bank(w,p)) continue;
      const dx = p.x-x, dy = p.y-y;
      if (!body.massPoints.every(q=>{
        const k = index(w,q.pos.x+dx,q.pos.y+dy);
        return w.state.depthField[k] >= edge && w.state.lightField[k] < .02 && !w.fluid.land?.[k];
      })) continue;
      const overlaps = q=>distance(w,p,q) < radius+q.radius+8;
      if (w.rocks.some(overlaps) || Array.from(occupied.values()).some(overlaps)) continue;
      site = p;
      break;
    }
    assert.ok(site,'Insufficient empty deep water for this release');
    body.translateBody(site.x-x,site.y-y);
    occupied.set(body,site);
  }
}

function describe(w,b) {
  const c=b.getAveragePosition();
  return {id:b.id,x:c.x,y:c.y,cells:b.massPoints.length,initial:b.creatureEnergy,
    initialBank:bank(w,c),initialDepth:w.state.depthField[index(w,c.x,c.y)],diameter:2*bounds(b).radius,
    motors:b.numJetNodes+b.numSwimmerNodes,fangs:b.massPoints.filter(fang).length,
    aliveTicks:0,deepTicks:0,longestDeep:0,deepReach:0,deepFood:0,deepPrey:0,
    centerDeepLight:0,collectorDeepLight:0,bankFood:0,bankPrey:0,
    afterHunt:null,lostFangs:null,death:null,firstBank:null,crossing:null};
}

// Follow the same living individual. The start of a step locates intake
// and offshore exposure, including a fatal step. Alive ticks are completed
// living steps, so offshore ticks can exceed alive ticks by one.
// Reach is the largest toroidal displacement from
// entry during one unbroken deep-water visit with at least one fang.
// Center movement includes drift and changes of shape, never the release.
function follow(w,b) {
  const row = describe(w,b);
  let from = row.initialBank, viaDeep = false, start, duration = 0, trip;
  function step() {
    if (row.death) return;
    if (start) {
      row.deepTicks++;
      if (trip) trip.ticks++;
      row.longestDeep = Math.max(row.longestDeep,++duration);
      row.deepFood += b.energyGainedFromEating - food;
      row.deepPrey += b.energyGainedFromPredation - prey;
      row.centerDeepLight += b.energyGainedFromPhotosynthesis - light;
    }
    if (row.firstBank && onBank && !row.lostFangs) {
      row.bankFood += b.energyGainedFromEating - food;
      row.bankPrey += b.energyGainedFromPredation - prey;
    }
    if (!w.living.has(b.id)) {
      row.death = {tick:w.tick,reason:b.unstableReason ?? 'unknown'};
      return;
    }
    row.aliveTicks++;
    if (!fanged(b)) row.lostFangs ??= w.tick;
    observe();
  }
  let food,prey,light,onBank;
  function observe() {
    const c = b.getAveragePosition(), target = bank(w,c);
    assert.ok(Number.isFinite(c.x+c.y+b.creatureEnergy));
    if (row.lostFangs !== null) { start = null; return; }
    if (offshore(w,c)) {
      if (!start) {
        start = c;
        duration = 0;
        trip = null;
        if (!row.afterHunt && b.energyGainedFromPredation>0 && (b.numJetNodes || b.numSwimmerNodes)) {
          trip = row.afterHunt = {entry:w.tick,priorPrey:b.energyGainedFromPredation,
            swimmers:b.numSwimmerNodes,jets:b.numJetNodes,ticks:0,reach:0};
        }
      } else {
        const reach = distance(w,c,start);
        row.deepReach = Math.max(row.deepReach,reach);
        if (trip) trip.reach = Math.max(trip.reach,reach);
      }
      viaDeep = true;
    } else start = null;
    onBank = target;
    food = b.energyGainedFromEating;
    prey = b.energyGainedFromPredation;
    light = b.energyGainedFromPhotosynthesis;
    if (target) {
      if (viaDeep) {
        row.firstBank ??= {tick:w.tick,bank:target};
        if (from && from !== target) row.crossing ??= {tick:w.tick,from,to:target};
      }
      from = target;
      viaDeep = false;
    }
  }
  observe();
  return {row,step};
}

// Observe solar credits at collection. Link metabolism sends two half
// credits to endpoints, followed by one report at the actual midpoint.
// Replace those endpoint observations with the single midpoint sample.
function watchCollectors(w,cohort,rows) {
  const subjects = new Map(cohort.map((b,i)=>[b,rows[i]]));
  const audit = new Map(cohort.map(b=>[b,b.energyGainedFromPhotosynthesis]));
  const grid = w.state.spatialGrid;
  let last=0, previous=0;
  grid.renewalTrial = {light(b,p,gain) {
    const row = subjects.get(b);
    if (!row) return;
    audit.set(b,audit.get(b)+gain);
    previous = last;
    last = gain>0 && offshore(w,p.pos) ? gain : 0;
    row.collectorDeepLight += last;
  }};
  grid.observeStripLight = (b,s,gain) => {
    const row = subjects.get(b);
    if (!row) return;
    row.collectorDeepLight -= last+previous;
    if (gain>0 && offshore(w,{x:(s.p1.pos.x+s.p2.pos.x)/2,y:(s.p1.pos.y+s.p2.pos.y)/2}))
      row.collectorDeepLight += gain;
  };
  return () => {
    for (const [b,total] of audit)
      assert.ok(Math.abs(total-b.energyGainedFromPhotosynthesis)<1e-7,'Incomplete observations of solar intake');
  };
}

function fedSwimmer(w,b) {
  return b.numSwimmerNodes>0 && b.energyGainedFromPredation>0 && fanged(b) &&
    !w.clasps.some(r=>r.a===b.id || r.b===b.id) &&
    !b.massPoints.some(p=>p.isFixed || p.reefContact?.gripped || p.planted);
}

// Branch only an in-memory experimental checkpoint. Both trials see
// identical pre-release history, including the predator's last meal.
async function afterFeeding(options, rules, release) {
  // A rules 193 archive has no jet offset or momentum response. Adding
  // either after a meal would change the subject of the comparison.
  assert.ok(rules === 193 || rules === 194, '--fed reuses a rules 193 meal and supports rules 193 and 194 only');
  const w = await createBasin({...options,rules:193});
  try {
    while (w.tick<2400) {
      w.step();
      if (w.population.filter(b=>fedSwimmer(w,b)).length<release) continue;
      const data = await new Response(checkpointFrames({...w,rules})).blob();
      return await loadFrames(data.stream(),undefined,{gpu:false});
    }
    throw new Error('Not enough free, fed swimmers by tick 2400');
  } finally { w.dispose(); }
}

export async function runPassage({rules,seed,habitat,scale,ticks,release,fed}) {
  const options = {seed,habitat,scale,controller:'adaptive',gpu:false};
  const w = fed ? await afterFeeding(options,rules,release) : await createBasin({...options,rules});
  try {
    assert.equal(w.rules,rules);
    const eligible = w.population.filter(b=>fed ? fedSwimmer(w,b) : fanged(b));
    assert.ok(eligible.length && release<=eligible.length, 'Reduce --release for this seed');
    // Select by opening stock fraction, never by an outcome of the run.
    eligible.sort((a,b)=>b.creatureEnergy/b.currentMaxEnergy-a.creatureEnergy/a.currentMaxEnergy || a.id-b.id);
    const cohort = release ? eligible.slice(0,release) : eligible;
    if (release) releaseBodies(w,cohort);
    const observations = cohort.map(b=>follow(w,b));
    const rows = observations.map(o=>o.row);
    const checkLight = watchCollectors(w,cohort,rows);
    if (release) measureGaps(w,rows);
    const initial = cohort.map((b,i)=>[w.tick,rows[i].id,rows[i].initial,b.currentMaxEnergy,b.energyGainedFromPredation,
      b.massPoints.map(p=>[p.nodeType,p.thorn,p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y])]);
    for (let i=0;i<ticks;i++) {
      w.step();
      for (const obs of observations) obs.step();
    }
    checkLight();
    const count = predicate => rows.filter(predicate).length;
    const summary = {start:w.tick-ticks,cohort:rows.length,alive:count(r=>!r.death),aliveWithFangs:count(r=>!r.death&&!r.lostFangs),
      depleted:count(r=>r.death?.reason==='energy_depleted'),enteredDeep:count(r=>r.deepTicks>0),
      deepMeals:count(r=>r.deepFood>0),deepPredation:count(r=>r.deepPrey>0),
      deepAfterHunt:count(r=>r.afterHunt?.ticks>0),medianDeepTicks:median(rows.map(r=>r.deepTicks)),
      arrivedAfterDeep:count(r=>r.firstBank),crossed:count(r=>r.crossing),
      bankMeals:count(r=>r.bankFood>0),bankPredation:count(r=>r.bankPrey>0),
      medianAliveTicks:median(rows.map(r=>r.aliveTicks)),medianLongestDeep:median(rows.map(r=>r.longestDeep)),
      medianDeepReach:median(rows.map(r=>r.deepReach)),maxDeepReach:Math.max(...rows.map(r=>r.deepReach)),
      medianGap:median(rows.map(r=>r.gap).filter(Number.isFinite)),medianReachDiameters:median(rows.map(r=>r.deepReach/r.diameter)),
      centerDeepLight:rows.reduce((a,r)=>a+r.centerDeepLight,0),
      collectorDeepLight:rows.reduce((a,r)=>a+r.collectorDeepLight,0),
      physicsRemovals:w.state.instabilityTelemetry?.totalPhysicsRemoved ?? 0,
      unknownRemovals:w.state.instabilityTelemetry?.totalUnknownRemoved ?? 0};
    return {initial,summary,rows};
  } finally { w.dispose(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values:v } = parseArgs({options:{
    seed:{type:'string',default:'1321'},habitat:{type:'string',default:'tidelands'},scale:{type:'string',default:'4'},
    ticks:{type:'string',default:'1200'},release:{type:'string',default:'32'},rules:{type:'string',default:'193,194'},fed:{type:'boolean',default:false},
  }});
  const options = {seed:+v.seed,habitat:v.habitat,scale:+v.scale,ticks:+v.ticks,release:+v.release,fed:v.fed};
  assert.ok(!v.fed || options.release>0);
  const rules = v.rules.split(',').map(Number);
  assert.ok(['tidelands','archipelago'].includes(v.habitat) && browserScales(v.habitat).includes(options.scale));
  assert.ok([options.seed,options.ticks,options.release].every(n=>Number.isSafeInteger(n)&&n>=0) &&
    options.seed<=0xffffffff && options.ticks>0 && rules.every(r=>Number.isInteger(r)&&r>=193&&r<=CURRENT_RULES));
  let reference;
  const runs = [];
  for (const r of rules) {
    const {initial,summary,rows} = await runPassage({...options,rules:r});
    reference ??= initial;
    assert.deepEqual(initial,reference,'Unmatched opening cohort, pose, velocity or stock');
    console.error(r,JSON.stringify(summary));
    runs.push({rules:r,summary,rows});
  }
  console.log(JSON.stringify({options,runs},null,2));
}
