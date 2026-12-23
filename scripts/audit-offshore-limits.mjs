#!/usr/bin/env node
// Observe admission, local costs and fate in a complete, unaltered Archipelago.
// node scripts/audit-offshore-limits.mjs --resume WORLD.ngz --ticks 6600 --native-gpu
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { basalRate, maintenancePrice, membraneUpkeep } from '../sim-server/public/full-sim/js/classes/membrane.mjs';
import { EXCHANGE_RULES, machineryCost, materialPrice, reuseFraction } from '../sim-server/public/full-sim/js/classes/recycling.mjs';
import { RENEWAL_RULES } from '../sim-server/public/full-sim/js/classes/renewal.mjs';
import { DT, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { depthBand, depthCensus, residence } from './audit-depth.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

function depth(w, b) {
  const f = w.fluid, { x, y } = b.observation.path;
  return w.state.depthField[f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY))];
}

function reading(w, b) {
  const { x, y } = b.observation.path;
  return { tick: w.tick, x, y, depth: depth(w,b), region: b.observation.regionId, reserve: b.creatureEnergy,
    cells: b.massPoints.length, mouths: b.massPoints.filter(p => p.nodeType === NodeType.EATER).length,
    fangs: b.massPoints.filter(p => p.nodeType === NodeType.PREDATOR).length };
}

