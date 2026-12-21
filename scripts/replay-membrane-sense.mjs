#!/usr/bin/env node
// One undisturbed continuation, one observed control, then a separate full
// world per animal. Only the focal controller loses spatial contrast.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { MEMBRANE_LABEL, MEMBRANE_SENSE_RULES, MEMBRANE_SLOT, membraneResponse } from '../sim-server/public/full-sim/js/classes/membraneSense.mjs';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { localPower } from '../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { depthBand } from './audit-depth.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { admission } from './replay-learning.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const tile = (f, p) => f.IX(Math.floor(p.x / f.scaleX), Math.floor(p.y / f.scaleY));
const location = (w, b) => w.state.depthField[tile(w.fluid, b.observation.path)];
const mean = (sum, n) => n ? sum / n : null;

function reading(w, b, p) {
  const i = tile(w.fluid, p.pos);
  return membraneResponse(b.surfaceGenes, b.tunedDepth, w.state.depthField[i], w.state.nutrientField[i]);
}

// Retain a positive opportunity for contrast at enrollment. No condition
// on subsequent decisions, propulsion, survival, meals or residence.
export function enrollMembrane(w, limit = 4) {
  assert.ok(w.rules >= MEMBRANE_SENSE_RULES, 'Requires rules with membrane sensing');
  assert.ok(Number.isSafeInteger(limit) && limit > 0, 'Invalid sample limit');
  const candidates = [];
  for (const b of w.population) {
    const nd = b.brain?.brainNode?.neuronData;
    if (!nd?.weightsHH || !nd.policyLayout?.outputs.some(p => /\/(JET|SWIMMER)\/0$/.test(p))) continue;
    const eating = b.energyGainedFromEating, prey = b.energyGainedFromPredation, light = b.energyGainedFromPhotosynthesis;
    const depth = location(w, b), band = depthBand(depth);
    if (!(eating + prey > light) || band === 'shelf') continue;
    const sites = b.massPoints.filter(p => p.nodeType !== N.EYE).map(p => reading(w, b, p));
    const span = Math.max(...sites) - Math.min(...sites);
    if (sites.length < 2 || !(span > 0)) continue;
    candidates.push({ id: b.id, depth, band, eating, prey, light, sites: sites.length, span,
      age: b.absoluteAgeTicks, reserve: b.creatureEnergy, updates: b.observation.experience.updates });
  }
  candidates.sort((a,b) => (b.band === 'offshore') - (a.band === 'offshore') || b.span - a.span || a.id - b.id);
  return { eligible: candidates.length, offshore: candidates.filter(b => b.band === 'offshore').length,
    selected: candidates.slice(0, limit) };
}

// Called after settlement, before the forward pass. The modified row is
// also the animal's pending observation for learning. No shuffling, no
// changes to the separate nutrient-at-brain input, no sensor memory reset.
export function membraneSample(w, b, input, equalize) {
  const layout = b.brain.brainNode.neuronData.policyLayout.inputs;
  const start = input.length - b.massPoints.length * ORGAN_INPUTS + MEMBRANE_SLOT;
  assert.ok(start > 8 && layout.length === input.length);
  let min = Infinity, max = -Infinity, sum = 0, n = 0;
  for (const [i,p] of b.massPoints.entries()) {
    if (p.nodeType === N.EYE) continue;
    const j = start + i * ORGAN_INPUTS, v = input[j];
    assert.ok(layout[j].endsWith('/' + MEMBRANE_LABEL));
    assert.equal(v, reading(w, b, p) * localPower(p), 'Wrong membrane input or tile');
    min = Math.min(min, v);
    max = Math.max(max, v);
    sum += v;
    n++;
  }
  assert.ok(n, 'A living controller must have a non-eye site');
  const value = min === max ? min : sum / n;
  if (equalize && max > min) {
    for (const [i,p] of b.massPoints.entries()) {
      if (p.nodeType !== N.EYE) input[start + i * ORGAN_INPUTS] = value;
    }
  }
  return { sites: n, mean: value, span: max - min, brain: input[8] };
}

function sampleMotors(w, b, nd) {
  const outputs = nd.policyLayout.outputs, keys = motorKeys(outputs);
  return nd.currentFrameActionDetails.map(action => {
    const i = action.outputIndex / 2, port = outputs[action.outputIndex];
    const z = motorNoise(w.seed, b.id, b.absoluteAgeTicks, keys[i]);
    assert.equal(z * action.stdDev + action.mean, action.sampledAction, 'Unexpected exploration draw');
    const draw = { port, z };
    // Compare the decoded vector in the issuing body's axes. Changing the
    // angle of an idle motor is physically silent.
    if (/\/(SWIMMER|JET)\/0$/.test(port)) {
      draw.x = nd.commandFeedback[i];
      draw.y = nd.commandFeedback[i+1];
    }
    return draw;
  });
}

