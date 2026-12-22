// Run each comparison in a fresh process. Redirect stdout to a JSONL file.
// node scripts/audit-food-light.mjs --rules 102 --scale 4 --seed 1321 --ticks 3600 --native-gpu
// Omit --native-gpu for CPU. Add --boxes for the per-box data behind each interval.
// Start-of-step centers locate body income, exposure and deaths. Birthplaces and
// current residence use the admission and final centers. All four may differ.
// Shelf conditions are sampled at the end of each 12-tick block (also the last
// partial block), weighted by block duration, and classified once per interval.
// Box origins are upper left. The last row is clipped to the world. Assign
// field cells by center and normalize particle counts per 10,000 shelf units.
// Only boxes with at least half shelf cells enter the equally weighted
// distributions and correlations. Shallow occupants of other boxes are
// "coast", while any center deeper than the cutoff is "deep" regardless of box.
// The light measure includes local reef shadows, before cell-specific efficiency.
// "Visible" includes detritus. Partially eaten particles still count once.
// Eating includes detritus and seed gains. Photosynthesis is gross before clipping.
// This describes co-occurrence. Grazers can themselves lower particle density.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { effectiveLight } from '../sim-server/public/observatory/epochs.mjs';
import { incidentLight } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const pitch = 100;
const defaults = { sample: 12, maxDepth: 0.45, lightCut: 0.5, foodCut: 10 };
const groups = ['dimRich', 'dimPoor', 'brightRich', 'brightPoor', 'coast', 'deep'];
const counters = () => ({
  residents: 0, bodyTicks: 0, direct: 0, germinated: 0, deaths: 0,
  photosynthesis: 0, eating: 0, predation: 0, seedsWithinEating: 0,
});

function distribution(boxes, key) {
  const a = boxes.map(b => b[key]).sort((x, y) => x - y);
  if (!a.length) return null;
  const q = p => a[Math.floor((a.length - 1) * p)];
  return { mean: a.reduce((s, v) => s + v, 0) / a.length, p10: q(.1), median: q(.5), p90: q(.9) };
}

function contrast(boxes, key) {
  const light = distribution(boxes, 'light'), food = distribution(boxes, key);
  if (!food) return null;
  let xy = 0, xx = 0, yy = 0;
  for (const b of boxes) {
    const x = b.light - light.mean, y = b[key] - food.mean;
    xy += x * y;
    xx += x * x;
    yy += y * y;
  }
  return { ...food, rWithLight: xx && yy ? xy / Math.sqrt(xx * yy) : null };
}

// Independent ledger. On removal the engine transfers lifetime intake into
// global counters. These totals only check the locally assigned increments.
function cumulative(w) {
  const { photosynthesis, eating, predation } = w.state.globalEnergyGains;
  const c = { photosynthesis, eating, predation, seedsWithinEating: w.dispersal.stats.seedIntake ?? 0,
    direct: w.births - w.dispersal.stats.germinated, germinated: w.dispersal.stats.germinated, deaths: w.deaths };
  for (const b of w.population) {
    c.photosynthesis += b.energyGainedFromPhotosynthesis;
    c.eating += b.energyGainedFromEating;
    c.predation += b.energyGainedFromPredation;
  }
  return c;
}

