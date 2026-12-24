// Enroll from real brain samples before seeing what a motor does or who eats.
// Each counterfactual changes exactly one animal in a fresh copy of the ocean.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { RETINAL_RULES } from '../sim-server/public/full-sim/js/classes/retinalMotion.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { currentAt } from '../sim-server/public/full-sim/js/engine/currentAt.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { checkFilters, eligible } from './audit-acquisition.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { issued } from './replay-bearing.mjs';
import { blankTarget } from './replay-foraging.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { capturePolicy, compatiblePolicy, installPolicyTrial } from './sight-policy.mjs';
import { createSightTrack } from './sight-track.mjs';
import { hasVisualReceipt, installVisualReceipt } from './visual-receipt.mjs';

export const conditions = ['organic','hidden','late','lateHidden','early','earlyHidden'];
export const retinalConditions = ['organic','muted','inverted','late','lateMuted','early','earlyMuted'];
export const receiptConditions = ['organic','adult','adultHidden','received','receivedHidden'];
const treatments = ({retinal,visualReceipt}) => visualReceipt ? receiptConditions : retinal ? retinalConditions : conditions;
function check(n) { assert.ok(Number.isSafeInteger(n) && n > 0, 'Expected a positive integer'); }
function observe(grid, observer) {
  assert.ok(!('observeFood' in grid), 'Use a dedicated world without a food observer');
  Object.defineProperty(grid, 'observeFood', { value: observer, configurable: true });
  return () => { delete grid.observeFood; };
}

// Freeze a fingerprint of the exact sensory event. An array slot or a walk
// key on its own is ambiguous. Capture the object itself again at the hook.
export function pose(w, b, eye, p) {
  let gap = Infinity, dx, dy, cell;
  for (let i = 0; i < b.massPoints.length; ++i) {
    const m = b.massPoints[i];
    if (m.detached || m.nodeType !== N.EATER) continue;
    const x = wrapDelta(p.pos.x - m.pos.x, w.width), y = wrapDelta(p.pos.y - m.pos.y, w.height);
    const d = Math.hypot(x,y) - mouthRadius(w,b,m) - p.radius;
    if (d < gap) { gap = d; dx = x; dy = y; cell = i+1; }
  }
  assert.ok(Number.isFinite(gap) && Number.isSafeInteger(p.walkKey));
  const f = w.fluid, water = {};
  currentAt(f,p.pos,p.radius,water);
  const distance = Math.hypot(dx,dy);
  const seeds = b.observation.seedIntake ?? 0;
  const sight = { tick:w.tick, eye:b.massPoints.indexOf(eye)+1, cell, gap, signal:eye.eyeTransmission,
    light:eye.eyeIrradiance, depth:w.state.depthField[f.IX(Math.floor(eye.pos.x/f.scaleX),Math.floor(eye.pos.y/f.scaleY))],
    kind:p.detritusEnergy === undefined ? 'plankton' : 'detritus', index:w.state.particles.indexOf(p),
    key:p.walkKey, age:p.walkAge, x:p.pos.x, y:p.pos.y, radius:p.radius, angle:eye.nearestTargetDirection,
    currentSpeed:Math.hypot(water.x,water.y)*100,
    currentTowardMouth: distance ? -100*(water.x*dx+water.y*dy)/distance : 0,
    room:b.currentMaxEnergy - b.creatureEnergy, loose:b.energyGainedFromEating-seeds, seeds,
    prey:b.energyGainedFromPredation, lightIntake:b.energyGainedFromPhotosynthesis };
  assert.ok(sight.index >= 0 && sight.eye > 0 && Number.isFinite(sight.depth));
  return sight;
}

// One chance per object, including samples that occur during the history
// interval, while touching a mouth or when there is little room to eat.
export function opportunity(seen, p, open) {
  if (seen.has(p)) return false;
  seen.add(p);
  return open;
}

