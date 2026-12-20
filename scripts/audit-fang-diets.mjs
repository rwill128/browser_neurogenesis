#!/usr/bin/env node
// node scripts/audit-fang-diets.mjs --rules 110 --scale 8 --seed 2015 --ticks 9600 --native-gpu
// node scripts/audit-fang-diets.mjs --summarize FILE.json
//
// At age 600, "primary" means gross prey intake strictly exceeds light
// plus eating (including seeds). Light can clip at the reserve ceiling.
// Outcomes are child admissions at parental ages 601..1800, inclusive.
// A sprout can have been provisioned earlier, or even outlive its parents.
// All deaths remain in the fixed birth cohorts. Late enrollments are
// described separately, even when their outcome is already known.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { MOTOR_SCORE_RULES } from '../sim-server/public/full-sim/js/classes/motorScore.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const supported = r => Number.isInteger(r) && r >= 103 && r <= MOTOR_SCORE_RULES;
const landmark = 600, horizon = 1800, follow = horizon - landmark;
const ages = [landmark, 2 * landmark, horizon];
const diets = ['primary', 'other', 'noIntake'];
const id = n => Number.isSafeInteger(n) && n >= 0;
const amounts = () => ({ parent: 0, child: 0, sharedParent: 0, other: 0, unknown: 0 });
const sum = row => Object.values(row).reduce((s, n) => s + n, 0);
function checkEnergy(x, y) {
  assert.ok(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 &&
    Math.abs(x - y) <= 1e-8 * Math.max(1, x, y), 'Unmatched predation energy');
}

// Relationship of the opponent to the focal body. A shared pollen donor
// counts just like a shared mother. "Other" may include more distant kin.
export function opponent(focal, other) {
  const has = (r, key) => id(key) && (r.parent === key || r.donor === key);
  const known = r => r.birth === 0 || (id(r.parent) && (r.donor === null || id(r.donor)));
  if (has(focal, other.id)) return 'parent';
  if (has(other, focal.id)) return 'child';
  if (has(focal, other.parent) || has(focal, other.donor)) return 'sharedParent';
  return known(focal) && known(other) ? 'other' : 'unknown';
}

// Only fixed-size counters and the admitted pedigree survive a step.
// The clocks at the two ends of a payment are independent.
function ledger() {
  const bodies = new Map(), all = amounts();
  function admit({ id: key, parent, donor, birth, death = null }) {
    assert.ok(id(key) && !bodies.has(key) && id(birth) && (death === null || (id(death) && death > birth)),
      'Invalid birth or death record');
    const r = { id: key, parent, donor, birth, death, children: [], gross: 0, gain: amounts(), loss: amounts() };
    bodies.set(key, r);
    return r;
  }
  function pay(a, b, tick, amount) {
    const to = bodies.get(a), from = bodies.get(b);
    assert.ok(to && from && a !== b && Number.isFinite(amount) && amount > 0 &&
      id(tick) && tick > to.birth && tick > from.birth &&
      tick <= (to.death ?? Infinity) && tick <= (from.death ?? Infinity), 'Invalid exchange');
    const relation = opponent(to, from);
    all[relation] += amount;
    to.gross += amount;
    if (tick <= to.birth + landmark) to.gain[relation] += amount;
    if (tick <= to.birth + 2 * landmark) to.prey1200 = (to.prey1200 ?? 0) + amount;
    if (tick <= to.birth + horizon) to.prey1800 = (to.prey1800 ?? 0) + amount;
    if (tick <= from.birth + landmark) from.loss[opponent(from, to)] += amount;
    // Attribute simultaneous reciprocity to the age of each participant.
    // "Other" rules out only parents, children and shared parents.
    const toAge = tick - to.birth, fromAge = tick - from.birth;
    if (toAge > landmark && toAge <= horizon && relation === 'other') {
      const k = toAge <= 2 * landmark ? 'other1200' : 'other1800';
      to[k] = (to[k] ?? 0) + amount;
    }
    if (fromAge > landmark && fromAge <= horizon) {
      const k = fromAge <= 2 * landmark ? 'lost1200' : 'lost1800';
      from[k] = (from[k] ?? 0) + amount;
    }
  }
  return { bodies, all, admit, pay };
}