// These are recorded bills. A terminal bill can exceed the liquid reserve.
// Base includes coating and renewal. Actuation counters subdivide the organ costs.
function counters(b) {
  const organs = (...names) => names.reduce((s, k) => s + b['energyCostFrom' + k + 'Nodes'], 0);
  return { light: b.energyGainedFromPhotosynthesis, eating: b.energyGainedFromEating,
    seeds: b.observation.seedIntake ?? 0, prey: b.energyGainedFromPredation,
    base: b.energyCostFromBaseNodes, sensing: organs('Neuron', 'Eye'),
    motion: organs('Jet', 'Swimmer') + (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    otherOrgans: organs('Emitter', 'Eater', 'Predator', 'Photosynthetic', 'Grabbing', 'Attractor', 'Repulsor'),
    transfers: b.energyTransferredToOffspring ?? 0, investment: b.autonomousInvestment ?? 0,
    growth: b.totalGrowthEnergySpent ?? 0, shed: b.energyLostToShedding ?? 0 };
}

function closeVisit(b, v, tick, outcome) {
  v.end = tick;
  v.outcome = outcome;
  const sum = counters(b);
  for (const key of Object.keys(sum)) sum[key] -= v.opening[key];
  delete v.opening;
  assert.ok(Math.abs(v.plankton + v.detritus + sum.seeds - sum.eating) < 1e-7 * Math.max(1, sum.eating));
  sum.gross = sum.light + sum.eating + sum.prey;
  sum.maintenance = sum.base + sum.sensing + sum.motion + sum.otherOrgans;
  sum.reserveChange = b.creatureEnergy - v.first.reserve;
  // Includes clipping, damage, unpayable terminal charges and rounding.
  sum.residual = sum.gross - sum.maintenance - sum.transfers - sum.investment - sum.shed - v.lost - sum.reserveChange;
  v.energy = sum;
  const m = v.material;
  assert.equal(m.quotes, m.cells);
  assert.ok(Math.abs(m.demand - m.reused - m.delivered - m.unmet) < 1e-7 * Math.max(1, m.demand));
}

// Each spell contributes both boundary readings, including recrossings.
// Inbound minus outbound reserve is a flux across a reporting boundary.
// The food itself may have been acquired anywhere.
export function offshoreBudget(individuals) {
  const reserve = { initial: 0, admitted: 0, entering: 0, leaving: 0, atDeath: 0, remaining: 0 };
  const energy = {}, material = {};
  let longVisits = 0, coveredMaintenance = 0;
  for (const b of individuals) for (const [i, v] of b.visits.entries()) {
    const from = i || b.entry === 'arrival' ? 'entering' : b.entry === 'birth' ? 'admitted' : 'initial';
    const to = v.outcome === 'left' ? 'leaving' : v.outcome === 'died' ? 'atDeath' : 'remaining';
    reserve[from] += v.first.reserve;
    reserve[to] += v.first.reserve + v.energy.reserveChange;
    for (const [k, x] of Object.entries(v.energy)) energy[k] = (energy[k] ?? 0) + x;
    for (const k of ['lost', 'detritus', 'plankton']) energy[k] = (energy[k] ?? 0) + v[k];
    for (const [k, x] of Object.entries(v.material)) material[k] = (material[k] ?? 0) + x;
    if (v.end - v.first.tick >= 600) {
      longVisits++;
      if (v.energy.gross >= v.energy.maintenance) coveredMaintenance++;
    }
  }
  reserve.netIn = reserve.entering - reserve.leaving;
  assert.ok(Math.abs(reserve.remaining + reserve.atDeath - reserve.initial - reserve.admitted -
    reserve.netIn - (energy.reserveChange ?? 0)) < 1e-7 * Math.max(1, reserve.entering));
  return { reserve, energy, material, longVisits, coveredMaintenance };
}

// The denominator includes every local birth early enough for full follow-up.
// Record both first departure and later survival, even after a return.
export function birthOutcomes(records, until, age) {
  const r = { eligible: 0, censored: 0, stayed: 0, returned: 0, elsewhere: 0,
    diedOffshoreWithoutLeaving: 0, diedAfterExit: 0, directParents: 0, localParents: 0 };
  for (const b of records) {
    if (b.entry !== 'birth') continue;
    const tick = b.born + age;
    if (tick > until) { r.censored++; continue; }
    r.eligible++;
    const first = b.visits[0];
    const left = first.outcome === 'left' && first.end <= tick;
    if (b.death !== null && b.death <= tick) {
      if (left) r.diedAfterExit++;
      else r.diedOffshoreWithoutLeaving++;
    } else if (!left) r.stayed++;
    else if (b.visits.some(v => v.first.tick <= tick && (v.end > tick || v.outcome === 'window'))) r.returned++;
    else r.elsewhere++;
    if (b.children.some(c => c.direct && c.tick <= tick)) r.directParents++;
    if (b.children.some(c => c.local && c.tick <= tick)) r.localParents++;
  }
  return r;
}

export function offshoreLedger(w) {
  const records = new Map(), active = new Map(), alive = new Map();
  const start = w.tick, { config } = w.fluid, localLinks = [];
  // One record per individual ever observed offshore, one bounded row per
  // uninterrupted visit. Only current living bodies are retained by reference.
  function enter(b, entry) {
    const id = b.id;
    let record = records.get(id);
    if (!record) {
      record = { id, entry, born: b.observation.tick, parent: b.parentBodyId ?? null, donor: b.pollenParentId ?? null,
        fromParent: b.provisions.fromParent, recycling: b.surfaceGenes.recycling, children: [], visits: [], death: null };
      records.set(id, record);
      alive.set(id, b);
    }
    const v = { first: reading(w,b), opening: counters(b), plankton: 0, detritus: 0, lost: 0, contacts: 0, bites: 0,
      material: { cells: 0, quotes: 0, deep: 0, nutrient: 0, belowFloor: 0, demand: 0, reused: 0, delivered: 0, unmet: 0,
        basal: 0, noRecycling: 0, atUnitN: 0, fitted: 0,
        ...(w.rules >= RENEWAL_RULES && { renewalWork: 0, renewalMaterial: 0 }) } };
    record.visits.push(v);
    active.set(id, v);
  }
  for (const b of w.population) if (depthBand(depth(w,b)) === 'offshore') enter(b, 'initial');

  const hooks = {
    observeExchange(a, prey, amount) {
      const v = active.get(prey.id);
      if (v) v.lost += amount;
    },
    observeFood: {
      sight() {},
      contact(b) {
        const v = active.get(b.id);
        if (v) v.contacts++;
      },
      bite(b, p, food, paid) {
        const v = active.get(b.id);
        if (!v) return;
        v.bites++;
        if (food.detritusEnergy === undefined) v.plankton += paid;
        else v.detritus += paid;
      },
    },
    // Instantaneous basal quotes at the same stores and real exposure.
    // No changes to storage, actual charge, sensory data or subsequent ticks.
    quoteMaintenance(b, p, z, n) {
      const m = active.get(b.id)?.material;
      if (!m) return;
      const f = w.fluid, g = b.surfaceGenes, rate = config.BASE_NODE_EXISTENCE_COST;
      const tile = f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
      const concentration = b.nutrientField[tile];
      m.quotes++;
      m.nutrient += concentration;
      if (concentration * config.globalNutrientMultiplier < config.MIN_NUTRIENT_VALUE) m.belowFloor++;
      const quote = price => basalRate(rate, materialPrice(price,
        reuseFraction(p.reclaim ?? 0, price, DT), machineryCost(g.recycling)), membraneUpkeep(g)) * DT;
      m.atUnitN += quote(maintenancePrice(g, b.tunedDepth, z, 1, w.rules));
      m.fitted += quote(maintenancePrice(g, z, z, n, w.rules));
    },
    observeRecycling(b, p, trait, before, after, dt, reused, price, charged, raw, supplied, tile,
      renewalMaterial = 0, renewalWork = 0) {
      const m = active.get(b.id)?.material;
      if (!m) return;
      m.cells++;
      if (depthBand(w.state.depthField[tile]) === 'offshore') m.deep++;
      m.demand += dt;
      m.reused += dt * reused;
      m.delivered += dt * (1 - reused) * supplied;
      m.unmet += dt * (1 - reused) * (1 - supplied);
      // Compare basal turnover alone to the same-pose quotes. Renewal
      // work is already in energy.base, and uses a separate stock debit.
      m.basal += (charged - renewalWork) * dt;
      if (m.renewalWork !== undefined) {
        m.renewalWork += renewalWork * dt;
        m.renewalMaterial += renewalMaterial;
      }
      m.noRecycling += raw * dt;
    },
  };
  function observe() {
    // Link births before departures so the mother's previous live reading
    // agrees with the start-of-tick convention in audit-depth. A local link
    // needs her own continuous offshore history since observed admission.
    for (const c of w.population) if (c.observation.tick === w.tick) {
      const offshore = depthBand(depth(w,c)) === 'offshore', direct = c.pollenParentId == null;
      for (const id of new Set([c.parentBodyId, c.pollenParentId])) {
        const b = records.get(id);
        if (!b) continue;
        const local = direct && offshore && b.entry === 'birth' && active.has(id) && b.visits.length === 1;
        b.children.push({ tick: w.tick, id: c.id, direct, offshore, local });
        if (local) localLinks.push({ parent: id, child: c.id, tick: w.tick });
      }
    }
    for (const [id, b] of alive) {
      const dead = !w.living.has(id);
      if (dead) {
        const r = records.get(id);
        r.death = w.tick;
        r.cause = b.unstableReason ?? 'unknown';
        alive.delete(id);
      }
      if (active.has(id) && (dead || depthBand(depth(w,b)) !== 'offshore')) {
        closeVisit(b, active.get(id), w.tick, dead ? 'died' : 'left');
        active.delete(id);
      }
    }
    for (const b of w.population) if (!active.has(b.id) && depthBand(depth(w,b)) === 'offshore')
      enter(b, b.observation.tick === w.tick ? 'birth' : 'arrival');
  }
  function finish() {
    for (const [id, v] of active) closeVisit(alive.get(id), v, w.tick, 'window');
    const individuals = [...records.values()];
    return { start, tick: w.tick, localLinks, budget: offshoreBudget(individuals),
      followUp: Object.fromEntries([600, 1200, 2400].map(age => [age, birthOutcomes(individuals, w.tick, age)])),
      individuals };
  }
  return { hooks, observe, finish };
}

export async function auditOffshoreLimits(w, { ticks, checkTick, expect }) {
  assert.ok(w.habitat === 'archipelago' && w.rules >= EXCHANGE_RULES, 'Use an Archipelago with measured nutrient exchange');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0);
  const stop = w.tick + ticks, at = checkTick ?? stop, gpu = !!w.fluid.solver;
  assert.ok(Number.isSafeInteger(at) && w.tick < at && at <= stop, 'Check tick outside the audit');
  const before = depthCensus(w), bands = residence(w), ledger = offshoreLedger(w), grid = w.state.spatialGrid;
  const keys = Object.keys(ledger.hooks);
  assert.ok(keys.every(k => !(k in grid)), 'Use a dedicated replay');
  for (const k of keys) Object.defineProperty(grid, k, { value: ledger.hooks[k], configurable: true });
  let check;
  try {
    while (w.tick < stop) {
      await advance(w, gpu);
      bands.observe();
      ledger.observe();
      if (w.tick === at) {
        check = { tick: w.tick, digest: await digest(w) };
        if (expect) assert.equal(check.digest, expect, 'Reference digest differs');
      }
    }
  } finally {
    for (const k of keys) delete grid[k];
  }
  const data = ledger.finish(), activity = bands.finish(), row = activity.offshore;
  const spells = data.individuals.flatMap(b => b.visits);
  assert.equal(data.localLinks.length, row.uninterruptedDirectBirths);
  assert.equal(spells.reduce((n, v) => n + v.end - v.first.tick, 0), row.bodyTicks);
  assert.equal(spells.filter(v => v.outcome === 'died').length, row.deaths);
  assert.equal(spells.filter(v => v.outcome === 'left').length, row.departures);
  assert.equal(data.individuals.filter(b => b.entry === 'birth').length, row.direct + row.sprouts);
  for (const [k, field] of [['light','light'], ['eating','eating'], ['prey','predation']])
    assert.ok(Math.abs(spells.reduce((n,v) => n + v.energy[k], 0) - row[field]) < 1e-7 * Math.max(1, row[field]));
  return { seed: w.seed, scale: w.scale, rules: w.rules, backend: gpu ? 'native-gpu' : 'cpu',
    ...data, before, after: depthCensus(w), activity, check, digest: at === stop ? check.digest : await digest(w) };
}

async function main(args) {
  const { values: v } = parseArgs({ args, options: {
    resume: { type: 'string' }, ticks: { type: 'string' }, 'check-tick': { type: 'string' },
    expect: { type: 'string' }, 'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  const usage = 'node scripts/audit-offshore-limits.mjs --resume WORLD.ngz [--ticks 6600 --native-gpu --check-tick T --expect SHA256]';
  if (v.help) return console.log(usage);
  if (!v.resume) throw new Error(usage);
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
    const row = await auditOffshoreLimits(w, { ticks: Number(v.ticks ?? 6600),
      checkTick: v['check-tick'] === undefined ? undefined : Number(v['check-tick']), expect: v.expect });
    console.log(JSON.stringify(row));
  } finally { w.dispose(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
