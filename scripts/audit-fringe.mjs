// Compare frozen forecasts on the same outcomes. No observer can change a
// sensory column, issue an action, or write a shadow result into the world.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { FRINGE_RULES, fringeSignal } from '../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { initialFringe, fitFringe, predictFringe } from '../sim-server/public/full-sim/js/classes/fringeForecast.mjs';
import { blendForecast } from '../sim-server/public/full-sim/js/classes/expectation.mjs';
import { CHANGE_RULES, CHANGE_SLOT } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { MAX_HEADLESS_SCALE, createBasin } from '../sim-server/public/observatory/world.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

// Old worlds permit fitting several alternative one-input models in
// parallel without changing the policy that generated the observations.
function candidates(body, input, grid) {
  let i = input.length - body.massPoints.length * ORGAN_INPUTS;
  let contact = 0, fringe = 0, previousTouch = 0, eye = 0, rise = 0;
  for (const p of body.massPoints) {
    if (p.nodeType === N.EATER) {
      const h = fringeSignal(p, .5, grid, config);
      if (h === 1) contact = 1;
      fringe = Math.max(fringe, h);
      previousTouch = Math.max(previousTouch, input[i+6]);
      rise = Math.max(rise, input[i+CHANGE_SLOT]);
    }
    if (p.nodeType === N.EYE) eye = Math.max(eye, input[i+15]);
    i += ORGAN_INPUTS;
  }
  return [contact, fringe, previousTouch, eye, rise];
}

export async function auditFringe(w, { warmup=0, ticks, expect }) {
  assert.ok(w.rules >= CHANGE_RULES && [warmup,ticks,w.tick+warmup+ticks].every(Number.isSafeInteger) &&
    warmup >= 0 && ticks > 0, 'Check simulation rules and duration');
  const grid = w.state.spatialGrid, start = w.tick, first = start + warmup + 1;
  assert.ok(!('observeFood' in grid), 'Start with a dedicated world');
  const live = w.rules >= FRINGE_RULES, pending = new WeakMap();
  const names = live ? ['history','fringe','weightedHistory','weightedFringe'] :
    ['history','contact','halfRadius','previousTouch','eye','rise'];
  const metrics = {};
  function add(key, reward, predicted) {
    const t = metrics[key] ??= { n:0, abs:predicted.map(()=>0), squares:predicted.map(()=>0) };
    t.n++;
    for (let i=0; i<predicted.length; i++) {
      const error = reward - predicted[i];
      assert.ok(Number.isFinite(error));
      t.abs[i] += Math.abs(error);
      t.squares[i] += error*error;
    }
  }
  const observer = {
    sight() {},
    bite(body, _mouth, _food, amount) {
      const a = pending.get(body.brain?.brainNode?.neuronData);
      if (a?.tick === w.tick) a.paid += amount;
    },
    decision(brain, input) {
      const b = brain.softBody, nd = brain.brainNode.neuronData, e = nd.expectation;
      if (!e || !nd.outputVectorSize) return;
      const prior = pending.get(nd);
      if (prior?.tick === w.tick-1 && prior.count === e.count-1) {
        const { pred, paid, tick } = prior, y = nd.lastReward;
        assert.equal(pred[live ? 1 : 0], e.last, 'Previously issued forecast changed');
        if (live && e.fringe.signal)
          assert.ok(Math.abs(e.fringe.recent.paid-paid) < 1e-7, 'Loose receipt differs from feeding events');
        if (tick >= first) {
          add('all', y, pred);
          add(nd.currentFrameActionDetails.length ? 'fresh' : 'held', y, pred);
          if (paid > 10) add('meal', y, pred);
          if (!paid) add('noMeal', y, pred);
          if (prior.room === 0) add('full', y, pred);
          if (live && e.fringe.signal) add(e.fringe.signal === 1 ? 'touch' : 'near', y, pred);
        }
        // Fit only after scoring this example. The brain object, and
        // therefore all private fits, can be replaced during a lifetime.
        if (!live) prior.fits.forEach((fit,j) =>
          fitFringe(fit, prior.x[j], prior.room, y-pred[j+1]));
      }
      const row = { tick:w.tick, count:e.count, room:e.room, paid:0 };
      if (live) {
        const mix = estimate => blendForecast(nd.pendingForecast, estimate, b.temporalGene.anticipation);
        row.pred = [e.fringe.ordinary,e.pending,mix(e.fringe.ordinary),mix(e.pending)];
      } else {
        row.x = candidates(b, input, grid);
        row.fits = prior?.fits ?? row.x.map(() => initialFringe(.5));
        row.pred = [e.pending, ...row.fits.map((f,j) => predictFringe(f, e.pending, e.room, row.x[j]))];
      }
      pending.set(nd,row);
    },
  };
  Object.defineProperty(grid, 'observeFood', { configurable:true, value:observer });
  try {
    // The last reported choice needs one more tick to settle.
    while (w.tick < first+ticks) await advance(w, !!w.fluid.solver);
  } finally { delete grid.observeFood; }
  const end = await digest(w);
  if (expect) assert.equal(end, expect, 'Observed world diverged');
  return { seed:w.seed, scale:w.scale, rules:w.rules, start, first, last:w.tick-1, until:w.tick, names, metrics, end };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values:v } = parseArgs({ options:{
    ...Object.fromEntries(['resume','rules','scale','seed','ticks','warmup','expect'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'}, help:{type:'boolean'},
  } });
  if (v.help || (!v.resume && !v.seed)) {
    console.log('node scripts/audit-fringe.mjs (--seed 4517 [--scale 8 --rules 134] | --resume WORLD.ngz) [--warmup 2400 --ticks 1800 --native-gpu --expect END_DIGEST]');
    if (!v.help) process.exitCode=1;
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    if (v.resume && (v.seed || v.scale || v.rules)) throw Error('The save defines the seed, size and rules.');
    const w = v.resume ? await readWorld(v.resume, undefined, { gpu, maxScale:MAX_HEADLESS_SCALE }) :
      await createBasin({ seed:Number(v.seed), scale:Number(v.scale ?? 8), rules:Number(v.rules ?? CHANGE_RULES),
        habitat:'archipelago', gpu });
    try {
      assert.equal(!!gpu, !!w.fluid.solver, 'Match the solver to the save');
      console.log(JSON.stringify(await auditFringe(w, { ticks:Number(v.ticks ?? 1800),
        warmup:Number(v.warmup ?? (v.resume ? 0 : 2400)), expect:v.expect })));
    } finally { w.dispose(); }
  }
}