function diet(r) {
  const { light, food, prey } = r.at600;
  return prey > light + food ? 'primary' : light + food + prey > 0 ? 'other' : 'noIntake';
}
const diedBy = (r, age) => r.death !== null && r.death <= r.birth + age;

function describe(group, tick) {
  const children = new Set();
  const g = {
    animals: group.length, diedBy1800: 0, alreadyParentAt600: 0, reproduced: 0, reproducedWhileAlive: 0,
    links: { direct: 0, mother: 0, donor: 0, afterDeath: 0, onDeathTick: 0 },
    intake600: { light: 0, food: 0, prey: 0, lost: 0, netFromBites: 0 },
    gain600: amounts(), loss600: amounts(), primaryAfterLosses: 0, primaryFromOtherAlone: 0,
    parentsWithChildAt600: 0, parentsWithPrimaryChild: 0,
    children: { admitted: 0, incomplete: 0, diedDuringIncomplete: 0, diedBy600: 0, primary: 0, other: 0, noIntake: 0 },
  };
  for (const r of group) {
    if (diedBy(r, horizon)) g.diedBy1800++;
    const { light, food, prey } = r.at600, lost = sum(r.loss);
    g.intake600.light += light;
    g.intake600.food += food;
    g.intake600.prey += prey;
    g.intake600.lost += lost;
    g.intake600.netFromBites += prey - lost;
    if (prey - lost > light + food) g.primaryAfterLosses++;
    if (r.gain.other > light + food) g.primaryFromOtherAlone++;
    for (const k of Object.keys(r.gain)) {
      g.gain600[k] += r.gain[k];
      g.loss600[k] += r.loss[k];
    }
    let early = false, reproduced = false, alive = false, mature = false, repeat = false;
    for (const c of r.children) {
      const age = c.birth - r.birth;
      if (age <= landmark) { early = true; continue; }
      if (age > horizon) continue;
      reproduced = true;
      children.add(c);
      if (r.death === null || r.death > c.birth) alive = true;
      else if (r.death === c.birth) g.links.onDeathTick++;
      else g.links.afterDeath++;
      if (c.donor == null) g.links.direct++;
      else if (c.donor === r.id) g.links.donor++;
      else g.links.mother++;
      if (c.birth + landmark <= tick && !diedBy(c, landmark)) {
        mature = true;
        if (diet(c) === 'primary') repeat = true;
      }
    }
    if (early) g.alreadyParentAt600++;
    if (reproduced) g.reproduced++;
    if (alive) g.reproducedWhileAlive++;
    if (mature) g.parentsWithChildAt600++;
    if (repeat) g.parentsWithPrimaryChild++;
  }
  // A child of two group members has two links but one place in this
  // denominator. Children can occur in both groups if parents differed.
  for (const c of children) {
    g.children.admitted++;
    if (c.birth + landmark > tick) {
      g.children.incomplete++;
      if (c.death !== null) g.children.diedDuringIncomplete++;
    } else if (diedBy(c, landmark)) g.children.diedBy600++;
    else g.children[diet(c)]++;
  }
  return g;
}

// Later windows use differences of cumulative intake. Eligibility requires
// survival through the window, then 1,200 calendar ticks available for
// follow-up. A death during follow-up does not remove an animal. Repetition
// compares the same animal to its immediately preceding 600-tick window.
function majority(r, end) {
  if (end === landmark) return diet(r) === 'primary';
  const a = r['at' + (end - landmark)], b = r['at' + end];
  if (!a || !b) return null; // Older collector files can lack a later check.
  const light = b.light - a.light, food = b.food - a.food, prey = b.prey - a.prey;
  assert.ok([light, food, prey].every(n => Number.isFinite(n) && n >= 0), 'Invalid interval intake');
  checkEnergy(r['prey' + end] ?? 0, b.prey);
  return prey > light + food;
}