export function foodLightAudit(w, options = {}) {
  const { sample, maxDepth, lightCut, foodCut } = { ...defaults, ...options };
  const { width, height, fluid, state } = w;
  const nx = Math.ceil(width / pitch), ny = Math.ceil(height / pitch);
  const { size, scaleX, scaleY } = fluid;
  const area = scaleX * scaleY;
  const index = (x, y) => Math.floor(y / pitch) * nx + Math.floor(x / pitch);
  const cell = (x, y) => fluid.IX(Math.floor(x / scaleX), Math.floor(y / scaleY));
  const bins = Array.from({ length: nx * ny }, (_, i) => ({
    x: i % nx * pitch, y: Math.floor(i / nx) * pitch, cells: 0,
  }));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
    bins[index((x + .5) * scaleX, (y + .5) * scaleY)].cells++;

  let start, lastSample, samples, before, deep;
  function reset() {
    start = lastSample = w.tick;
    samples = 0;
    before = cumulative(w);
    deep = counters();
    for (const b of bins) Object.assign(b, { shelf: 0, light: 0, plankton: 0, detritus: 0, counts: counters() });
  }
  reset();

  function measure() {
    const dt = w.tick - lastSample || 1;
    const sky = effectiveLight(w);
    lastSample = w.tick;
    samples++;
    for (let j = 0; j < size; j++) {
      const y = (j + .5) * scaleY;
      for (let k = 0; k < size; k++) {
        const i = fluid.IX(k, j);
        if (state.depthField[i] > maxDepth) continue;
        const x = (k + .5) * scaleX, b = bins[index(x, y)];
        b.shelf += dt;
        b.light += dt * incidentLight(fluid, state.lightField[i], x, y) * sky;
      }
    }
    let particles = 0, plankton = 0;
    for (const p of state.particles) {
      if (!(p.life > 0) || p.isEaten) continue;
      particles++;
      const loose = p.detritusEnergy === undefined;
      if (loose) plankton++;
      const { x, y } = p.pos;
      if (state.depthField[cell(x, y)] > maxDepth) continue;
      const b = bins[index(x, y)];
      if (loose) b.plankton += dt;
      else b.detritus += dt;
    }
    return { particles, plankton, detritus: particles - plankton };
  }

  // R99+ records a canonical center after reef motion, even on ticks between
  // compact path samples. Keep one record per living body through its last tick.
  function location(b) {
    const { x, y } = b.observation.path;
    return state.depthField[cell(x, y)] <= maxDepth ? index(x, y) : -1;
  }
  const at = i => i < 0 ? deep : bins[i].counts;
  const records = new Map();
  function admit(b) {
    const box = location(b);
    if (w.tick > start) at(box)[b.pollenParentId == null ? 'direct' : 'germinated']++;
    records.set(b, { box, light: b.energyGainedFromPhotosynthesis, eating: b.energyGainedFromEating,
      prey: b.energyGainedFromPredation, seeds: b.observation.seedIntake ?? 0 });
  }
  for (const b of w.population) admit(b);
  let last = start, particles;
  function observe() {
    if (w.tick !== last + 1) throw new Error('Observe every completed tick exactly once.');
    last = w.tick;
    for (const [b, r] of records) {
      const c = at(r.box);
      c.bodyTicks++;
      c.photosynthesis += b.energyGainedFromPhotosynthesis - r.light;
      c.eating += b.energyGainedFromEating - r.eating;
      c.predation += b.energyGainedFromPredation - r.prey;
      c.seedsWithinEating += (b.observation.seedIntake ?? 0) - r.seeds;
      if (!w.living.has(b.id)) {
        c.deaths++;
        records.delete(b);
        continue;
      }
      r.light = b.energyGainedFromPhotosynthesis;
      r.eating = b.energyGainedFromEating;
      r.prey = b.energyGainedFromPredation;
      r.seeds = b.observation.seedIntake ?? 0;
      r.box = location(b);
    }
    for (const b of w.population) if (b.observation.tick === w.tick) admit(b);
    if (w.tick - lastSample === sample) particles = measure();
  }

  function report() {
    if (last !== w.tick) throw new Error('Missing final observation.');
    if (!samples || lastSample !== w.tick) particles = measure();
    for (const r of records.values()) at(r.box).residents++;
    const byHabitat = Object.fromEntries(groups.map(k => [k, { boxes: 0, ...counters() }]));
    const total = counters();
    const keys = Object.keys(total);
    function add(group, row) {
      for (const k of keys) {
        total[k] += row[k];
        byHabitat[group][k] += row[k];
      }
    }
    add('deep', deep);
    const shelf = [];
    for (const b of bins) {
      const share = b.shelf / (b.cells * Math.max(1, w.tick - start));
      if (share < .5) {
        if (b.shelf) byHabitat.coast.boxes++;
        add('coast', b.counts);
        continue;
      }
      const density = 1e4 / (b.shelf * area);
      const light = b.light / b.shelf, plankton = b.plankton * density;
      const group = (light < lightCut ? 'dim' : 'bright') + (plankton >= foodCut ? 'Rich' : 'Poor');
      byHabitat[group].boxes++;
      add(group, b.counts);
      shelf.push({ x: b.x, y: b.y, share, light, plankton, visible: (b.plankton + b.detritus) * density,
        group, ...b.counts });
    }
    const after = cumulative(w);
    for (const k of Object.keys(after)) {
      const delta = after[k] - before[k];
      if (!(Math.abs(total[k] - delta) <= 1e-8 * Math.max(1, Math.abs(delta))))
        throw new Error(`Unreconciled ${k} at t${w.tick}: ${total[k]} vs ${delta}`);
    }
    if (total.residents !== w.population.length) throw new Error('Unreconciled population');
    const row = { start, tick: w.tick, samples, population: w.population.length, ...particles, total,
      shelf: { boxes: shelf.length, light: distribution(shelf, 'light'),
        plankton: contrast(shelf, 'plankton'), visible: contrast(shelf, 'visible') },
      byHabitat, ...(options.boxes && { boxes: shelf }) };
    reset();
    return row;
  }
  return { observe, report };
}

