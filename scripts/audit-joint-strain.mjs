// Offline observations only. No sensor, force or reward is written to the world.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const limits = { strain: .01, rate: .001, change: .001 };

// The whole body occupies one continuous image, including across a seam.
// prevPos represents momentum after constraints. Its projected displacement
// is distinct from the actual change in spring length since the previous pose.
// The returned record is reused on the next observation of this same spring.
export function jointReading(s, history, tick) {
  const { p1: a, p2: b, restLength: rest } = s;
  const x = a.pos.x - b.pos.x, y = a.pos.y - b.pos.y;
  const l = Math.sqrt(x*x + y*y), strain = l/rest - 1;
  const dx = (a.pos.x - a.prevPos.x) - (b.pos.x - b.prevPos.x);
  const dy = (a.pos.y - a.prevPos.y) - (b.pos.y - b.prevPos.y);
  const rate = l > 1e-8 ? (x*dx + y*dy)/(l*rest) : null;
  let r = history.get(s);
  if (!r) {
    r = {};
    history.set(s, r);
  }
  const same = r.tick === tick - 1 && r.rest === rest &&
    ((r.a === a && r.b === b) || (r.a === b && r.b === a));
  r.change = same ? strain - r.strain : null;
  r.priorRate = same ? r.rate : null;
  r.tick = tick;
  r.a = a;
  r.b = b;
  r.rest = rest;
  r.strain = strain;
  r.rate = rate;
  return r;
}

// Stream counts and sums. Each magnitude has its own denominator, so new
// links and unresolved axes never enter the mean as quiet observations.
function group() {
  return { samples: 0, strain: metric(), rate: metric(), change: metric() };
}
function metric() {
  return { n: 0, sum: 0, above: 0, peak: 0 };
}
function add(m, v, threshold) {
  if (v === null) return;
  const x = Math.abs(v);
  m.n++;
  m.sum += x;
  if (x >= threshold) m.above++;
  if (x > m.peak) m.peak = x;
}
function sample(g, r) {
  g.samples++;
  add(g.strain, r.strain, limits.strain);
  add(g.rate, r.rate, limits.rate);
  add(g.change, r.change, limits.change);
}

function incident(c, r, active) {
  c.linked = true;
  if (active) c.active = true;
  c.strain = Math.max(c.strain ?? 0, Math.abs(r.strain));
  if (r.rate !== null) c.rate = Math.max(c.rate ?? 0, Math.abs(r.rate));
  if (r.change !== null) c.change = Math.max(c.change ?? 0, Math.abs(r.change));
}

// Does the outgoing axial velocity anticipate the next tick's geometric
// change on this very link? No extrapolation across a missing observation.
function followRate(m, row) {
  if (row.priorRate === null || Math.abs(row.priorRate) < limits.rate) return;
  m.n++;
  if (row.priorRate * row.change > 0) m.sameSign++;
  if (Math.abs(row.change) >= limits.change) m.moved++;
}

