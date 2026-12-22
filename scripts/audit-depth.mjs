// Measure what is available on the bottom and what actually lives there.
// No body is moved or classified by its genome. One unmodified world per run.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { effectiveLight } from '../sim-server/public/observatory/epochs.mjs';
import { FOOD_LIGHT_RULES } from '../sim-server/public/observatory/foodLight.mjs';
import { rootingLight } from '../sim-server/public/observatory/seedTravel.mjs';
import { incidentLight } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { inspectMembrane, MEMBRANE_RULES } from '../sim-server/public/full-sim/js/classes/membrane.mjs';
import { PROVISION_RULES } from '../sim-server/public/full-sim/js/classes/provisions.mjs';
import config from '../sim-server/public/full-sim/js/config.js';

const supported = rules => Number.isInteger(rules) && rules >= FOOD_LIGHT_RULES && rules <= CURRENT_RULES;
const bands = ['shelf', 'slope', 'offshore'];
// Match the shallow sample cut from audit-food-light and the end of the
// R103 plankton source. Neither cut labels an organism or restricts travel.
export const depthBand = z => z <= .45 ? 'shelf' : z < .82 ? 'slope' : 'offshore';
const byBand = make => Object.fromEntries(bands.map(k => [k, make()]));
const index = (f, { x, y }) => f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
const location = (w, b) => depthBand(w.state.depthField[index(w.fluid, b.observation.path)]);

// Snapshot only. Reproduction also needs reserves, time, physical clearance
// and other conditions. A low light requirement is the best case for a seed.
export function depthCensus(w) {
  const { state, fluid } = w;
  const sky = effectiveLight(w);
  const { depthField, lightField, nutrientField } = state;
  const minN = config.REPRO_RESOURCE_MIN_NUTRIENT, minL = rootingLight(0);
  const rows = byBand(() => ({
    cells: 0, meanLight: 0, meanNutrients: 0, birthResources: 0, seedResources: 0,
    residents: 0, plankton: 0, detritus: 0, storedDetritus: 0, seeds: 0,
  }));
  for (let j = 0; j < fluid.size; j++) {
    const y = (j + .5) * fluid.scaleY;
    for (let k = 0; k < fluid.size; k++) {
      const i = fluid.IX(k, j);
      const light = incidentLight(fluid, lightField[i], (k + .5) * fluid.scaleX, y) * sky;
      const n = nutrientField[i], r = rows[depthBand(depthField[i])];
      r.cells++;
      r.meanLight += light;
      r.meanNutrients += n;
      if (n >= minN) {
        r.birthResources++;
        if (light >= minL) r.seedResources++;
      }
    }
  }
  for (const r of Object.values(rows)) {
    r.meanLight = r.cells ? r.meanLight / r.cells : null;
    r.meanNutrients = r.cells ? r.meanNutrients / r.cells : null;
  }
  // The center determines residence. Measure each animal's depth across its
  // living cells, then give each resident equal weight, regardless of size.
  const membranes = w.rules >= MEMBRANE_RULES;
  if (membranes) for (const r of Object.values(rows)) {
    r.membrane = { depth: 0, optimum: 0, tunedDepth: 0, breadth: 0, plasticity: 0, affinity: 0 };
  }
  for (const b of w.population) {
    const r = rows[location(w, b)];
    r.residents++;
    if (!membranes) continue;
    const m = inspectMembrane(b, w.rules, fluid, false);
    assert.ok(m, 'Missing membrane or depth field for a living animal');
    r.membrane.depth += m.depth;
    r.membrane.optimum += m.optimum;
    r.membrane.tunedDepth += m.tuned;
    r.membrane.breadth += m.breadth;
    r.membrane.plasticity += m.plasticity;
    r.membrane.affinity += m.affinity;
  }
  if (membranes) for (const { membrane, residents } of Object.values(rows)) {
    for (const k of Object.keys(membrane)) membrane[k] = residents ? membrane[k] / residents : null;
    membrane.population = residents;
  }
  for (const p of state.particles) {
    if (!(p.life > 0) || p.isEaten) continue;
    const r = rows[depthBand(depthField[index(fluid, p.pos)])];
    if (p.detritusEnergy === undefined) r.plankton++;
    else {
      r.detritus++;
      r.storedDetritus += p.detritusEnergy;
    }
  }
  for (const s of w.dispersal.motes)
    if (s.kind === 'seed' && !s.consumed) rows[depthBand(depthField[index(fluid, s)])].seeds++;
  return { tick: w.tick, minN, minL, rows };
}

