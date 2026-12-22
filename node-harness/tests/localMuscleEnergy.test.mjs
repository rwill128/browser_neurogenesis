import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { activateMuscles, debitMuscleWork } from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { spendLocal } from '../../sim-server/public/full-sim/js/engine/localEnergy.mjs';

const dt = 1 / 60;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-11,
  actual + ' != ' + expected);

function fixture(t, rules = 151) {
  const before = { EVOLUTION_RULES: config.EVOLUTION_RULES, CONTRACTILE_SPRINGS: config.CONTRACTILE_SPRINGS };
  t.after(() => Object.assign(config, before));
  Object.assign(config, { EVOLUTION_RULES: rules, CONTRACTILE_SPRINGS: true });
}

function point(x, localReserve) {
  return { pos: { x, y: 0 }, prevPos: { x, y: 0 }, radius: 1, invMass: 1, senescenceScale: 1,
    localReserve, force: 0, applyForce(f) { this.force += f.x; } };
}

function link(a, b) {
  const s = new Spring(a, b, 100, 0, 10);
  return Object.assign(s, { contractility: .2, excitation: 1, activation: 1 });
}

function activate(massPoints, muscles) {
  const creatureEnergy = massPoints.reduce((n, p) => n + p.localReserve, 0);
  const body = { creatureEnergy, motionGene: {}, massPoints, muscles };
  body.creatureEnergy -= activateMuscles(body, dt) * dt;
  for (const s of muscles) s.applyForce();
  return body;
}

function settle(body) {
  debitMuscleWork(body);
  for (const p of body.massPoints) assert.ok(p.localReserve >= 0);
  close(body.creatureEnergy, body.massPoints.reduce((n, p) => n + p.localReserve, 0));
}

test('muscle rise and release follow the exact time step when switching to and from 60 Hz', t => {
  fixture(t);
  const a = point(0, 4), b = point(10, 4), s = link(a, b);
  const body = { creatureEnergy: 8, motionGene: {}, massPoints: [a, b], muscles: [s] };
  s.activation = 0;
  let expected = 0;
  for (const [step, target] of [[dt, 0], [dt, 1], [1 / 30, 0], [1 / 120, 1], [dt, 0]]) {
    s.excitation = target;
    const tau = target > expected ? .045 : .075;
    expected += (target - expected) * -Math.expm1(-step / tau);
    const rate = activateMuscles(body, step);
    assert.equal(s.activation, expected);
    assert.equal(s.muscleTension, 200 * expected);
    assert.equal(rate, s.muscleTension * .0025);
    body.creatureEnergy -= rate * step;
    s.applyForce();
    settle(body);
  }
});

test('holding and shortening draw only on the two ends, and stretching returns no energy', t => {
  fixture(t);
  for (const delta of [0, 1.5, -1.5]) {
    const a = point(0, 4), b = point(10, 4), c = point(20, 4);
    const s = link(a, b), body = activate([a, b, c], [s]);
    close(a.force, 200);
    close(b.force, -200);
    b.pos.x -= delta;
    settle(body);
    const hold = 200 * .0025 * dt, work = 200 * .0007 * Math.max(0, delta);
    close(body.energyCostFromMuscleTension, hold);
    close(body.energyCostFromMuscleWork, work);
    close(a.localReserve, 4 - .5 * (hold + work));
    close(b.localReserve, a.localReserve);
    assert.equal(c.localReserve, 4);
  }
});

test('a depleted attachment leaves the spring elastic even with abundant energy elsewhere', t => {
  fixture(t);
  // The cell just spent its last unit on another action this tick. Its
  // opening power is still full, so only the local budget can stop the pull.
  const a = point(0, 0), b = point(11, 50), c = point(20, 50);
  const s = link(a, b), body = activate([a, b, c], [s]);
  close(s.muscleTension, 0);
  close(a.force, 100);
  close(b.force, -100);
  settle(body);
  assert.equal(body.creatureEnergy, 100);
});

test('two muscles share a scarce joint fairly in either order, even at maximal shortening', t => {
  fixture(t);
  for (const reverse of [false, true]) {
    const a = point(-10, 5), b = point(0, .25), c = point(10, 5);
    const left = link(a, b), right = link(b, c);
    const body = activate([a, b, c], reverse ? [right, left] : [left, right]);
    close(left.muscleTension, .25 / (10 * .0007 + .0025 * dt));
    close(left.muscleTension, right.muscleTension);
    close(b.force, 0);
    a.pos.x = c.pos.x = 0;
    settle(body);
    close(b.localReserve, 0);
    close(a.localReserve, 5 - .125);
    close(c.localReserve, a.localReserve);
  }
});

test('shell repair cannot spend a muscle’s pending work and unused stock comes back once', t => {
  fixture(t);
  const a = point(0, 1), b = point(10, 1);
  const body = activate([a, b], [link(a, b)]);
  const repair = spendLocal(body, a, 1);
  body.creatureEnergy -= repair;
  assert.ok(repair > 0 && repair < 1);
  b.pos.x = 7;
  settle(body);
  close(a.localReserve, .5 * 7 * 200 * .0007);
  close(b.localReserve, a.localReserve + repair);
  const paid = body.energyCostFromMuscleWork;
  settle(body);
  assert.equal(body.energyCostFromMuscleWork, paid);
});

test('rules 150 keep the old shared muscle budget', t => {
  fixture(t, 150);
  const a = point(0, 0), b = point(10, 4), s = link(a, b);
  const body = activate([a, b], [s]);
  b.pos.x = 9;
  debitMuscleWork(body);
  close(body.creatureEnergy, 4 - 200 * (.0025 * dt + .0007));
  assert.equal(a.localReserve, 0);
  assert.equal(b.localReserve, 4);
});