export async function recruit(w, {history,search,ticks,limit,gpu,expect,diet='any',retinal=false,visualReceipt=false}) {
  for (const n of [history,search,ticks,limit]) check(n);
  checkFilters(diet);
  const filter = {diet};
  assert.equal(!!w.fluid.solver, !!gpu);
  assert.ok(w.rules >= 122 && Number.isSafeInteger(w.tick+history+search+ticks));
  assert.ok(!retinal || !visualReceipt,'Choose one visual intervention');
  if (retinal) assert.ok(w.rules >= RETINAL_RULES, 'The retinal study requires R124 or later');
  const earlyTick = w.tick, opening = earlyTick+history, until = opening+search+ticks-1;
  const candidates = new Map(), selected = [], blocks = [];
  const included=b=>eligible(b,filter) && (!visualReceipt || (b.absoluteAgeTicks>=600 && hasVisualReceipt(b)));
  for (const b of w.population) if (included(b)) {
    const prior = capturePolicy(w,b);
    if (prior) candidates.set(b, { prior, seen:new WeakSet() });
  }
  const counts = { living:w.population.length, candidates:candidates.size, ready:0, noRoom:0,
    touching:0, enrolled:0 };
  const clear = observe(w.state.spatialGrid, {
    // A full reserve prevents a transfer but the mouth still made contact.
    contact(b,m,p) { candidates.get(b)?.seen.add(p); },
    bite(b,m,p) { candidates.get(b)?.seen.add(p); },
    sight(b,eye,p) {
      const r = candidates.get(b);
      if (!r || !opportunity(r.seen,p,w.tick > opening)) return;
      if (!included(b) || !compatiblePolicy(w,b,r.prior)) return;
      if (b.currentMaxEnergy-b.creatureEnergy < 10) { counts.noRoom++; return; }
      const sight = pose(w,b,eye,p);
      if (sight.gap <= 0) { counts.touching++; return; }
      selected.push({ id:b.id,sight,prior:r.prior });
      candidates.delete(b);
    },
  });
  let initial;
  try {
    while (w.tick < opening) await advance(w,gpu);
    for (const [b,r] of candidates)
      if (!compatiblePolicy(w,b,r.prior) || !included(b)) candidates.delete(b);
    counts.ready = candidates.size;
    initial = await digest(w,blocks);
    while (w.tick < opening+search) await advance(w,gpu);
  } finally { clear(); }
  // Fixed ordering, no truncation by intake or later survival. Lock the
  // cohort before collecting any outcomes in any branch.
  selected.sort((a,b) => a.sight.tick-b.sight.tick || a.id-b.id);
  counts.enrolled = selected.length;
  const cohort = selected.slice(0,limit);
  while (w.tick < until) await advance(w,gpu);
  const end = await digest(w);
  if (expect !== undefined) assert.equal(end,expect,'Reference world diverged');
  const { seed,scale,rules,width,height } = w;
  return { blocks, cohort, info:{seed,scale,rules,width,height,diet,...(retinal && {retinal}),...(visualReceipt && {visualReceipt}),earlyTick,opening,search,ticks,until,initial,end,counts,
    selected:cohort.map(({id,sight})=>({id,sight}))} };
}

// Only consecutive observations of the enrolled object by the same physical
// eye count. In particular leave the first sight, reacquisition after a gap,
// and residual apparent motion from switching objects entirely untouched.
// The observer supplies only eyes that just reported that exact object.
export function retinalTrial(mode) {
  assert.ok(retinalConditions.includes(mode));
  const mute = mode === 'muted' || mode.endsWith('Muted');
  const history = new WeakMap();
  const stats = { pairs:0, nonzero:0, strong:0, power:0, first:null };
  function sample(tick, brain, input, eyes) {
    const nd = brain.brainNode.neuronData, keys = nd.policyLayout.inputs;
    for (const eye of eyes) {
      const key = eye.policyOrigin+'/'+eye.nodeType+'/'+eye.eyeTargetType;
      const i = keys.indexOf('seen/'+key), j = keys.indexOf('slip/'+key+'/approach');
      assert.ok(i >= 0 && input[i] > 0 && keys[i+1] === 'distance/'+key && keys[i+2] === 'angle/'+key &&
        j >= 0 && keys[j+1] === 'slip/'+key+'/clockwise', 'Missing retinal sample');
      const h = history.get(eye), prev = nd.pendingState;
      history.set(eye,{ tick,nd,key,s:input[i],r:input[i+1],a:input[i+2] });
      if (!prev || h?.tick !== tick-1 || nd !== h.nd || key !== h.key ||
          prev[i] !== h.s || prev[i+1] !== h.r || prev[i+2] !== h.a) continue;
      stats.pairs++;
      const x = input[j], y = input[j+1];
      if (x === 0 && y === 0) continue;
      const power = x*x + y*y;
      stats.power += power;
      stats.nonzero++;
      if (power >= .05*.05) stats.strong++;
      stats.first ??= { tick,cell:brain.softBody.massPoints.indexOf(eye)+1,approach:x,clockwise:y };
      if (mute) input[j] = input[j+1] = 0;
      else if (mode === 'inverted') { input[j] = -x; input[j+1] = -y; }
    }
  }
  return { stats, sample };
}