function ageWindow(bodies, tick, end) {
  const row = { fromAge: end - landmark + 1, endAge: end, followTo: end + follow,
    incomplete: 0, diedByEnd: 0, atRisk: 0, measured: 0, missing: 0,
    primary: 0, reproduced: 0, reproducedWhileAlive: 0, repeated: 0,
    primaryAfterLosses: 0, primaryFromOtherAlone: 0, reproducedAfterLosses: 0, examples: [] };
  for (const r of bodies.values()) {
    if (!r.birth) continue;
    if (r.birth + row.followTo > tick) { row.incomplete++; continue; }
    if (diedBy(r, end)) { row.diedByEnd++; continue; }
    row.atRisk++;
    const primary = majority(r, end);
    if (primary === null) { row.missing++; continue; }
    row.measured++;
    if (!primary) continue;
    row.primary++;
    const repeated = majority(r, end - landmark);
    const after = r.birth + end, through = r.birth + row.followTo;
    const births = r.children.filter(c => c.birth > after && c.birth <= through);
    if (births.length) row.reproduced++;
    if (births.some(c => r.death === null || c.birth < r.death)) row.reproducedWhileAlive++;
    if (repeated) row.repeated++;
    const a = r['at' + (end - landmark)], b = r['at' + end];
    const gross = b.prey - a.prey, lost = r['lost' + end] ?? 0;
    const other = r['other' + end] ?? 0, resources = (b.light - a.light) + (b.food - a.food);
    if (gross - lost > resources) {
      row.primaryAfterLosses++;
      if (births.length) row.reproducedAfterLosses++;
    }
    if (other > resources) row.primaryFromOtherAlone++;
    if (row.examples.length < 8) row.examples.push({
      id: r.id, repeated, reproduced: births.length > 0, gross, lost, other, resources,
    });
  }
  if (row.missing && !row.measured) {
    row.primary = row.reproduced = row.reproducedWhileAlive = row.repeated = null;
    row.primaryAfterLosses = row.primaryFromOtherAlone = row.reproducedAfterLosses = null;
  }
  return row;
}

// Compare all admissions at removal or cutoff, including animals too young
// for the fixed follow-up windows. This view has unequal observation times.
// Earlier collector files sometimes contain only the final prey counter.
function terminalDiet(bodies) {
  const rows = [...bodies.values()];
  if (rows.some(r => r.endLight === undefined || r.endFood === undefined)) return;
  const born = rows.filter(r => r.birth > 0);
  const totals = { light: 0, food: 0, prey: 0 };
  for (const r of rows) {
    assert.ok([r.endLight, r.endFood].every(n => Number.isFinite(n) && n >= 0));
    totals.light += r.endLight;
    totals.food += r.endFood;
    totals.prey += r.endPrey;
  }
  const groups = [0, .2, .5].map(min => {
    const qualifies = r => r.endPrey > 0 && r.endPrey >= min * (r.endLight + r.endFood + r.endPrey);
    const selected = born.filter(qualifies);
    return { min, count: selected.length, alive: selected.filter(r => r.death === null).length,
      parents: selected.filter(r => r.children.length).length,
      withMatchingChild: selected.filter(r => r.children.some(qualifies)).length,
      examples: selected.slice(0, 8).map(r => ({ id: r.id, birth: r.birth, death: r.death,
        light: r.endLight, food: r.endFood, prey: r.endPrey, children: r.children.length })) };
  });
  return { totals, born: born.length, parents: born.filter(r => r.children.length).length, groups };
}