// Start-of-step positions locate earnings and death, including a final
// step that removes the body. A birth uses the admitted child's center.
// A spell ends at the first change in band, including a moving seabed.
export function residence(w) {
  const start = w.tick, births = w.births, deaths = w.deaths;
  const rows = byBand(() => ({
    bodyTicks: 0, arrivals: 0, departures: 0, direct: 0, sprouts: 0, deaths: 0,
    light: 0, eating: 0, fromSeeds: 0, predation: 0, longest: 0, longestId: null,
    longestBornHere: 0, longestNewcomer: 0, throughWindow: 0, uninterruptedDirectBirths: 0,
  }));
  // Attribute a receipt to the newborn's band. A parent's center on the
  // previous step can be in another band, even without either body moving.
  // Track every paid child for up to 600 steps, including departures and
  // deaths. The eligibility denominator excludes all late births equally.
  const funded = w.rules >= PROVISION_RULES ? byBand(() => new Set()) : null;
  const cohort = new Map();
  if (funded) for (const row of Object.values(rows)) row.provisions = {
    births: 0, spent: 0, parents: 0, sameBand: 0, uninterrupted: 0,
    observed600: 0, alive600: 0, stayed600: 0, becameDirectParents: 0, localDirectChildren: 0,
  };
  const records = new Map();
  function track(b, entry, band = location(w, b)) {
    records.set(b.id, { body: b, band, entry, ticks: 0, light: b.energyGainedFromPhotosynthesis,
      eating: b.energyGainedFromEating, seeds: b.observation.seedIntake ?? 0, prey: b.energyGainedFromPredation });
  }
  for (const b of w.population) track(b, 'initial');
  let previous = start;
  function observe() {
    assert.equal(w.tick, previous + 1, 'Observe each step once');
    previous = w.tick;
    // Parents observed from their own admission in this band, through the
    // start of this tick. Death or departure on the birth tick still counts.
    const newBodies = [];
    for (const b of w.population) if (!records.has(b.id)) {
      assert.equal(b.observation.tick, w.tick);
      const band = location(w, b), row = rows[band];
      if (b.pollenParentId == null) {
        row.direct++;
        const parent = records.get(b.parentBodyId);
        const local = parent?.entry === 'birth' && parent.band === band;
        if (local) row.uninterruptedDirectBirths++;
        if (funded && b.provisions.fromParent > 0) {
          const stats = row.provisions;
          stats.births++;
          stats.spent += b.provisions.fromParent;
          stats.parents = funded[band].add(b.parentBodyId).size;
          if (parent?.band === band) stats.sameBand++;
          if (local) stats.uninterrupted++;
          cohort.set(b.id, { stats, born: w.tick, reproduced: false });
        }
        const source = cohort.get(b.parentBodyId);
        if (source) {
          if (!source.reproduced) source.stats.becameDirectParents++;
          source.reproduced = true;
          if (local) source.stats.localDirectChildren++;
        }
      } else row.sprouts++;
      newBodies.push(b);
    }
    for (const r of records.values()) {
      const b = r.body;
      const row = rows[r.band];
      row.bodyTicks++;
      if (++r.ticks > row.longest) {
        row.longest = r.ticks;
        row.longestId = b.id;
      }
      if (r.entry === 'birth') row.longestBornHere = Math.max(row.longestBornHere, r.ticks);
      if (r.entry === 'arrival') row.longestNewcomer = Math.max(row.longestNewcomer, r.ticks);
      row.light += b.energyGainedFromPhotosynthesis - r.light;
      row.eating += b.energyGainedFromEating - r.eating;
      row.fromSeeds += (b.observation.seedIntake ?? 0) - r.seeds;
      row.predation += b.energyGainedFromPredation - r.prey;
      if (!w.living.has(b.id)) {
        row.deaths++;
        records.delete(b.id);
        continue;
      }
      r.light = b.energyGainedFromPhotosynthesis;
      r.eating = b.energyGainedFromEating;
      r.seeds = b.observation.seedIntake ?? 0;
      r.prey = b.energyGainedFromPredation;
      const now = location(w, b);
      if (now === r.band) continue;
      row.departures++;
      rows[now].arrivals++;
      r.band = now;
      r.entry = 'arrival';
      r.ticks = 0;
    }
    for (const b of newBodies) track(b, 'birth');
    for (const [id, c] of cohort) {
      const r = records.get(id);
      if (w.tick === c.born + 600) {
        c.stats.observed600++;
        if (r) c.stats.alive600++;
        if (r?.entry === 'birth') c.stats.stayed600++;
        c.followed = true;
      }
      if (c.followed && !r) cohort.delete(id);
    }
  }
  function finish() {
    assert.equal(previous, w.tick);
    assert.equal(records.size, w.population.length);
    for (const row of Object.values(rows)) row.throughWindow = 0;
    for (const r of records.values()) if (r.entry === 'initial') rows[r.band].throughWindow++;
    assert.equal(bands.reduce((s, k) => s + rows[k].direct + rows[k].sprouts, 0), w.births - births);
    assert.equal(bands.reduce((s, k) => s + rows[k].deaths, 0), w.deaths - deaths);
    return rows;
  }
  return { observe, finish };
}

