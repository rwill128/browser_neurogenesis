#!/usr/bin/env node
// All births with a full calendar window, including animals that die early.
// No food identity, proximity or outcome from the observer enters the world.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { MAX_PARTICLE_RADIUS } from '../sim-server/public/full-sim/js/classes/Particle.js';
import { motorFlow } from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { looseStock } from '../sim-server/public/full-sim/js/classes/plankton.mjs';
import { incidentLight } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { binRuns, wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { approach } from '../sim-server/public/observatory/foodHistory.mjs';
import { effectiveLight } from '../sim-server/public/observatory/epochs.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { depthBand } from './audit-depth.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const tile = (f, x, y) => f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
const depth = (w, { x, y }) => w.state.depthField[tile(w.fluid, x, y)];
const copy = (p) => ({ x: p.pos.x, y: p.pos.y });
const isMouth = (p) => p.nodeType === N.EATER && !p.detached;
const isMotor = (p) => p.nodeType === N.JET || p.nodeType === N.SWIMMER;

// The same split grid as the feeding pass. Recently shed scrap does not
// become accessible until the solver indexes it. Count each disk once
// per mouth, including across a shortened last bin at a periodic seam.
export function nearMouth(w, m, visit, runs = [], size = config.GRID_CELL_SIZE, radius = m.radius) {
  const grid = w.state.spatialGrid,
    { x, y } = m.pos,
    R = 7 * radius + MAX_PARTICLE_RADIUS;
  const n = binRuns(runs, x - R, y - R, x + R, y + R, w.width, w.height, size);
  for (let i = 0; i < n; i += 2)
    for (let k = runs[i]; k <= runs[i + 1]; k++) {
      const bin = grid[k];
      if (!bin) continue;
      for (let j = grid.pointCounts[k]; j < bin.length; j++) {
        const q = bin[j].particleRef;
        if (!(q.life > 0) || q.isEaten) continue;
        const dx = wrapDelta(q.pos.x - x, w.width),
          dy = wrapDelta(q.pos.y - y, w.height);
        // An edge gap of three diameters is a center distance of seven
        // mouth radii plus the current, possibly reduced, grain radius.
        const d2 = dx * dx + dy * dy;
        if (d2 <= (7 * radius + q.radius) ** 2) visit(q, (Math.sqrt(d2) - radius - q.radius) / (2 * radius));
      }
    }
}

function start(w, b) {
  const { x, y } = b.observation.path,
    z = depth(w, { x, y });
  const r = {
    id: b.id,
    born: w.tick,
    x,
    y,
    depth: z,
    band: depthBand(z),
    seed: b.pollenParentId != null,
    mouths: b.massPoints.filter(isMouth).length,
    motors: b.massPoints.filter(isMotor).length,
    foodEyes: b.massPoints.filter((p) => p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.PARTICLE)
      .length,
    brain: !!b.brain?.brainNode?.neuronData?.weightsHH,
    initial: b.creatureEnergy,
    ticks: 0,
    offshore: 0,
    death: null,
    passes: 0,
    motorTicks: 0,
    flowTicks: 0,
    mouthTicks: 0,
    eyeSamples: 0,
    lightSum: 0,
    near3Ticks: 0,
    near1Ticks: 0,
    near3MouthTicks: 0,
    near1MouthTicks: 0,
    fullTicks: 0,
    targets: [],
  };
  return { r, particles: new WeakMap(), sights: new WeakMap(), byMouth: new WeakMap() };
}

function expose(w, b, o, runs) {
  const { r, particles, sights, byMouth } = o;
  const sky = effectiveLight(w);
  r.passes++;
  const room = b.currentMaxEnergy - b.creatureEnergy;
  if (room <= 0) r.fullTicks++;
  let any3 = false,
    any1 = false;
  for (const m of b.massPoints)
    if (isMouth(m)) {
      const { x, y } = m.pos;
      r.mouthTicks++;
      r.lightSum += incidentLight(w.fluid, w.state.lightField[tile(w.fluid, x, y)], x, y) * sky;
      let first = byMouth.get(m);
      if (!first) byMouth.set(m, (first = new WeakMap()));
      let in3 = false,
        in1 = false;
      nearMouth(
        w,
        m,
        (q, gap) => {
          in3 = true;
          if (gap <= 1) in1 = true;
          let e = particles.get(q);
          if (!e) {
            e = {
              first: w.tick,
              key: q.walkKey,
              detritus: q.detritusEnergy !== undefined,
              stock: looseStock(q),
              room,
              gap,
              one: null,
              contact: null,
              touchCount: 0,
              paid: null,
              bites: 0,
              energy: 0,
            };
            particles.set(q, e);
            r.targets.push(e);
          } else if (e.first === w.tick) e.gap = Math.min(gap, e.gap);
          if (gap <= 1) e.one ??= w.tick;
          // Save a different start for each physical mouth, even when
          // multiple cells touch or watch the same partially eaten object.
          if (!first.has(q)) first.set(q, { tick: w.tick, m: copy(m), q: copy(q), gap });
          if (sights.has(q)) e.sight = sights.get(q);
        },
        runs,
        config.GRID_CELL_SIZE,
        mouthRadius(w, b, m),
      );
      if (in3) {
        any3 = true;
        r.near3MouthTicks++;
      }
      if (in1) {
        any1 = true;
        r.near1MouthTicks++;
      }
    }
  if (any3) r.near3Ticks++;
  if (any1) r.near1Ticks++;
}

function observe(w, active) {
  const runs = [];
  return {
    sight(b, eye, q) {
      const o = active.get(b);
      if (!o) return;
      o.r.eyeSamples++;
      if (!o.sights.has(q)) o.sights.set(q, w.tick);
    },
    feeding(b) {
      const o = active.get(b);
      if (o) expose(w, b, o, runs);
    },
    contact(b, m, q) {
      const o = active.get(b);
      if (!o) return;
      const e = o.particles.get(q);
      assert.ok(e?.one != null, 'Contact outside the observed feeding pass');
      e.touchCount++;
      if (e.contact === null) {
        e.contact = w.tick;
        e.firstRoom = b.currentMaxEnergy - b.creatureEnergy;
        const first = o.byMouth.get(m).get(q);
        if (first.tick < w.tick && first.gap > 0) {
          e.approach = { from: first.tick, gap: first.gap, ...approach(w, first.m, first.q, m.pos, q.pos) };
        }
      }
    },
    bite(b, m, q, paid) {
      const o = active.get(b);
      if (!o) return;
      const e = o.particles.get(q);
      assert.ok(e?.contact != null && paid > 0);
      e.paid ??= w.tick;
      e.energy += paid;
      e.bites++;
    },
  };
}

function close(b, r) {
  const sum = (...names) => names.reduce((s, k) => s + b['energyCostFrom' + k + 'Nodes'], 0);
  const motion = sum('Jet', 'Swimmer') + (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0);
  const maintenance =
    motion +
    sum(
      'Base',
      'Eye',
      'Neuron',
      'Emitter',
      'Eater',
      'Predator',
      'Photosynthetic',
      'Grabbing',
      'Attractor',
      'Repulsor',
    );
  const plankton = r.targets.reduce((s, e) => s + (e.detritus ? 0 : e.energy), 0);
  const detritus = r.targets.reduce((s, e) => s + (e.detritus ? e.energy : 0), 0);
  const seeds = b.observation.seedIntake ?? 0;
  assert.ok(Math.abs(b.energyGainedFromEating - plankton - detritus - seeds) < 1e-6, 'Intake mismatch');
  Object.assign(r, {
    reserve: b.creatureEnergy,
    maintenance,
    motion,
    plankton,
    detritus,
    seeds,
    light: b.energyGainedFromPhotosynthesis,
    prey: b.energyGainedFromPredation,
  });
}

// First contact, first payment and the number of actual transfers are
// different observations. Partial depletion preserves the grain identity.
function receipts() {
  return {
    near3: 0,
    near1: 0,
    touched: 0,
    fullAtTouch: 0,
    paid: 0,
    bites: 0,
    energy: 0,
    firstStock: 0,
    seenBeforeTouch: 0,
    approaches: 0,
    foodLed: 0,
    mouthLed: 0,
    foodClosure: 0,
    mouthClosure: 0,
  };
}

export function foragingTotals(rows) {
  const c = {
    animals: rows.length,
    bornWithMouth: 0,
    withMotor: 0,
    recurrent: 0,
    withEye: 0,
    withFlow: 0,
    died: 0,
    noPlanktonNear: 0,
    noPlanktonPaid: 0,
    plankton: receipts(),
    detritus: receipts(),
  };
  const fields = [
    'ticks',
    'passes',
    'mouthTicks',
    'motorTicks',
    'flowTicks',
    'near3Ticks',
    'near1Ticks',
    'near3MouthTicks',
    'near1MouthTicks',
    'fullTicks',
    'lightSum',
    'seeds',
    'light',
    'prey',
    'maintenance',
    'motion',
  ];
  for (const k of fields) c[k] = 0;
  for (const r of rows) {
    c.bornWithMouth += +(r.mouths > 0);
    c.withMotor += +(r.motors > 0);
    c.recurrent += +r.brain;
    c.withEye += +(r.foodEyes > 0);
    c.withFlow += +(r.flowTicks > 0);
    c.died += +(r.death != null);
    for (const k of fields) c[k] += r[k];
    if (!r.targets.some((e) => !e.detritus)) c.noPlanktonNear++;
    if (!r.plankton) c.noPlanktonPaid++;
    for (const e of r.targets) {
      const g = e.detritus ? c.detritus : c.plankton;
      g.near3++;
      g.firstStock += e.stock;
      if (e.one !== null) g.near1++;
      if (e.contact !== null) {
        g.touched++;
        if (e.firstRoom <= 0) g.fullAtTouch++;
      }
      if (e.paid === null) continue;
      g.paid++;
      g.energy += e.energy;
      g.bites += e.bites;
      if (e.sight !== undefined && e.sight < e.contact) g.seenBeforeTouch++;
      const a = e.approach;
      if (!a) continue;
      g.approaches++;
      g.foodClosure += a.foodClosure;
      g.mouthClosure += a.mouthClosure;
      if (a.foodClosure > a.mouthClosure) g.foodLed++;
      if (a.foodClosure < a.mouthClosure) g.mouthLed++;
    }
  }
  return c;
}

// Nearest unused shelf control in the same world. No later observation
// (including how long either lives or whether either eats) selects a pair.
export function pairShelf(w, rows, matchAnatomy = true) {
  const used = new Set(),
    pairs = [];
  const shelf = rows.filter((b) => b.mouths > 0 && b.band === 'shelf');
  const deep = rows
    .filter((b) => b.mouths > 0 && b.band === 'offshore')
    .sort((a, b) => a.born - b.born || a.id - b.id);
  for (const a of deep) {
    let best,
      distance = Infinity;
    for (const b of shelf) {
      if (used.has(b) || Math.abs(b.born - a.born) > 600) continue;
      if (matchAnatomy && (a.mouths !== b.mouths || a.brain !== b.brain || !!a.motors !== !!b.motors)) continue;
      const d = Math.hypot(wrapDelta(a.x - b.x, w.width), wrapDelta(a.y - b.y, w.height));
      if (d <= 600 && (d < distance || (d === distance && b.id < best.id))) {
        best = b;
        distance = d;
      }
    }
    if (best) {
      used.add(best);
      pairs.push({ offshore: a, shelf: best, distance });
    }
  }
  return pairs;
}

export function foragingSummary(w, rows) {
  const report = {};
  for (const band of ['offshore', 'slope', 'shelf']) {
    const all = rows.filter((r) => r.band === band);
    report[band] = { all: foragingTotals(all), mouths: foragingTotals(all.filter((r) => r.mouths > 0)) };
  }
  for (const k of ['nearby', 'matched']) {
    const pairs = pairShelf(w, rows, k === 'matched');
    report[k] = {
      offshore: foragingTotals(pairs.map((p) => p.offshore)),
      shelf: foragingTotals(pairs.map((p) => p.shelf)),
      pairs: pairs.map((p) => [p.offshore.id, p.shelf.id, p.distance]),
    };
  }
  return report;
}

export async function auditForaging(w, { ticks = 3600, age = 600, expect, checkTick, details = false } = {}) {
  const from = w.tick,
    end = from + ticks,
    at = checkTick ?? end;
  assert.ok(
    w.rules >= 136 &&
      w.habitat === 'archipelago' &&
      [end, ticks, age, at].every(Number.isSafeInteger) &&
      age > 0 &&
      age < ticks &&
      at > from &&
      at <= end,
  );
  const rows = [],
    active = new Map(),
    grid = w.state.spatialGrid,
    gpu = !!w.fluid.solver;
  assert.ok(!('observeFood' in grid), 'Use a dedicated world');
  Object.defineProperty(grid, 'observeFood', { value: observe(w, active), configurable: true });
  const births = w.births;
  let excluded = 0,
    check;
  try {
    while (w.tick < end) {
      await advance(w, gpu);
      for (const [b, { r }] of active) {
        r.ticks++;
        const dead = w.living.get(b.id) !== b;
        if (dead) r.death = w.tick;
        else if (depth(w, b.observation.path) >= 0.82) r.offshore++;
        // A terminal energy check can end the step before resetting last
        // tick's motor readout. Restrict these two counters to live snapshots.
        if (!dead) {
          let motor = false,
            flow = false;
          for (const p of b.massPoints)
            if (isMotor(p)) {
              motor = true;
              const f = motorFlow(p);
              if (f && (f.x || f.y)) flow = true;
            }
          if (motor) r.motorTicks++;
          if (flow) r.flowTicks++;
        }
        if (dead || r.ticks === age) {
          close(b, r);
          active.delete(b);
        }
      }
      for (const b of w.population)
        if (b.observation.tick === w.tick) {
          if (w.tick + age > end) {
            excluded++;
            continue;
          }
          const o = start(w, b);
          rows.push(o.r);
          active.set(b, o);
        }
      if (w.tick === at) {
        check = await digest(w);
        if (expect) assert.equal(check, expect, 'Reference digest mismatch');
      }
    }
  } finally {
    delete grid.observeFood;
  }
  assert.equal(active.size, 0);
  assert.equal(rows.length + excluded, w.births - births);
  return {
    seed: w.seed,
    rules: w.rules,
    scale: w.scale,
    width: w.width,
    height: w.height,
    from,
    end,
    at,
    check,
    hash: at === end ? check : await digest(w),
    age,
    excluded,
    summary: foragingSummary(w, rows),
    ...(details && { rows }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({
    options: {
      resume: { type: 'string' },
      ticks: { type: 'string' },
      age: { type: 'string' },
      'native-gpu': { type: 'boolean' },
      'check-tick': { type: 'string' },
      expect: { type: 'string' },
      details: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (v.help || !v.resume) {
    console.error(
      'node scripts/audit-foraging.mjs --resume WORLD.ngz [--native-gpu --ticks 3600 --age 600 --check-tick T --expect HASH --details]',
    );
    if (!v.help) process.exitCode = 1;
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu);
      console.log(
        JSON.stringify(
          await auditForaging(w, {
            ticks: Number(v.ticks ?? 3600),
            age: Number(v.age ?? 600),
            checkTick: v['check-tick'] ? Number(v['check-tick']) : undefined,
            expect: v.expect,
            details: v.details,
          }),
        ),
      );
    } finally {
      w.dispose();
    }
  }
}
