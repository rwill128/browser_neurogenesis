// Follow individual objects, never the nearest object in a later frame.
// node scripts/audit-particle-encounters.mjs --resume WORLD.ngz --id 966 --ticks 1200 --native-gpu
// An eye sample precedes the body's integration and feeding within a tick.
// "Prior" requires an earlier tick. Histories are left-censored at enrollment.
// A sighting alone cannot establish that a controller noticed or pursued food.
// Source numbers are local to one run, shared across its subjects. Counts are
// per animal and per object except eyeSamples (one per eye-tick) and bites
// (one per positive transfer). A partially eaten particle keeps its identity.
// "Plankton" means ordinary, non-detritus particles. initialFraction describes
// the material available to this animal just before its first paid bite.
import assert from 'node:assert/strict';
import { advance, digest } from './replay-world.mjs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { MAX_PARTICLE_RADIUS } from '../sim-server/public/full-sim/js/classes/Particle.js';
import { binRuns, nearestImage, wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { seedState } from '../sim-server/public/observatory/seed-state.mjs';
import { touchSeed } from '../sim-server/public/observatory/seedFeeding.mjs';
import { SEED_RADIUS } from '../sim-server/public/observatory/seedTravel.mjs';

const kindOf = s => s.kind === 'seed' ? 'seed' : s.detritusEnergy === undefined ? 'plankton' : 'detritus';
const xy = s => s.kind === 'seed' ? s : s.pos;
const gap = (a, b, w) => Math.hypot(wrapDelta(a.x - b.x, w.width), wrapDelta(a.y - b.y, w.height));

// Match the exact accepted range AND bearing. No search by rounded position,
// walkKey, pigment alone or inferred visibility. A coincident tie is unknown.
export function identify(eye, candidates, world, radius) {
  const { x, y } = eye.pos;
  let match = null;
  for (const s of candidates) {
    const seed = s.kind === 'seed';
    if (seed !== (eye.eyeSeedCoat >= 0) ||
        (seed ? s.consumed || s.coat !== eye.eyeSeedCoat : s.life <= 0)) continue;
    const p = xy(s);
    const dx = nearestImage(p.x, x, world.width) - x, dy = nearestImage(p.y, y, world.height) - y;
    if (Math.sqrt(dx * dx + dy * dy) / radius !== eye.nearestTargetMagnitude ||
        Math.atan2(dy, dx) !== eye.nearestTargetDirection) continue;
    if (match && match !== s) return null;
    match = s;
  }
  return match;
}

// Split the change in center-to-center distance equally over the two possible
// orders of endpoint displacement. Positive amounts close the gap. A passively
// drifting or flexing mouth can move just as far as a propelled one.
export function approach(w, startMouth, startFood, mouth, food) {
  const initial = gap(startMouth, startFood, w), final = gap(mouth, food, w);
  const foodFirst = gap(startMouth, food, w), mouthFirst = gap(mouth, startFood, w);
  const foodClosure = ((initial - foodFirst) + (mouthFirst - final)) / 2;
  return { initial, final, foodClosure, mouthClosure: initial - final - foodClosure,
    mouthTravel: gap(startMouth, mouth, w), foodTravel: gap(startFood, food, w) };
}

const counts = () => ({
  eyeSamples: 0, seen: 0, contacted: 0, eaten: 0, bites: 0, energy: 0,
  priorSight: 0, sameTickOnly: 0, noSight: 0, sawBeforeFirstContact: 0,
});

export function observer(w, body, tag) {
  const initial = body.energyGainedFromEating, initialSeed = body.observation.seedIntake ?? 0;
  const r = {
    id: body.id, parent: body.parentBodyId ?? null, donor: body.pollenParentId ?? null,
    age: body.absoluteAgeTicks, observedTicks: 0, death: null, eyeSamples: 0, blank: 0, unresolved: 0,
    plankton: counts(), detritus: counts(), seed: counts(), meals: [], targets: [],
  };
  const records = new WeakMap();
  function record(s) {
    let entry = records.get(s);
    if (!entry) {
      const row = { source: tag(s), kind: kindOf(s), walkKey: s.walkKey, firstSight: null, lastSight: null,
        sightTicks: 0, firstContact: null, lastContact: null, contactTicks: 0, bites: 0 };
      r.targets.push(row);
      records.set(s, entry = { row });
    }
    return entry;
  }
  function look(eye, s) {
    r.eyeSamples++;
    if (!eye.seesTarget) {
      r.blank++;
      return;
    }
    if (!s) {
      r.unresolved++;
      return;
    }
    const a = record(s), t = a.row, p = xy(s);
    const c = r[t.kind];
    c.eyeSamples++;
    if (t.lastSight === w.tick) return;
    t.sightTicks++;
    a.previous = t.lastSight;
    t.lastSight = w.tick;
    if (t.firstSight !== null) return;
    c.seen++;
    t.firstSight = w.tick;
    t.distance = gap(eye.pos, p, w);
    t.firstEye = eye.policyOrigin;
    t.firstSignal = eye.eyeTransmission;
    t.positionAtSight = { x: p.x, y: p.y };
    a.center = body.getAveragePosition();
    t.controllerAtSight = !!body.brain?.brainNode?.neuronData?.isBrain;
    a.mouths = new WeakMap();
    let minGap = Infinity;
    for (const m of body.massPoints) {
      if (m.nodeType !== N.EATER && !(t.kind === 'seed' && m.nodeType === N.PREDATOR)) continue;
      a.mouths.set(m, { x: m.pos.x, y: m.pos.y });
      minGap = Math.min(minGap, gap(m.pos, p, w) - m.radius - (t.kind === 'seed' ? SEED_RADIUS : s.radius));
    }
    t.gapAtFirstSight = Number.isFinite(minGap) ? minGap : null;
  }
  function contact(s) {
    const a = record(s), t = a.row;
    if (t.kind !== 'seed') a.available = s.foodFraction ?? 1;
    if (t.lastContact === w.tick) return;
    t.contactTicks++;
    t.lastContact = w.tick;
    if (t.firstContact === null) {
      t.firstContact = w.tick;
      r[t.kind].contacted++;
    }
  }
  function bite(mouth, s, amount) {
    const a = record(s), t = a.row, c = r[t.kind];
    assert.equal(t.lastContact, w.tick, 'Payment without a measured contact');
    const prior = t.lastSight === w.tick ? a.previous : t.lastSight;
    const sight = prior != null ? 'priorSight' : t.lastSight === w.tick ? 'sameTickOnly' : 'noSight';
    if (!t.bites) {
      c.eaten++;
      if (t.kind !== 'seed') t.initialFraction = a.available;
      c[sight]++;
      if (t.firstSight !== null && t.firstSight < t.firstContact) c.sawBeforeFirstContact++;
    }
    const origin = a.mouths?.get(mouth);
    let movement;
    if (origin && !t.bites && t.kind !== 'seed') {
      movement = approach(w, origin, t.positionAtSight, mouth.pos, s.pos);
      movement.centerTravel = gap(a.center, body.getAveragePosition(), w);
      movement.mouthAtSight = origin;
      movement.mouthAtBite = { x: mouth.pos.x, y: mouth.pos.y };
    }
    const p = xy(s);
    r.meals.push({ tick: w.tick, source: t.source, kind: t.kind, amount, mouth: mouth.policyOrigin,
      x: p.x, y: p.y, repeat: t.bites > 0, sight, firstSight: t.firstSight, prior, firstContact: t.firstContact,
      seenThisTick: t.lastSight === w.tick, gapAtFirstSight: t.gapAtFirstSight, movement });
    t.bites++;
    c.bites++;
    c.energy += amount;
  }
  function afterStep() {
    if (r.death !== null) return;
    r.observedTicks++;
    if (!w.living.has(body.id)) r.death = w.tick;
  }
  function finish() {
    const close = (x, y) => Math.abs(x - y) < 1e-8 * Math.max(1, x, y);
    assert(close(body.energyGainedFromEating - initial, r.plankton.energy + r.detritus.energy + r.seed.energy));
    assert(close((body.observation.seedIntake ?? 0) - initialSeed, r.seed.energy));
    return r;
  }
  return { look, contact, bite, afterStep, finish };
}

// Use the live split grid, excluding shed tissue which enters the particle
// array during this pass but only joins the search grid on the next tick.
function nearby(w, pos, radius, runs, out) {
  const grid = w.state.spatialGrid, { x, y } = pos;
  const n = binRuns(runs, x - radius, y - radius, x + radius, y + radius, w.width, w.height, config.GRID_CELL_SIZE);
  out.length = 0;
  for (let i = 0; i < n; i += 2) for (let k = runs[i]; k <= runs[i + 1]; k++) {
    const bin = grid[k];
    if (!bin) continue;
    for (let j = grid.pointCounts[k]; j < bin.length; j++) {
      const s = bin[j].particleRef;
      if (s.life > 0) out.push(s);
    }
  }
  return out;
}

function attach(w, tracked) {
  const meals = w.dispersal.meals;
  const { reset, index, touch } = meals;
  const seeds = [], from = new WeakMap(), runs = [], particles = [];
  meals.reset = function (...args) {
    seeds.length = 0;
    return reset(...args);
  };
  meals.index = function (i, m, x, y) {
    seeds.push(m);
    from.set(m, { x: nearestImage(x, m.x, w.width), y: nearestImage(y, m.y, w.height) });
    return index(i, m, x, y);
  };
  // Seeds use swept contact and can pay several meals. Only inspect the
  // provision of actual contacts. Reading seedState never wakes an embryo.
  meals.touch = function (body, p, x, y) {
    const o = tracked.get(body);
    if (!o) return touch(body, p, x, y);
    const hits = [];
    for (const s of seeds) {
      if (s.consumed || s.leaving === body.id) continue;
      const old = from.get(s);
      const mx = nearestImage(s.x, x, w.width), my = nearestImage(s.y, y, w.height);
      const sx = old.x + (mx - s.x), sy = old.y + (my - s.y);
      if (!touchSeed(p, x, y, { x: mx, y: my }, sx, sy)) continue;
      o.contact(s);
      hits.push([s, seedState(s).creatureEnergy]);
    }
    touch(body, p, x, y);
    for (const [s, before] of hits) {
      const amount = before - seedState(s).creatureEnergy;
      if (amount > 0) o.bite(p, s, amount);
    }
  };
  for (const [body, o] of tracked) {
    const eyes = body._updateEyeNodes, finalize = body._finalizeUpdateAndCheckStability;
    Object.defineProperties(body, {
      _updateEyeNodes: { configurable: true, value(...args) {
        eyes.apply(this, args);
        for (const eye of this.massPoints) {
          if (eye.nodeType !== N.EYE || eye.eyeTargetType !== EyeTargetType.PARTICLE) continue;
          const r = config.EYE_DETECTION_RADIUS;
          const targets = eye.seesTarget && (eye.eyeSeedCoat >= 0 ? seeds : nearby(w, eye.pos, r, runs, particles));
          o.look(eye, targets && identify(eye, targets, w, r));
        }
      } },
      _finalizeUpdateAndCheckStability: { configurable: true, value(...args) {
        if (!this.isUnstable) for (const m of this.massPoints) {
          if (m.nodeType !== N.EATER) continue;
          for (const s of nearby(w, m.pos, m.radius + MAX_PARTICLE_RADIUS, runs, particles)) {
            const dx = wrapDelta(m.pos.x - s.pos.x, w.width), dy = wrapDelta(m.pos.y - s.pos.y, w.height);
            const reach = m.radius + s.radius;
            if (dx * dx + dy * dy <= reach * reach) o.contact(s);
          }
        }
        return finalize.apply(this, args);
      } },
      onParticleBite: { configurable: true, value: o.bite },
    });
  }
  return () => {
    Object.assign(meals, { reset, index, touch });
    for (const body of tracked.keys()) {
      delete body._updateEyeNodes;
      delete body._finalizeUpdateAndCheckStability;
      delete body.onParticleBite;
    }
  };
}

export async function auditEncounters(w, ids, ticks) {
  assert(w.rules >= 99 && Number.isSafeInteger(ticks) && ticks > 0);
  assert(ids.length > 0 && ids.every(Number.isSafeInteger) && new Set(ids).size === ids.length);
  const start = w.tick, initial = await digest(w), gpu = !!w.fluid.solver;
  const tags = new WeakMap(), tracked = new Map();
  let next = 1;
  function tag(s) {
    if (!tags.has(s)) tags.set(s, next++);
    return tags.get(s);
  }
  for (const id of ids) {
    const b = w.living.get(id);
    assert(b, 'Unknown resident #' + id);
    tracked.set(b, observer(w, b, tag));
  }
  const restore = attach(w, tracked);
  try {
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      for (const o of tracked.values()) o.afterStep();
    }
  } finally {
    restore();
  }
  return { start, end: w.tick, seed: w.seed, rules: w.rules, initial, digest: await digest(w),
    subjects: Array.from(tracked.values(), o => o.finish()) };
}

async function main() {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string', multiple: true }, ticks: { type: 'string' },
    'native-gpu': { type: 'boolean' }, expect: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id?.length) {
    console.error('node scripts/audit-particle-encounters.mjs --resume WORLD.ngz --id 966 [--id 1354] [--ticks 1200] [--native-gpu] [--expect SHA256]');
    if (!v.help) process.exitCode = 1;
    return;
  }
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    const result = await auditEncounters(w, v.id.map(Number), Number(v.ticks ?? 1200));
    if (v.expect) assert.equal(result.digest, v.expect);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    w.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
