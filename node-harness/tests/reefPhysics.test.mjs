import test from 'node:test';
import assert from 'node:assert/strict';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { mulberry32 } from '../../js/engine/random.mjs';

const dt = 1 / 60;
function fixture(scale = 1) {
  const config = { WORLD_WIDTH: 600 * scale, WORLD_HEIGHT: 440 * scale };
  const impulses = [];
  const flow = {
    IX: () => 0, scaleX: 5, scaleY: 5, Vx: [0], Vy: [0],
    addVelocity(x, y, vx, vy) { impulses.push({ x, y, vx, vy }); },
  };
  const state = { fluidField: flow, softBodyPopulation: [], particles: [] };
  const reefs = createReefs({ state, config, rng: mulberry32(92) });
  function oneRock(fixed) {
    reefs.rocks.length = 1;
    return Object.assign(reefs.rocks[0], { x: 100, y: 100, radius: 10, fixed, mass: 4 });
  }
  return { ...reefs, state, flow, impulses, oneRock };
}

test('area scales rock count, with consistent seeded placement and an exact viewport query', () => {
  const small = fixture(), big = fixture(12);
  assert.equal(small.rocks.length, 10);
  assert.deepEqual(small.rocks, fixture().rocks);
  assert.equal(big.rocks.length, 1440);
  assert.ok(big.rocks.every(r => r.radius >= 6 && r.radius <= 22));
  const visible = big.visible(500, 200, 1350, 710);
  const expected = big.rocks.filter(r => r.x + r.radius >= 500 && r.y + r.radius >= 200 &&
    r.x - r.radius <= 1350 && r.y - r.radius <= 710);
  assert.ok(visible.length > 0 && visible.length < big.rocks.length);
  assert.deepEqual(new Set(visible), new Set(expected));
  big.step(dt);
  assert.deepEqual(new Set(big.visible(500, 200, 1350, 710)), new Set(expected));
});

test('a fast mesh cannot tunnel through a fixed obstacle or strain a spring during projection', () => {
  const f = fixture(), rock = f.oneRock(true);
  const a = new MassPoint(170, 100, 1, 2), b = new MassPoint(164, 100, 1, 2);
  a.prevPos.x = 30;
  b.prevPos.x = 24;
  const body = { massPoints: [a, b] };
  f.state.softBodyPopulation.push(body);
  f.step(dt);
  assert.equal(a.pos.x, 88);
  assert.equal(a.pos.x - b.pos.x, 6);
  assert.equal(a.prevPos.x - b.prevPos.x, 6);
  assert.ok(a.pos.x < a.prevPos.x && a.prevPos.x - a.pos.x < 140);
  assert.equal(rock.x, 100);
  assert.equal(body.reefContacts, 1);
  assert.ok(a.reefContact.fixed && a.reefContact.nx === -1 && a.reefContact.pressure > 0);
  assert.equal(a.reefContact.gripped, false);
});

test('a drifting rock exchanges momentum with a living cell and loses speed to water drag', () => {
  const f = fixture(), r = f.oneRock(false);
  const p = new MassPoint(89, 100, 1, 2);
  p.prevPos.x = 87;
  f.state.softBodyPopulation.push({ massPoints: [p] });
  f.step(dt);
  const speed = (p.pos.x - p.prevPos.x) / dt;
  assert.ok(r.vx > 0 && speed < r.vx);
  assert.ok(speed ** 2 + r.mass * r.vx ** 2 < (2 / dt) ** 2, 'inelastic contact loses energy');
  assert.ok(Math.abs(speed + r.mass * r.vx - 2 / dt) < 1e-8);
  f.state.softBodyPopulation.length = 0;
  const before = r.vx;
  f.step(dt);
  assert.ok(r.x > 100 && r.vx > 0 && r.vx < before);
  assert.ok(f.impulses.at(-1).vx > 0);
});

test('only a commanded grabber can pull a rock, hold it through motion and let go', () => {
  const f = fixture(), r = f.oneRock(false);
  const p = new MassPoint(88, 100, 1, 2);
  p.canBeGrabber = true;
  p.isGrabbing = true;
  const body = { massPoints: [p] };
  f.state.softBodyPopulation.push(body);
  f.step(dt);
  assert.ok(p.reefContact.gripped);
  assert.equal(r.grips, 1);
  assert.equal(body.reefGrips, 1);
  p.pos.x -= 1;
  f.step(dt);
  assert.equal(p.pos.x, r.x - 12);
  assert.ok(r.vx < 0);
  f.step(dt);
  assert.ok(r.x < 100);
  assert.equal(p.pos.x, r.x - 12);
  p.isGrabbing = false;
  p.pos.x -= 4;
  f.step(dt);
  assert.equal(p.reefContact, null);
  assert.equal(r.grips, 0);
  p.isGrabbing = true;
  assert.equal(p.isFixed, false, 'grip cannot anchor in open water');
  const classic = new MassPoint(0, 0, 1, 2);
  classic.isGrabbing = true;
  assert.equal(classic.isFixed, true, 'the shared prototype is untouched');
});

test('current advects a loose rock and edible particles bounce off the moving surface', () => {
  const f = fixture(), r = f.oneRock(false);
  f.flow.Vx[0] = 0.8;
  f.step(dt);
  assert.ok(r.x > 100 && r.vx > 0 && f.impulses.at(-1).vx < 0);
  const food = { pos: {x: 122, y: 100}, vel: {x: 24, y: 0}, radius: 1, life: 1 };
  f.state.particles.push(food);
  f.step(dt);
  assert.ok(food.pos.x <= r.x - 11 + 1e-8 && food.vel.x < 0);
  assert.equal(food.life, 1);
});