function observeTrial(w, {id,sight,prior}, mode, film, motorSeed, info) {
  const {retinal,visualReceipt}=info;
  assert.ok(treatments(info).includes(mode));
  const retina = retinal ? retinalTrial(mode) : null;
  const hidden = mode === 'hidden' || mode.endsWith('Hidden');
  const b = w.living.get(id), eyes = [], hooked = new Set(), redirected = new Set();
  const cost = () => b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes;
  const stats = { sightTicks:0, samples:0, blanked:0, firstChoice:null, freshTicks:0, thrustTicks:0 };
  if (visualReceipt) stats.firstTouch=null;
  let trial,track,target,openingCost;
  function mask(brain) {
    if (hooked.has(brain)) return;
    assert.ok(!Object.hasOwn(brain,'_gatherBrainInputs'));
    const original = brain._gatherBrainInputs;
    Object.defineProperty(brain,'_gatherBrainInputs',{ configurable:true, value(...args) {
      const gather = () => original.apply(brain,args);
      if (!eyes.length) return gather();
      stats.blanked += eyes.length;
      return blankTarget(eyes,gather);
    } });
    hooked.add(brain);
  }
  // Extra draws begin on the sighting tick only. The keyed source is
  // global, so scope it to this one synchronous actuator call.
  function redirect(brain) {
    if (motorSeed === w.seed || redirected.has(brain)) return;
    const apply = brain._applyBrainActionsToPoints;
    assert.ok(!Object.hasOwn(brain,'_applyBrainActionsToPoints'));
    Object.defineProperty(brain,'_applyBrainActionsToPoints',{ configurable:true, value(...args) {
      const previous = config.EXPLORATION_SEED;
      try {
        config.EXPLORATION_SEED = motorSeed;
        return apply.apply(brain,args);
      } finally { config.EXPLORATION_SEED = previous; }
    } });
    redirected.add(brain);
  }
  const clear = observe(w.state.spatialGrid, {
    sight(body,eye,p) {
      if (b !== body || w.tick < sight.tick) return;
      if (!track && w.tick === sight.tick && b.massPoints[sight.eye-1] === eye) {
        assert.deepEqual(pose(w,b,eye,p),sight,'Different first sight');
        target = p;
        track = createSightTrack(w,b,p,{film});
        openingCost = cost();
        trial = visualReceipt && mode!=='organic'
          ? installVisualReceipt(w,b,{received:mode.startsWith('received')})
          : installPolicyTrial(w,b,prior,{ earlier:mode.startsWith('early'),
            freeze:mode.startsWith('early') || mode.startsWith('late') });
      }
      if (target !== p) return;
      if (!eyes.length) stats.sightTicks++;
      stats.samples++;
      eyes.push(eye);
      if (hidden) mask(b.brain);
    },
    contact(who,m,p) {
      if (visualReceipt && who===b && target===p)
        stats.firstTouch ??= {tick:w.tick,cell:b.massPoints.indexOf(m)+1};
    },
    bite(who,m,p,amount) { track?.bite(w,who,m,p,amount); },
    decision(brain,input) {
      if (!track || brain.softBody !== b) return;
      retina?.sample(w.tick,brain,input,eyes);
      redirect(brain);
      return () => {
        if (!brain.brainNode.neuronData.currentFrameActionDetails.length) return;
        const sample = issued(brain,motorSeed);
        stats.freshTicks++;
        if (sample.motors.length) stats.thrustTicks++;
        if (w.tick === sight.tick) stats.firstChoice = sample;
      };
    },
  });
  return {
    before() { eyes.length = 0; },
    after() {
      if (w.tick < sight.tick) return;
      assert.ok(track && trial.stats.tick === sight.tick,'Did not reproduce the enrolled brain sample');
      track.step(w);
    },
    finish() {
      assert.equal(stats.blanked,hidden ? stats.samples : 0,'Missed optical sample');
      const result = { ...track.summary(),...stats, motorCost:cost()-openingCost,policy:trial.stats };
      if (retina) result.retina = retina.stats;
      assert.equal(result.opening.gap,sight.gap);
      return result;
    },
    close() {
      clear();
      for (const brain of hooked) delete brain._gatherBrainInputs;
      for (const brain of redirected) delete brain._applyBrainActionsToPoints;
      trial?.restore();
    },
  };
}

export async function followSight(w, item, info, mode, { film = false, gpu = false, motorSeed = w.seed } = {}) {
  assert.equal(!!w.fluid.solver, !!gpu);
  assert.equal(await digest(w),info.initial,'Opening ocean differs');
  const track = observeTrial(w,item,mode,film,motorSeed,info);
  const last = item.sight.tick + info.ticks - 1;
  let r;
  try {
    while (w.tick < last) {
      track.before();
      await advance(w,gpu);
      track.after();
    }
    r = track.finish();
  } finally { track.close(); }
  if (mode === 'organic' && motorSeed === w.seed) {
    while (w.tick < info.until) await advance(w,gpu);
    assert.equal(await digest(w),info.end,'Observation changed the world');
  }
  return r;
}