async function main() {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['rules', 'scale', 'seed', 'ticks', 'every', 'sample', 'max-depth', 'food-cut', 'light-cut']
      .map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, boxes: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log(`node scripts/audit-food-light.mjs [--rules ${CURRENT_RULES}] [--scale 4] [--seed 1321]
  [--ticks 3600] [--every 600] [--sample 12] [--native-gpu] [--boxes]
  [--max-depth 0.45] [--light-cut 0.5] [--food-cut 10]
Report Archipelago snapshots and gross interval gains as JSONL.
Dim means light below the cut. Rich means at least the food cut in
non-detritus particles per 10,000 shelf units. --boxes adds each shelf box.`);
    return;
  }
  const rules = Number(v.rules ?? CURRENT_RULES), seed = Number(v.seed ?? 1321), scale = Number(v.scale ?? 4);
  const ticks = Number(v.ticks ?? 3600), every = Number(v.every ?? 600), sample = Number(v.sample ?? defaults.sample);
  const maxDepth = Number(v['max-depth'] ?? defaults.maxDepth), lightCut = Number(v['light-cut'] ?? defaults.lightCut);
  const foodCut = Number(v['food-cut'] ?? defaults.foodCut);
  if (![rules, scale, ticks, every, sample].every(x => Number.isSafeInteger(x) && x > 0) ||
      !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || rules < 99 ||
      ![lightCut, maxDepth].every(x => x >= 0 && x <= 1) || !Number.isFinite(foodCut) || foodCut < 0)
    throw new Error('Expected rules >=99, positive integer sizes and durations, uint32 seed and valid cuts.');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await createBasin({ seed, scale, rules, habitat: 'archipelago', gpu });
  try {
    const audit = foodLightAudit(w, { sample, maxDepth, lightCut, foodCut, boxes: v.boxes });
    const describe = { seed, scale, rules, habitat: w.habitat, backend: gpu ? 'native-gpu' : 'cpu',
      ticks, every, sample, pitch, maxDepth, lightCut, foodCut };
    console.log(JSON.stringify({ ...describe, ...audit.report() }));
    let engineMs = 0, windowStart = performance.now();
    while (w.tick < ticks) {
      if (gpu && !w.fluid.solver) throw w.fluid.failure ?? new Error('Lost native GPU');
      const t = performance.now();
      w.step();
      if (gpu) await w.fluid.settled();
      engineMs += performance.now() - t;
      audit.observe();
      if (w.tick % every && w.tick < ticks) continue;
      const row = audit.report(), elapsedMs = performance.now() - windowStart;
      const duration = row.tick - row.start;
      console.log(JSON.stringify({ ...describe, ...row, engineMs, auditMs: elapsedMs - engineMs,
        msPerStep: engineMs / duration, stepsPerSecond: duration * 1000 / elapsedMs }));
      engineMs = 0;
      windowStart = performance.now();
    }
  } finally {
    w.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