export async function auditJointStrain(w, { ticks, expect } = {}) {
  assert.equal(w.rules, 136, 'Use an R136 world');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const start = w.tick, grid = w.state.spatialGrid, gpu = !!w.fluid.solver;
  const edges = new WeakMap(), cells = new WeakMap(), drift = new WeakMap();
  const groups = names => Object.fromEntries(names.map(k => [k, group()]));
  const links = groups(['rigid', 'tension', 'otherSoft']);
  const local = groups(['all', 'controlled', 'uncontrolled', 'ordinary', 'fangStrike', 'fangOther',
    'target', 'paid', 'noPayment', 'beforeStrike', 'strikeOnset', 'afterStrike', 'pushingMotor', 'tension', 'coasting']);
  const following = { n: 0, sameSign: 0, moved: 0 };
  const events = { strikes: 0, paid: 0, pushes: 0, cells: 0, isolated: 0, decisions: 0,
    verifiedColumns: 0, samePose: 0 };
  let example = null;
  const firing = new Set(), pushing = new Set(), struck = new Map();
  const FANG = 1, TARGET = 2, PAID = 4;
  const hooks = {
    observeStrike(attacker, prey, fang, target, paid) {
      events.strikes++;
      if (paid > 0) events.paid++;
      struck.set(fang, (struck.get(fang) || 0) | FANG | (paid > 0 ? PAID : 0));
      struck.set(target, (struck.get(target) || 0) | TARGET | (paid > 0 ? PAID : 0));
    },
    observeRecoil(b, p, x, y) {
      if (!x && !y) return;
      events.pushes++;
      firing.add(p);
      pushing.add(b);
    },
    observeFood: {
      sight() {}, bite() {},
      decision(brain, input) {
        events.decisions++;
        let i = config.NEURAL_INPUT_SIZE_BASE;
        for (const s of brain.softBody.springs) {
          const { p1, p2, restLength } = s;
          const x = p1.pos.x - p2.pos.x, y = p1.pos.y - p2.pos.y;
          const value = Math.tanh(Math.sqrt(x*x + y*y)/restLength - 1);
          assert.equal(input[i++], value, 'Unexpected strain input at the actual decision');
          const previous = edges.get(s);
          if (previous?.tick === w.tick - 1 && Math.tanh(previous.strain) === value) events.samePose++;
          events.verifiedColumns++;
        }
      },
    },
  };

  function observe(b) {
    const tick = w.tick;
    let quiet = !pushing.has(b), dx = 0, dy = 0, mass = 0;
    for (const p of b.massPoints) {
      if (p.detached) continue;
      let c = cells.get(p);
      if (!c) {
        c = {};
        cells.set(p, c);
      }
      c.linked = c.active = false;
      c.strain = c.rate = c.change = null;
      if (p.isFixed || p.isGrabbing || p.impactLoad || p.reefContact || p.feedingContact || struck.has(p) ||
          ((p.nodeType === N.ATTRACTOR || p.nodeType === N.REPULSOR) && p.currentExertionLevel > .01)) quiet = false;
      dx += p.mass * (p.pos.x - p.prevPos.x);
      dy += p.mass * (p.pos.y - p.prevPos.y);
      mass += p.mass;
    }
    for (const s of b.springs) {
      if (s.detached || s.p1.detached || s.p2.detached) continue;
      const r = jointReading(s, edges, tick), active = s.muscleTension > 0;
      if (active) quiet = false;
      sample(s.isRigid ? links.rigid : active ? links.tension : links.otherSoft, r);
      followRate(following, r);
      incident(cells.get(s.p1), r, active);
      incident(cells.get(s.p2), r, active);
    }
    // Three consecutive quiet ticks with moving center of mass. Water,
    // stored momentum and passive spring forces can still drive the body.
    const streak = quiet && dx*dx + dy*dy > .0001*mass*mass ? (drift.get(b) ?? 0) + 1 : 0;
    drift.set(b, streak);
    for (const p of b.massPoints) {
      if (p.detached) continue;
      events.cells++;
      const c = cells.get(p), hit = struck.get(p);
      if (!c.linked) {
        events.isolated++;
        continue;
      }
      sample(local.all, c);
      sample(b.brain?.brainNode ? local.controlled : local.uncontrolled, c);
      if (hit) {
        if (c.last === tick - 1 && c.hit !== tick - 1) {
          sample(local.beforeStrike, c.previous);
          sample(local.strikeOnset, c);
          if (!example || c.rate > example.rate) example = {
            tick, id: b.id, cell: b.massPoints.indexOf(p) + 1, nodeType: p.nodeType,
            fang: !!(hit & FANG), target: !!(hit & TARGET), paid: !!(hit & PAID),
            before: { ...c.previous }, strain: c.strain, rate: c.rate, change: c.change,
          };
        }
        c.hit = tick;
        sample(hit & PAID ? local.paid : local.noPayment, c);
        if (hit & FANG) sample(local.fangStrike, c);
        if (hit & TARGET) sample(local.target, c);
      } else {
        sample(local.ordinary, c);
        if (p.nodeType === N.PREDATOR) sample(local.fangOther, c);
        if (c.hit === tick - 1) sample(local.afterStrike, c);
      }
      if (firing.has(p)) sample(local.pushingMotor, c);
      if (c.active) sample(local.tension, c);
      if (streak >= 3) sample(local.coasting, c);
      c.last = tick;
      c.previous ??= {};
      c.previous.strain = c.strain;
      c.previous.rate = c.rate;
      c.previous.change = c.change;
    }
  }

  const keys = Object.keys(hooks);
  assert.ok(keys.every(k => !(k in grid)), 'Use a dedicated world without existing observers');
  for (const b of w.population) for (const s of b.springs)
    if (!s.detached && !s.p1.detached && !s.p2.detached) jointReading(s, edges, start);
  for (const k of keys) Object.defineProperty(grid, k, { configurable: true, value: hooks[k] });
  try {
    while (w.tick < start + ticks) {
      firing.clear();
      pushing.clear();
      struck.clear();
      await advance(w, gpu);
      for (const b of w.population) observe(b);
    }
  } finally {
    for (const k of keys) delete grid[k];
  }
  const end = await digest(w);
  if (expect) assert.equal(end, expect, 'Final checkpoint differs from the reference');
  return { rules: w.rules, seed: w.seed, scale: w.scale, habitat: w.habitat, gpu, start, until: w.tick,
    end, events, limits, links, local, following, example };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: { resume: { type: 'string' }, ticks: { type: 'string' },
    expect: { type: 'string' }, 'native-gpu': { type: 'boolean' } } });
  assert.ok(v.resume, 'Use --resume FILE [--ticks 1800] [--native-gpu] [--expect SHA256]');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
    console.log(JSON.stringify(await auditJointStrain(w, { ticks: Number(v.ticks ?? 1800), expect: v.expect })));
  } finally {
    w.dispose();
  }
}
