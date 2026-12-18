import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';

function motion(x, y, vx, vy, options = {}) {
  const saved = { ...config };
  try {
    Object.assign(config, {
      WORLD_WIDTH: 100,
      WORLD_HEIGHT: 100,
      IS_WORLD_WRAPPING: false,
      KILL_ON_OUT_OF_BOUNDS: false,
      EVOLUTION_RULES: 20,
      ...options,
    });
    const body = Object.create(SoftBody.prototype);
    const point = new MassPoint(x, y, 1, 2);
    point.prevPos.x = x - vx;
    point.prevPos.y = y - vy;
    Object.assign(body, {
      massPoints: [point],
      springs: [],
      isUnstable: false,
      _resolveDyeEffectScale: () => 1,
    });
    body._performPhysicalUpdates(1 / 60, null, {});
    assert.equal(body.isUnstable, false);
    return [
      point.pos.x,
      point.pos.y,
      point.pos.x - point.prevPos.x,
      point.pos.y - point.prevPos.y,
    ].map((n) => Math.round(n * 1e7) / 1e7);
  } finally {
    Object.assign(config, saved);
    if (!Object.hasOwn(saved, 'EVOLUTION_RULES')) delete config.EVOLUTION_RULES;
  }
}

test('solid walls meet the cell rim, reflect only the incoming normal speed and preserve slip', () => {
  assert.deepEqual(motion(2.3, 20, -0.5, 0.25), [2, 20.25, 0.2, 0.25]);
  assert.deepEqual(motion(97.7, 70, 0.5, -0.25), [98, 69.75, -0.2, -0.25]);
  assert.deepEqual(motion(3, 97, -4, 4), [2, 98, 1.6, -1.6]);
  assert.deepEqual(motion(97, 3, 4, -4), [98, 2, -1.6, 1.6]);
  assert.deepEqual(motion(0.1, 1, 0.5, 0.4), [2, 2, 0.5, 0.4]);
});

test('older saves, interior paths and wrapping retain their original motion', () => {
  assert.deepEqual(motion(50, 50, 0.5, -1.5), [50.5, 48.5, 0.5, -1.5]);
  const old = { EVOLUTION_RULES: 19 };
  assert.deepEqual(motion(2.3, 20, -0.5, 0.25, old), [1.8, 20.25, -0.5, 0.25]);
  assert.deepEqual(motion(3, 97, -4, 4, old), [2, 98, -1.6, 1.6]);
  assert.deepEqual(motion(3, 97, -4, 4, { IS_WORLD_WRAPPING: true }), [99, 1, -4, 4]);
});

function press(rules, moving = false) {
  const a = new MassPoint(2.1, 50, 1, 2);
  const b = new MassPoint(8.1, 50, 1, 2);
  const body = { massPoints: [a, b] };
  const rock = {
    id: 1,
    x: 20,
    y: 50,
    fixed: !moving,
    radius: 10,
    mass: 4,
    vx: moving ? -18 : 0,
    vy: 0,
  };
  const reef = createReefs({
    state: { softBodyPopulation: [body], particles: [] },
    config: { EVOLUTION_RULES: rules, WORLD_WIDTH: 100, WORLD_HEIGHT: 100 },
    snapshot: [rock],
  });
  reef.step(1 / 60);
  return { a, b, body, rock };
}

test('reef contact can press another cell against a wall without launching the mesh', () => {
  const { a, b, body, rock } = press(20, true);
  assert.equal(body.reefContacts, 1);
  assert.equal(b.reefContact.id, rock.id);
  assert.equal(a.pos.x, a.radius);
  assert.ok(a.pos.x >= a.prevPos.x);
  assert.ok(Math.abs(a.pos.x - a.prevPos.x) < 0.3);
  assert.ok(Math.abs(rock.x - b.pos.x - rock.radius - b.radius) < 1e-8);
  assert.ok(Math.abs(b.pos.x - 8.1) < 0.5);
  assert.ok(press(19, true).a.pos.x < a.radius);
});

test('trapped cells slide locally without adding speed or jumping through a rock', () => {
  // A vertical wall at x=0 blocks the normal projection from this rock.
  // The closest feasible centre on the wall is (2, 50 + sqrt(12² - 10²)).
  const p = new MassPoint(2, 56.5, 1, 2);
  const rock = { id: 1, x: 12, y: 50, fixed: true, radius: 10, mass: 4, vx: 0, vy: 0 };
  const reef = createReefs({
    state: { softBodyPopulation: [{ massPoints: [p] }], particles: [] },
    config: { EVOLUTION_RULES: 20, WORLD_WIDTH: 100, WORLD_HEIGHT: 100 },
    snapshot: [rock],
  });
  const before = p.pos.y;
  reef.step(1 / 60);
  assert.equal(p.pos.x, p.radius);
  assert.ok(p.pos.y > before && p.pos.y - before < 0.14);
  const attempted = 12 / Math.hypot(10, 6.5) - 1;
  assert.ok(Math.abs(p.pos.y - before - attempted * (6.5 + 10)) < 1e-10);
  for (let i = 0; i < 12; i++) reef.step(1 / 60);
  assert.ok(Math.abs(p.pos.y - 50 - Math.sqrt(44)) < 1e-7);
  assert.equal(p.prevPos.x, p.pos.x);
  assert.equal(p.prevPos.y, p.pos.y);
});

test('a later reef correction cannot leave the opposite end buried in a narrow gap', () => {
  const a = new MassPoint(52.03, 50, 1, 2);
  const b = new MassPoint(58.08, 50, 1, 2);
  const body = { massPoints: [a, b] };
  const reef = createReefs({
    state: { softBodyPopulation: [body], particles: [] },
    config: { EVOLUTION_RULES: 20, WORLD_WIDTH: 100, WORLD_HEIGHT: 100 },
    snapshot: [40, 70].map((x, i) => ({
      id: i + 1,
      x,
      y: 50,
      fixed: true,
      radius: 10,
      mass: 4,
      vx: 0,
      vy: 0,
    })),
  });
  reef.step(1 / 60);
  assert.equal(a.pos.x, 52);
  assert.equal(b.pos.x, 58);
  for (const p of [a, b]) assert.equal(p.pos.x - p.prevPos.x, 0);
  for (let i = 0; i < 10; i++) reef.step(1 / 60);
  assert.equal(a.pos.x, 52);
  assert.equal(b.pos.x, 58);
});