// Only paid contacts. The chosen point need not be the closest one.
// Fully blocked strikes contribute no predation income.
export function fangContacts() {
  const totals = { transfers: 0, energy: 0, outsideCore: 0, outsideEnergy: 0,
    extraVictims: 0, byTargetType: {} };
  const lastPayment = new WeakMap();
  function record(tick, energy, fang, target, distSq, radii) {
    totals.transfers++;
    totals.energy += energy;
    if (distSq > radii * radii) {
      totals.outsideCore++;
      totals.outsideEnergy += energy;
    }
    // R103 already deduplicates the same victim per fang on this step.
    if (lastPayment.get(fang) === tick) totals.extraVictims++;
    lastPayment.set(fang, tick);
    const type = target.nodeType;
    totals.byTargetType[type] = (totals.byTargetType[type] ?? 0) + 1;
  }
  return { record, totals };
}

// A visit includes the first and last observed centers in the band. Gross
// gains are differences between those samples, omitting both boundary steps.
// Keep only one working record per visit regardless of its duration.
export function offshoreVisits(w, id) {
  const visits = [];
  let visit, initial;
  function sample() {
    const b = w.living.get(id);
    if (!b || location(w, b) !== 'offshore') {
      if (visit) visit.end = b ? 'left' : 'died';
      visit = null;
      return;
    }
    const { x, y, length } = b.observation.path;
    const i = index(w.fluid, { x, y });
    const light = incidentLight(w.fluid, w.state.lightField[i], x, y) * effectiveLight(w);
    if (!visit) {
      initial = { length, light: b.energyGainedFromPhotosynthesis, eating: b.energyGainedFromEating,
        seeds: b.observation.seedIntake ?? 0, prey: b.energyGainedFromPredation,
        transferred: b.energyTransferredToOffspring ?? 0 };
      visit = { firstTick: w.tick, reserveAtEntry: b.creatureEnergy, maxLight: 0, nutrientPasses: 0,
        start: w.tick === start ? 'window' : b.observation.tick === w.tick ? 'born' : 'entered', end: 'window' };
      visits.push(visit);
    }
    visit.lastTick = w.tick;
    visit.samples = w.tick - visit.firstTick + 1;
    visit.maxLight = Math.max(visit.maxLight, light);
    if (w.state.nutrientField[i] >= config.REPRO_RESOURCE_MIN_NUTRIENT) visit.nutrientPasses++;
    visit.reserveAtEnd = b.creatureEnergy;
    visit.distance = length - initial.length;
    visit.photosynthesis = b.energyGainedFromPhotosynthesis - initial.light;
    visit.eating = b.energyGainedFromEating - initial.eating;
    visit.fromSeeds = (b.observation.seedIntake ?? 0) - initial.seeds;
    visit.predation = b.energyGainedFromPredation - initial.prey;
    visit.transferred = (b.energyTransferredToOffspring ?? 0) - initial.transferred;
  }
  const start = w.tick;
  sample();
  return { sample, visits };
}