function finish(log, { rules, seed, scale, habitat, backend }, last) {
  const { i: tick, born, deaths, alive, energy, digest } = last;
  assert.ok(supported(rules) && id(tick), `Expected a complete R103–${MOTOR_SCORE_RULES} observation from tick zero`);
  const complete = { births: 0, diedBy600: 0 };
  const incomplete = { births: 0, diedBy600: 0, awaiting600: 0, primary: 0, other: 0, noIntake: 0, diedAfter600: 0 };
  const groups = Object.fromEntries(diets.map(k => [k, []]));
  let founders = 0, removed = 0;
  for (const r of log.bodies.values()) {
    assert.ok(r.birth <= tick && (r.death === null || r.death <= tick));
    if (r.death !== null) removed++;
    checkEnergy(r.gross, r.endPrey);
    if (!r.birth) { founders++; continue; }
    for (const key of new Set([r.parent, r.donor])) {
      const parent = log.bodies.get(key);
      if (!parent) continue;
      assert.ok(parent.birth < r.birth, 'Parent must precede child');
      parent.children.push(r);
    }
    const cohort = r.birth + horizon <= tick ? complete : incomplete;
    cohort.births++;
    if (diedBy(r, landmark)) { cohort.diedBy600++; continue; }
    if (r.birth + landmark > tick) { incomplete.awaiting600++; continue; }
    assert.ok(r.at600 && [r.at600.light, r.at600.food, r.at600.prey].every(v => v >= 0 && Number.isFinite(v)),
      'Missing age-600 intake');
    checkEnergy(sum(r.gain), r.at600.prey);
    if (cohort === complete) groups[diet(r)].push(r);
    else {
      incomplete[diet(r)]++;
      if (r.death !== null) incomplete.diedAfter600++;
    }
  }
  assert.equal(complete.births + incomplete.births, born, 'Unmatched admissions');
  assert.equal(removed, deaths, 'Unmatched deaths');
  assert.equal(log.bodies.size, alive + deaths, 'Unmatched population');
  checkEnergy(sum(log.all), energy);
  for (const key of diets) complete[key] = describe(groups[key], tick);
  // Bounded witnesses in admission order. These are examples, not a sample.
  const examples = groups.primary.slice(0, 8).map(r => ({
    id: r.id, birth: r.birth, parent: r.parent, donor: r.donor, death: r.death,
    intake600: r.at600, gain600: r.gain, loss600: r.loss,
    children: r.children.filter(c => c.birth > r.birth + landmark && c.birth <= r.birth + horizon)
      .slice(0, 8).map(c => ({ id: c.id, birth: c.birth, diet: c.birth + landmark > tick ? 'incomplete' :
        diedBy(c, landmark) ? 'diedBy600' : diet(c) })),
  }));
  return { rules, seed, scale, habitat, backend, tick, founders, born, alive, deaths,
    predation: energy, byOpponent: log.all, complete, incomplete, examples,
    terminal: terminalDiet(log.bodies),
    ageWindows: ages.slice(1).map(end => ageWindow(log.bodies, tick, end)), digest };
}

// The original collector stores [tick, amount, ...] on each directed pair.
// Rebuild offspring links from each child's own IDs, even for a dead donor.
export function summarizeFangDiets(raw) {
  const log = ledger(), last = raw.stats.at(-1);
  for (const record of raw.records) {
    const r = log.admit(record);
    for (const age of ages) {
      const sample = record.checks.find(s => s.t === r.birth + age);
      if (sample) r['at' + age] = { light: sample.light, food: sample.food, prey: sample.prey };
    }
    assert.equal(record.end.t, r.death ?? last.i, 'Incomplete terminal record');
    r.endPrey = record.end.prey;
    r.endLight = record.end.light;
    r.endFood = record.end.food;
  }
  for (const { a, b, total, meals } of raw.pairs) {
    assert.ok(meals.length % 2 === 0, 'Incomplete pair ledger');
    let paid = 0;
    for (let i = 0; i < meals.length; i += 2) {
      assert.ok(meals[i] <= last.i, 'Future payment');
      log.pay(a, b, meals[i], meals[i + 1]);
      paid += meals[i + 1];
    }
    checkEnergy(paid, total);
  }
  return finish(log, raw, last);
}