function totals(b) {
  const seeds = b.observation.seedIntake ?? 0;
  return { loose: b.energyGainedFromEating - seeds, seeds, prey: b.energyGainedFromPredation,
    light: b.energyGainedFromPhotosynthesis, transfer: b.energyTransferredToOffspring ?? 0,
    basal: b.energyCostFromBaseNodes, sensing: b.energyCostFromNeuronNodes + b.energyCostFromEyeNodes,
    motion: b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes +
      (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    path: b.observation.path.length, updates: b.observation.experience.updates };
}

function observe(w, ids, equalize) {
  const records = new Map();
  for (const id of ids) {
    const body = w.living.get(id);
    assert.ok(body, 'Missing subject');
    records.set(id, { body, opening: totals(body), frames: [], children: [], death: null, taken: 0 });
  }
  const active = b => records.get(b.id)?.current;
  const hooks = {
    observeFood: {
      sight() {}, bite() {},
      decision(brain, input) {
        const b = brain.softBody, f = active(b);
        if (!f) return;
        assert.ok(!f.sample);
        f.sample = membraneSample(w, b, input, equalize);
        return () => { f.draws = sampleMotors(w, b, brain.brainNode.neuronData); };
      },
    },
    quoteMaintenance(b, p, depth, pricingNutrient, price) {
      const f = active(b);
      if (!f) return;
      // Read raw concentration at billing, before competition settles.
      f.nutrient += b.nutrientField[tile(w.fluid, p.pos)];
      f.price += price;
      f.cells++;
    },
    observeRecycling(b, p, trait, before, after, dt, reused, price, charged, raw, supplied) {
      const f = active(b);
      if (!f) return;
      f.fresh += dt*(1-reused);
      f.delivered += dt*(1-reused)*supplied;
      f.bills++;
    },
    observeExchange(a, prey, amount) {
      const r = records.get(prey.id);
      if (r) r.taken += amount;
    },
  };
  const grid = w.state.spatialGrid, names = Object.keys(hooks);
  assert.ok(names.every(k => !(k in grid)), 'Use a dedicated replay world');
  for (const name of names) Object.defineProperty(grid, name, { configurable: true, value: hooks[name] });
  return {
    records,
    before() {
      for (const r of records.values()) if (r.death === null) {
        const b = r.body, { x, y } = b.observation.path;
        r.current = { tick: w.tick+1, x, y, depth: location(w,b), reserve: b.creatureEnergy,
          draws: [], cells: 0, bills: 0, nutrient: 0, price: 0, fresh: 0, delivered: 0 };
      }
    },
    after(births) {
      for (const [id,r] of records) if (r.current) {
        const f = r.current;
        assert.equal(f.cells, f.bills, 'Missing cell settlement');
        if (!w.living.has(id)) r.death = w.tick;
        else f.endReserve = r.body.creatureEnergy;
        r.frames.push(f);
        r.current = null;
      }
      if (births !== w.births) for (const c of w.population) if (c.observation.tick === w.tick) {
        for (const id of new Set([c.parentBodyId, c.pollenParentId])) {
          const r = records.get(id);
          if (r) r.children.push(admission(c, id, w.tick));
        }
      }
    },
    stop() { for (const name of names) delete grid[name]; },
  };
}

function outcome(w, r) {
  const { body: b, death, frames, children, taken } = r;
  const totalsSince = totals(b);
  for (const k of Object.keys(totalsSince)) totalsSince[k] -= r.opening[k];
  const activity = { decisions: 0, contrast: 0, meanSpan: 0, freshThrust: 0, activeThrust: 0 };
  let offshore = 0, firstShelf = null, delivered = 0, fresh = 0;
  for (const f of frames) {
    if (f.sample) {
      activity.decisions++;
      activity.meanSpan += f.sample.span;
      if (f.sample.span > 0) activity.contrast++;
    }
    for (const d of f.draws) if (d.x !== undefined) {
      activity.freshThrust++;
      if (d.x || d.y) activity.activeThrust++;
    }
    if (f.depth >= .82) offshore++;
    if (f.depth <= .45) firstShelf ??= f.tick - 1;
    fresh += f.fresh;
    delivered += f.delivered;
  }
  activity.meanSpan = mean(activity.meanSpan, activity.decisions);
  for (const c of children) c.aliveAtEnd = w.living.has(c.id);
  return { death, cause: death === null ? null : b.unstableReason ?? 'unknown', followed: frames.length,
    endReserve: death === null ? b.creatureEnergy : null, endDepth: death === null ? location(w,b) : null,
    offshore, firstShelf, activity, ...totalsSince, fresh, delivered, taken, children };
}

function compare(w, a, b) {
  const match = { draws: 0, unmatchedDraws: 0, thrust: 0, changed: 0, over05: 0, peak: 0,
    firstContrast: null, firstThrustChange: null, firstSeparation: null };
  const through = [], stop = Math.min(a.length,b.length);
  let billed = 0, ordinaryN = 0, equalizedN = 0, ordinaryPrice = 0, equalizedPrice = 0;
  for (let i = 0; i < stop; i++) {
    const x = a[i], y = b[i];
    assert.equal(x.tick, y.tick);
    if (match.firstContrast === null) {
      assert.deepEqual(x.sample, y.sample);
      assert.deepEqual([x.x,x.y,x.reserve], [y.x,y.y,y.reserve]);
      if (x.sample?.span > 0) match.firstContrast = x.tick;
    }
    const separation = Math.hypot(wrapDelta(x.x-y.x,w.width), wrapDelta(x.y-y.y,w.height));
    if (separation > 0) match.firstSeparation ??= x.tick - 1;
    let common = 0;
    for (const d of x.draws) {
      const other = y.draws.find(e => e.port === d.port);
      if (!other) continue;
      assert.equal(d.z, other.z, 'Unmatched motor noise on a common port');
      common++;
      if (d.x === undefined) continue;
      const shift = Math.hypot(d.x - other.x, d.y - other.y);
      match.thrust++;
      if (shift > 0) {
        match.changed++;
        match.firstThrustChange ??= x.tick;
      }
      if (shift >= .05) match.over05++;
      match.peak = Math.max(match.peak, shift);
    }
    match.draws += common;
    match.unmatchedDraws += x.draws.length + y.draws.length - 2*common;
    if (x.cells && y.cells) {
      billed++;
      ordinaryN += x.nutrient/x.cells;
      equalizedN += y.nutrient/y.cells;
      ordinaryPrice += x.price/x.cells;
      equalizedPrice += y.price/y.cells;
    }
    if (i+1 === 120 || i+1 === 600 || i+1 === stop) {
      through.push({ ticks: i+1, billed, ordinaryN: mean(ordinaryN,billed), equalizedN: mean(equalizedN,billed),
        ordinaryPrice: mean(ordinaryPrice,billed), equalizedPrice: mean(equalizedPrice,billed),
        ordinaryReserve: x.endReserve ?? null, equalizedReserve: y.endReserve ?? null, openingSeparation: separation });
    }
  }
  return { ...match, through };
}

async function continuation(w, until, ids, equalize) {
  const observer = observe(w, ids, equalize);
  try {
    while (w.tick < until) {
      observer.before();
      const births = w.births;
      await advance(w, !!w.fluid.solver);
      observer.after(births);
    }
  } finally { observer.stop(); }
  const rows = new Map();
  for (const [id,r] of observer.records) rows.set(id, { arm: outcome(w,r), frames: r.frames });
  return rows;
}

export async function replayMembraneSense({ source, ticks = 1200, limit = 4, gpu = false, expect, onReference }) {
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0, 'Invalid horizon');
  const open = () => readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  const reference = await open();
  const report = { seed: reference.seed, rules: reference.rules, scale: reference.scale,
    start: reference.tick, until: reference.tick + ticks, limit, subjects: [] };
  try {
    assert.equal(!!reference.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    assert.ok(Number.isSafeInteger(report.until), 'Invalid end tick');
    report.cohort = enrollMembrane(reference, limit);
    report.initial = await digest(reference);
    while (reference.tick < report.until) await advance(reference, !!gpu);
    report.reference = await digest(reference);
    if (expect) assert.equal(report.reference, expect, 'Unexpected reference digest');
    onReference?.(report.until, report.reference);
  } finally { reference.dispose(); }
  const ids = report.cohort.selected.map(s => s.id);
  async function branch(selected, equalize) {
    const w = await open();
    try {
      assert.equal(await digest(w), report.initial, 'Opening checkpoint changed');
      const rows = await continuation(w, report.until, selected, equalize);
      const end = await digest(w);
      if (!equalize) {
        assert.equal(end, report.reference, 'The observer changed ordinary play');
        report.observed = end;
        return rows;
      }
      const id = selected[0], actual = ordinary.get(id), flat = rows.get(id);
      report.subjects.push({ id, ordinary: actual.arm, equalized: flat.arm,
        paired: compare(w, actual.frames, flat.frames), end });
    } finally { w.dispose(); }
  }
  const ordinary = await branch(ids, false);
  for (const id of ids) await branch([id], true);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'ticks', 'limit', 'expect'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume) {
    console.error('node scripts/replay-membrane-sense.mjs --resume WORLD.ngz [--ticks 1200] [--limit 4] [--native-gpu] [--expect END_DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    const result = await replayMembraneSense({ source: v.resume, ticks: Number(v.ticks ?? 1200),
      onReference: (tick, hash) => console.error('Untreated', tick, hash),
      limit: Number(v.limit ?? 4), expect: v.expect, gpu: v['native-gpu'] ? await nativeFlowProvider() : false });
    console.log(JSON.stringify(result));
  }
}