export async function auditDepth(w, ticks, id) {
  assert.ok(supported(w.rules) && w.habitat === 'archipelago', `Requires an R103–${CURRENT_RULES} Archipelago`);
  assert.ok(Number.isSafeInteger(ticks) && ticks >= 0);
  assert.ok(id == null || (Number.isSafeInteger(id) && id >= 0));
  const gpu = !!w.fluid.solver, before = depthCensus(w), history = residence(w);
  const trace = id == null ? null : offshoreVisits(w, id);
  const grid = w.state.spatialGrid, contacts = fangContacts();
  assert.ok(!('observeExchange' in grid), 'Use a dedicated headless world without other exchange observers');
  const observe = (a, b, energy, fang, target, distSq, radii) =>
    contacts.record(w.tick, energy, fang, target, distSq, radii);
  Object.defineProperty(grid, 'observeExchange', { value: observe, configurable: true });
  try {
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      history.observe();
      trace?.sample();
    }
  } finally { delete grid.observeExchange; }
  const after = depthCensus(w), activity = history.finish();
  for (const band of bands) {
    const r = activity[band];
    assert.equal(before.rows[band].residents + r.direct + r.sprouts + r.arrivals - r.departures - r.deaths,
      after.rows[band].residents);
  }
  const predation = bands.reduce((n, k) => n + activity[k].predation, 0);
  assert.ok(Math.abs(predation - contacts.totals.energy) < 1e-8 * Math.max(1, predation), 'Unmatched fang energy');
  return { seed: w.seed, scale: w.scale, rules: w.rules, backend: gpu ? 'native-gpu' : 'cpu',
    before, after, activity, fangs: contacts.totals,
    ...(trace && { id, offshoreVisits: trace.visits }), digest: await digest(w) };
}

async function main() {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, seed: { type: 'string' }, scale: { type: 'string' }, rules: { type: 'string' },
    ticks: { type: 'string' },
    'native-gpu': { type: 'boolean' }, id: { type: 'string' }, expect: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log('node scripts/audit-depth.mjs [--resume WORLD.ngz | --seed 1321 --scale 8 --rules 103] [--ticks 1200] [--id 713] [--native-gpu] [--expect SHA256]');
    console.log(`Rules 103–${CURRENT_RULES} supported. R106 adds membrane traits. R107 tracks funded children by birth band. Resource passes always use ambient nutrients alone.`);
    return;
  }
  if (v.resume && (v.seed != null || v.scale != null || v.rules != null))
    throw new Error('The save already defines its seed, size and rules.');
  const rules = Number(v.rules ?? FOOD_LIGHT_RULES);
  if (!supported(rules)) throw new Error(`Expected an integer rules version from 103 through ${CURRENT_RULES}.`);
  const seed = Number(v.seed ?? 1321), scale = Number(v.scale ?? 8), ticks = Number(v.ticks ?? 1200);
  const id = v.id == null ? undefined : Number(v.id);
  if (seed > 0xffffffff || ![seed, ticks, id ?? 0].every(n => Number.isSafeInteger(n) && n >= 0))
    throw new Error('Expected uint32 seed, nonnegative integer ticks and body ID.');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = v.resume ? await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE }) :
    await createBasin({ scale, seed, habitat: 'archipelago', rules, gpu });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
    const result = await auditDepth(w, ticks, id);
    if (v.expect) assert.equal(result.digest, v.expect);
    console.log(JSON.stringify(result, null, 2));
  } finally { w.dispose(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