function finishIntake(r, b) {
  r.endPrey = b.energyGainedFromPredation;
  r.endLight = b.energyGainedFromPhotosynthesis;
  r.endFood = b.energyGainedFromEating;
}

function intake(b) {
  return { light: b.energyGainedFromPhotosynthesis, food: b.energyGainedFromEating, prey: b.energyGainedFromPredation };
}

// Use real exchange events including the final step of a body that died.
// No body objects are retained past removal. Events and poses are discarded.
export async function auditFangDiets(w, ticks) {
  assert.ok(w.tick === 0 && supported(w.rules), `Start from tick zero on R103–${MOTOR_SCORE_RULES}`);
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0);
  const log = ledger(), living = new Map(), due = new Map(), grid = w.state.spatialGrid;
  const gpu = !!w.fluid.solver;
  function admit(b) {
    log.admit({ id: b.id, parent: b.parentBodyId, donor: b.pollenParentId ?? null, birth: w.tick });
    living.set(b.id, b);
    if (!w.tick) return;
    for (const age of ages) {
      const when = w.tick + age;
      if (when > ticks) break;
      if (!due.has(when)) due.set(when, []);
      due.get(when).push(b.id);
    }
  }
  for (const b of w.population) admit(b);
  assert.ok(!('observeExchange' in grid), 'Use a dedicated world without other exchange observers');
  Object.defineProperty(grid, 'observeExchange', { configurable: true,
    value: (a, b, amount) => log.pay(a.id, b.id, w.tick, amount) });
  let births = 0, deaths = 0;
  try {
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      if (w.births !== births) {
        for (const b of w.population) if (b.observation.tick === w.tick) admit(b);
        births = w.births;
      }
      if (w.deaths !== deaths) {
        for (const [key, b] of living) if (!w.living.has(key)) {
          const r = log.bodies.get(key);
          r.death = w.tick;
          finishIntake(r, b);
          living.delete(key);
        }
        deaths = w.deaths;
      }
      for (const key of due.get(w.tick) ?? []) {
        const b = living.get(key);
        if (b) log.bodies.get(key)['at' + (w.tick - b.observation.tick)] = intake(b);
      }
      due.delete(w.tick);
    }
  } finally { delete grid.observeExchange; }
  let energy = w.state.globalEnergyGains.predation;
  for (const [key, b] of living) {
    finishIntake(log.bodies.get(key), b);
    energy += b.energyGainedFromPredation;
  }
  return finish(log, { rules: w.rules, seed: w.seed, scale: w.scale, habitat: w.habitat, backend: gpu ? 'native-gpu' : 'cpu' },
    { i: w.tick, alive: w.population.length, born: w.births, deaths: w.deaths, energy, digest: await digest(w) });
}

async function main() {
  const keys = ['summarize', 'seed', 'rules', 'scale', 'ticks'];
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(keys.map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log(`node scripts/audit-fang-diets.mjs --summarize FILE.json | [--rules 103..${MOTOR_SCORE_RULES} --scale 8 --seed 2015 --ticks 9600 --native-gpu]`);
    return;
  }
  if (v.summarize) {
    if (Object.keys(v).length !== 1) throw new Error('--summarize reads one complete collector file. Omit run flags.');
    console.log(JSON.stringify(summarizeFangDiets(JSON.parse(await readFile(v.summarize, 'utf8')))));
    return;
  }
  const seed = Number(v.seed ?? 2015), rules = Number(v.rules ?? 105);
  const scale = Number(v.scale ?? 8), ticks = Number(v.ticks ?? 9600);
  if (!id(seed) || seed > 0xffffffff || !supported(rules) || !id(ticks) || !ticks)
    throw new Error('Check seed, rules and duration');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await createBasin({ seed, scale, rules, habitat: 'archipelago', gpu });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Requested solver unavailable');
    console.log(JSON.stringify(await auditFangDiets(w, ticks)));
  } finally { w.dispose(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
