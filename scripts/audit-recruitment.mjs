#!/usr/bin/env node
// Follow every admission and retain a ledger at habitat and age boundaries.
// The box classification uses the same observations as audit-food-light.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { depthBand } from './audit-depth.mjs';
import { foodLightAudit } from './audit-food-light.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const period = 600;
function position(w, b) {
  const { x, y } = b.observation.path,
    f = w.fluid;
  const depth = w.state.depthField[f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY))];
  return { x, y, depth };
}
function place({ x, y, depth }) {
  return depth <= 0.45 ? Math.floor(x / 100) * 100 + ',' + Math.floor(y / 100) * 100 : depthBand(depth);
}

// Cumulative counters. Seed receipts are included in eating. The separate
// actuation subtotals are already part of the organ bills.
function meter(b) {
  const organ = (k) => b['energyCostFrom' + k + 'Nodes'];
  const food = b.energyGainedFromEating,
    seeds = b.observation.seedIntake ?? 0;
  return {
    light: b.energyGainedFromPhotosynthesis,
    loose: food - seeds,
    seeds,
    prey: b.energyGainedFromPredation,
    base: organ('Base'),
    sensing: organ('Neuron') + organ('Eye'),
    motion:
      organ('Jet') + organ('Swimmer') + (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    organs:
      organ('Emitter') +
      organ('Eater') +
      organ('Predator') +
      organ('Photosynthetic') +
      organ('Grabbing') +
      organ('Attractor') +
      organ('Repulsor'),
    investment: b.autonomousInvestment ?? 0,
    transfers: b.energyTransferredToOffspring ?? 0,
    shed: b.energyLostToShedding ?? 0,
    reserve: b.creatureEnergy,
  };
}

function ledger(w) {
  const start = w.tick,
    boxes = foodLightAudit(w, { boxes: true, lightCut: 0.15, foodCut: 15 });
  const rows = [],
    active = new Map(),
    patches = [];
  const births = w.births,
    deaths = w.deaths,
    sprouts = w.dispersal.stats.germinated;
  let recent = [];
  function open(b, r, loc) {
    const visit = {
      at: w.tick,
      place: place(loc),
      ...loc,
      cells: b.massPoints.length,
      reserve: b.creatureEnergy,
      lost: 0,
      plankton: 0,
      detritus: 0,
    };
    r.visits.push(visit);
    recent.push(visit);
    active.set(b, { r, visit, base: meter(b) });
  }
  function admit(b, initial) {
    const r = {
      id: b.id,
      initial,
      born: b.observation.tick,
      parent: b.parentBodyId ?? null,
      donor: b.pollenParentId ?? null,
      journey: b.observation.journey,
      opening: b.observation.opening,
      generation: b.generation,
      provision: b.provisions?.fromParent ?? 0,
      mouths: b.massPoints.filter((p) => p.nodeType === N.EATER).length,
      fangs: b.massPoints.filter((p) => p.nodeType === N.PREDATOR).length,
      green: b.massPoints.filter((p) => p.nodeType === N.PHOTOSYNTHETIC).length,
      gene: { ...b.surfaceGenes },
      death: null,
      maxDistance: 0,
      visits: [],
    };
    if (!initial && r.donor != null && w.rules >= 137) {
      assert.ok(r.opening, 'Missing incident light at emergence');
      assert.equal(r.opening.collectors, r.green);
      assert.equal(r.opening.before - r.opening.paid, b.creatureEnergy);
    }
    rows.push(r);
    open(b, r, position(w, b));
  }
  function close(b, { visit: v, base }) {
    const m = meter(b);
    for (const key in m) m[key] -= base[key];
    assert.ok(Math.abs(m.loose - v.plankton - v.detritus) < 1e-6, 'Missing loose intake');
    m.maintenance = m.base + m.sensing + m.motion + m.organs;
    m.gross = m.light + m.loose + m.seeds + m.prey;
    v.energy = m;
    v.end = w.tick;
  }
  function classify() {
    const report = boxes.report();
    const map = new Map(report.boxes.map((b) => [b.x + ',' + b.y, b]));
    for (const v of recent) {
      const patch = map.get(v.place);
      if (patch) {
        v.light = patch.light;
        v.density = patch.plankton;
      }
    }
    patches.push({
      tick: w.tick,
      boxes: map.size,
      dim: report.boxes.filter((b) => b.light < 0.15).length,
      richDim: report.boxes.filter((b) => b.light < 0.15 && b.plankton > 15).length,
    });
    recent = [];
  }
  for (const b of w.population) admit(b, true);
  const hooks = {
    observeExchange(a, b, amount) {
      const v = active.get(b)?.visit;
      if (v) v.lost += amount;
    },
    observeFood: {
      sight() {},
      bite(b, m, q, paid) {
        const v = active.get(b)?.visit;
        if (v) v[q.detritusEnergy === undefined ? 'plankton' : 'detritus'] += paid;
      },
    },
  };
  function step() {
    boxes.observe();
    // A location recorded at the end of tick T receives that interval's
    // label, including if T is the last tick of the 600-tick interval.
    const newPeriod = (w.tick - start) % period === 1 && w.tick > start + 1;
    for (const [b, rec] of active) {
      const { r, visit } = rec;
      if (w.living.get(b.id) !== b) {
        r.death = w.tick;
        r.reason = b.unstableReason ?? 'unknown';
        close(b, rec);
        active.delete(b);
        continue;
      }
      const loc = position(w, b),
        origin = r.visits[0];
      r.maxDistance = Math.max(
        r.maxDistance,
        Math.hypot(wrapDelta(loc.x - origin.x, w.width), wrapDelta(loc.y - origin.y, w.height)),
      );
      if (newPeriod || (w.tick - r.born) % period === 0 || place(loc) !== visit.place) {
        close(b, rec);
        open(b, r, loc);
      }
    }
    for (const b of w.population) if (b.observation.tick === w.tick) admit(b, false);
    if ((w.tick - start) % period === 0) classify();
  }
  function finish() {
    if (recent.length) classify();
    for (const [b, rec] of active) close(b, rec);
    assert.equal(rows.filter((r) => !r.initial).length, w.births - births);
    assert.equal(rows.filter((r) => r.death !== null).length, w.deaths - deaths);
    assert.equal(rows.filter((r) => !r.initial && r.donor != null).length, w.dispersal.stats.germinated - sprouts);
    assert.equal(active.size, w.population.length);
    return { rows, patches };
  }
  return { step, finish, hooks };
}

// A sample at t tells us where the individual opens tick t + 1.
// Death and first exit at the exact age boundary both count.
function at(r, t) {
  if (!r || (r.death !== null && r.death <= t)) return;
  return r.visits.findLast((v) => v.at <= t);
}

const zones = {
  offshore: (v) => v.depth >= 0.82,
  shelf: (v) => v.depth <= 0.45,
  dim: (v) => v.depth <= 0.45 && v.light < 0.15,
  dimRich: (v) => v.depth <= 0.45 && v.light < 0.15 && v.density > 15,
};

// Include both parents of every seed. Parent-of-record can be dead at
// germination. A direct child is the only uninterrupted link we infer.
function family(rows) {
  const children = new Map();
  for (const r of rows)
    if (!r.initial) {
      for (const id of new Set([r.parent, r.donor]))
        if (id != null) {
          if (!children.has(id)) children.set(id, []);
          children.get(id).push(r);
        }
    }
  return (id) => children.get(id) ?? [];
}

function follow(local, end, age, inside, children) {
  const c = {
    eligible: 0,
    censored: 0,
    stayed: 0,
    returned: 0,
    elsewhere: 0,
    diedBeforeExit: 0,
    diedAfterExit: 0,
    parents: 0,
    stayedCovered: 0,
  };
  for (const r of local) {
    const t = r.born + age;
    if (t > end) {
      c.censored++;
      continue;
    }
    c.eligible++;
    if (children(r.id).some((child) => child.born <= t)) c.parents++;
    const present = at(r, t);
    const left = r.visits.some((v) => v.at <= t && !inside(v));
    if (!present) c[left ? 'diedAfterExit' : 'diedBeforeExit']++;
    else if (left) c[inside(present) ? 'returned' : 'elsewhere']++;
    else {
      c.stayed++;
      let balance = 0;
      for (const v of r.visits)
        if (v.at < t) {
          assert.ok(v.end <= t, 'Missing age reading');
          balance += v.energy.gross - v.energy.maintenance;
        }
      if (balance >= 0) c.stayedCovered++;
    }
  }
  return c;
}

function habitat(rows, end, inside, children, byId) {
  const local = rows.filter((r) => !r.initial && inside(r.visits[0]));
  const seed = local.filter((r) => r.donor != null);
  const energy = { plankton: 0, detritus: 0, lost: 0, gross: 0, maintenance: 0 };
  let bodyTicks = 0,
    initial = 0,
    entered = 0,
    localMother = 0;
  const links = [];
  for (const r of rows) {
    if (r.initial && inside(r.visits[0])) initial++;
    if (!inside(r.visits[0]) && r.visits.some(inside)) entered++;
    for (const v of r.visits)
      if (inside(v)) {
        bodyTicks += v.end - v.at;
        for (const [k, x] of Object.entries(v.energy)) energy[k] = (energy[k] ?? 0) + x;
        for (const k of ['plankton', 'detritus', 'lost']) energy[k] += v[k];
      }
  }
  for (const r of local) {
    if (r.donor != null) continue;
    const mother = byId.get(r.parent),
      last = at(mother, r.born - 1);
    if (!last || !inside(last)) continue;
    localMother++;
    if (mother.initial || mother.visits.some((v) => v.at < r.born && !inside(v))) continue;
    const through = r.born + period;
    const retained =
      through > end ? null : !!at(r, through) && !r.visits.some((v) => v.at <= through && !inside(v));
    links.push({ parent: mother.id, child: r.id, age: r.born - mother.born, tick: r.born, retained });
  }
  const ages = [600, 1200, 2400];
  return {
    initial,
    entered,
    bodyTicks,
    energy,
    born: local.length,
    direct: local.length - seed.length,
    localMother,
    supported: local.filter((r) => r.provision > 0).length,
    sprouts: seed.length,
    follow: Object.fromEntries(ages.map((h) => [h, follow(local, end, h, inside, children)])),
    seedFollow: Object.fromEntries(ages.map((h) => [h, follow(seed, end, h, inside, children)])),
    seedParents: seed.filter((r) => children(r.id).length).length,
    seedDirectLinks: links.filter((l) => byId.get(l.parent).donor != null).length,
    directLinks: links.length,
    after600: links.filter((l) => l.age >= period).length,
    retained: links.filter((l) => l.retained).length,
    censored: links.filter((l) => l.retained === null).length,
    examples: links.slice(0, 8),
  };
}

// R136 required incident light >= .08 + .16 * dormancy at the seed.
// R137 records the actual pre-debit water and light. The surrounding box
// may be in another light class, or excluded from the shelf altogether.
function emergence(rows, end, children) {
  const out = {};
  for (const r of rows)
    if (!r.initial && r.donor != null) {
      const q = r.opening,
        j = r.journey;
      const group = (q?.light < 0.08 ? 'low' : 'other') + (r.green ? 'Green' : 'NoGreen');
      const c = (out[group] ??= {
        sprouts: 0,
        shelf: 0,
        slope: 0,
        offshore: 0,
        repeated: 0,
        solar: 0,
        paid: 0,
        mixed: 0,
        journeys: 0,
        flightTicks: 0,
        waitingTicks: 0,
        eligible600: 0,
        alive600: 0,
        eligible1200: 0,
        alive1200: 0,
        parents1200: 0,
        parentsEver: 0,
      });
      c.sprouts++;
      c[depthBand(r.visits[0].depth)]++;
      if (j?.length === 15) {
        c.journeys++;
        c.flightTicks += j[8] - j[3];
        c.waitingTicks += j[12] - j[8];
        if (j[11] > 1) c.repeated++;
      }
      if (q) {
        c.solar += q.solar;
        c.paid += q.paid;
        if (q.solar > 0 && q.paid > 0) c.mixed++;
      }
      if (children(r.id).length) c.parentsEver++;
      for (const age of [600, 1200])
        if (r.born + age <= end) {
          c['eligible' + age]++;
          if (at(r, r.born + age)) c['alive' + age]++;
          if (age === 1200 && children(r.id).some((b) => b.born <= r.born + age)) c.parents1200++;
        }
    }
  return out;
}

export function recruitmentSummary(rows, end) {
  const children = family(rows),
    byId = new Map(rows.map((r) => [r.id, r]));
  assert.equal(byId.size, rows.length);
  const result = { emergence: emergence(rows, end, children) };
  for (const [name, inside] of Object.entries(zones)) result[name] = habitat(rows, end, inside, children, byId);
  return result;
}

export async function auditRecruitment(w, { ticks = 7200, checkTick, expect, details = false, observe } = {}) {
  const start = w.tick,
    end = start + ticks,
    at = checkTick ?? end;
  assert.ok(w.habitat === 'archipelago' && w.rules >= 136);
  assert.ok(
    Number.isSafeInteger(ticks) &&
      ticks > 0 &&
      Number.isSafeInteger(end) &&
      Number.isSafeInteger(at) &&
      at > start &&
      at <= end,
  );
  const audit = ledger(w),
    grid = w.state.spatialGrid,
    keys = Object.keys(audit.hooks);
  assert.ok(
    keys.every((k) => !(k in grid)),
    'Use a dedicated world',
  );
  for (const key of keys) Object.defineProperty(grid, key, { value: audit.hooks[key], configurable: true });
  let check;
  const gpu = !!w.fluid.solver;
  try {
    while (w.tick < end) {
      await advance(w, gpu);
      audit.step();
      if (w.tick === at) {
        check = await digest(w);
        if (expect) assert.equal(check, expect, 'Independent checkpoint mismatch');
      }
      if ((w.tick - start) % period === 0) await observe?.(w);
    }
  } finally {
    for (const key of keys) delete grid[key];
  }
  const { rows, patches } = audit.finish();
  return {
    seed: w.seed,
    scale: w.scale,
    rules: w.rules,
    start,
    end,
    at,
    check,
    hash: at === end ? check : await digest(w),
    patches,
    summary: recruitmentSummary(rows, end),
    ...(details && { rows }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({
    options: {
      resume: { type: 'string' },
      ticks: { type: 'string' },
      expect: { type: 'string' },
      'check-tick': { type: 'string' },
      'native-gpu': { type: 'boolean' },
      details: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (v.help || !v.resume) {
    console.error(
      'node scripts/audit-recruitment.mjs --resume WORLD.ngz [--ticks 7200 --native-gpu --check-tick T --expect HASH --details]',
    );
    if (!v.help) process.exitCode = 1;
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu);
      console.log(
        JSON.stringify(
          await auditRecruitment(w, {
            ticks: Number(v.ticks ?? 7200),
            expect: v.expect,
            checkTick: v['check-tick'] ? Number(v['check-tick']) : undefined,
            details: v.details,
          }),
        ),
      );
    } finally {
      w.dispose();
    }
  }
}