export async function firstSight({source,gpu=false,history=240,search=60,ticks=120,limit=Number.MAX_SAFE_INTEGER,
  only,film=false,expect,screen=false,draws=1,diet='any',retinal=false,visualReceipt=false}, report) {
  check(draws);
  assert.ok(draws <= 2**32, 'Requested repeated exploration keys');
  const options = {gpu,maxScale:MAX_HEADLESS_SCALE};
  const w = await readWorld(source,undefined,options);
  let study;
  try { study = await recruit(w,{history,search,ticks,limit,gpu,expect,diet,retinal,visualReceipt}); }
  finally { w.dispose(); }
  const {info,cohort,blocks} = study;
  if (only !== undefined) assert.ok(cohort.some(s=>s.id===only),'Outside the cohort');
  if (only === undefined || screen) report(info);
  if (screen) return;
  const {seed,scale,rules,width,height,earlyTick} = info;
  for (const item of cohort) for (let i=0; i<draws; i++) {
    if (only !== undefined && only !== item.id) break;
    const motorSeed = i ? (seed + Math.imul(i,0x9e3779b9)) >>> 0 : seed;
    const arms = {};
    for (const mode of treatments(info)) {
      const branch = await loadFrames(ReadableStream.from(blocks),undefined,options);
      try {
        const r = arms[mode] = await followSight(branch,item,info,mode,{gpu,film,motorSeed});
        assert.deepEqual(r.firstChoice?.noise,arms.organic.firstChoice?.noise,'Unmatched opening draw');
        if (visualReceipt) {
          // Every fixed matrix comes from this exact decision. The organic
          // run compares the entire policy to an earlier snapshot instead.
          if (mode!=='organic') for (const field of ['coefficients','changed','receivedNonzero','temporalUpdates'])
            assert.equal(r.policy[field],arms.adult.policy[field]);
        } else {
          assert.equal(r.policy.changed,arms.organic.policy.changed);
          assert.equal(r.policy.updates,arms.organic.policy.updates);
        }
      } finally { branch.dispose(); }
    }
    assert.deepEqual(arms.organic.firstChoice,(visualReceipt?arms.adult:arms.late).firstChoice);
    if (retinal) {
      // A genuine two-frame treatment cannot affect the opening choice.
      for (const mode of ['muted','inverted','lateMuted'])
        assert.deepEqual(arms[mode].firstChoice,arms.organic.firstChoice);
      assert.deepEqual(arms.early.firstChoice,arms.earlyMuted.firstChoice);
      for (const [a,b] of [['organic','muted'],['organic','inverted'],['late','lateMuted'],['early','earlyMuted']])
        assert.deepEqual(arms[a].retina.first,arms[b].retina.first,'Different first motion');
    } else if (!visualReceipt) assert.deepEqual(arms.hidden.firstChoice,arms.lateHidden.firstChoice);
    report({seed,scale,rules,width,height,id:item.id,earlyTick,diet,...(retinal && {retinal}),...(visualReceipt && {visualReceipt}),motorSeed,sight:item.sight,arms});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const number = ['history','search','ticks','limit','id','draws'];
  const {values:v} = parseArgs({options:Object.fromEntries([
    ...['resume','expect','diet',...number].map(k=>[k,{type:'string'}]),
    ...['native-gpu','screen','film','retinal','visual-receipt','help'].map(k=>[k,{type:'boolean'}]),
  ])});
  if (!v.resume || v.help) {
    console.error('node scripts/first-sight.mjs --resume WORLD.ngz [--native-gpu] [--history 240 --search 60 --ticks 120] [--diet any|majority|exclusive|no-solar] [--limit N | --id ID] [--draws N] [--retinal] [--screen] [--film] [--expect END_DIGEST]');
    console.error('JSONL with enrollment first, then one row per animal per draw. --id selects one animal. --draws N includes the original then N−1 paired exploration keys. --film includes poses for the default show-first-sight.mjs exhibit.');
    console.error('--retinal (R124+) instead tests organic, muted and inverted motion online, then late vs early frozen weights with or without motion. Only consecutive views of the same enrolled particle by the same eye are changed. The retina counters measure pre-treatment samples, strong at magnitude ≥.05.');
    console.error('--visual-receipt compares current and received visual history connections with the chosen particle visible or hidden. Enroll ages 600 and up with recorded weights and only visual history channels.');
    if (!v.help) process.exitCode = 1;
  } else {
    const o = {};
    for(const k of number) if (v[k] !== undefined) o[k==='id'?'only':k] = Number(v[k]);
    await firstSight({ ...o,source:v.resume,expect:v.expect,screen:v.screen,film:v.film,diet:v.diet,retinal:v.retinal,visualReceipt:v['visual-receipt'],
      gpu:v['native-gpu'] ? await nativeFlowProvider() : false }, r=>console.log(JSON.stringify(r)));
  }
}
