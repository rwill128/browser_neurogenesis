import assert from 'node:assert/strict';
import test from 'node:test';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { CURRENT_RULES } from '../../sim-server/public/observatory/dimensions.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const config = { WORLD_WIDTH: 600, WORLD_HEIGHT: 440, EVOLUTION_RULES: CURRENT_RULES, IS_WORLD_WRAPPING: true };
const rock = (fixed) => ({ id: 1, x: 100, y: 100, mass: 4, radius: 10, vx: 0, vy: 0, grips: 0, fixed });

// Only the leading cell has a gripper. Give both cells the same imposed
// acceleration so that a free mesh would translate without deformation.
function pair(fixed, x = 88) {
  const tip = new MassPoint(x, 100, 1, 2), back = new MassPoint(x - 6, 100, 2, 2);
  const body = { massPoints: [tip, back], springs: [{ p1: tip, p2: back }] };
  const r = rock(fixed);
  const state = { softBodyPopulation: [body], particles: [] };
  const reefs = createReefs({ state, config, snapshot: [r] });
  tip.canBeGrabber = tip.isGrabbing = true;
  function step(ax = 0, ay = 0) {
    for (const p of body.massPoints) {
      p.force.x = ax * p.mass;
      p.force.y = ay * p.mass;
      p.update(DT);
    }
    reefs.step(DT);
    assert.equal(tip.isFixed, false);
    assert.equal(r.grips, body.reefGrips);
    assert.equal(body.reefGrips, Number(!!tip.reefContact?.gripped));
    close(tip.pos.x - back.pos.x, 6);
    close(tip.pos.y, back.pos.y);
  }
  return { body, tip, back, r, reefs, step };
}

test('a continuously closed gripper moves through free water, catches on contact and releases under load', () => {
  const { body, tip, back, r, step } = pair(true, 86);
  for (const p of body.massPoints) p.prevPos.x -= 0.5;
  for (let i = 1; i <= 3; i++) {
    step();
    close(tip.pos.x, 86 + i * 0.5);
    assert.equal(tip.reefContact, null);
    assert.equal(r.grips, 0);
  }
  step();
  assert.equal(tip.reefContact.id, r.id);
  assert.ok(tip.reefContact.gripped && tip.reefContact.fixed && tip.reefContact.pressure > 0);
  for (let i = 0; i < 12; i++) {
    step(-180, 90);
    assert.equal(tip.isGrabbing, true);
    assert.equal(body.reefGrips, 1);
    close(tip.pos.x, 88);
    close(tip.pos.y, 100);
    close(back.prevPos.x, back.pos.x);
    close(back.prevPos.y, back.pos.y);
    close(r.x, 100);
    close(r.vx, 0);
  }
  tip.isGrabbing = false;
  step(-180, 90);
  assert.equal(tip.reefContact, null);
  close(tip.pos.x, 88 - 180 * DT ** 2);
  close(tip.pos.y, 100 + 90 * DT ** 2);
  step();
  close(tip.pos.x, 88 - 360 * DT ** 2);
});

test('a floating clasp transports both masses, exchanging momentum after water drag each tick', () => {
  const { body, tip, back, r, step } = pair(false);
  step();
  assert.ok(tip.reefContact.gripped && !tip.reefContact.fixed);
  const mass = tip.mass + back.mass;
  let v = 0, x = r.x;
  for (let i = 0; i < 18; i++) {
    const rockSpeed = v * Math.exp(-1.8 * DT);
    const bodySpeed = v - 180 * DT;
    x += rockSpeed * DT;
    v = (r.mass * rockSpeed + mass * bodySpeed) / (r.mass + mass);
    step(-180);
    assert.equal(body.reefGrips, 1);
    close(r.x, x);
    close(r.vx, v);
    close(tip.pos.x, x - r.radius - tip.radius);
    close((back.pos.x - back.prevPos.x) / DT, v);
  }
  assert.ok(r.x < 99);
  tip.isGrabbing = false;
  step(-180);
  assert.equal(tip.reefContact, null);
  close(r.vx, v * Math.exp(-1.8 * DT));
  close((tip.pos.x - tip.prevPos.x) / DT, v - 180 * DT);
});

test('a clasp slips if keeping its anchor would bury another cell and can catch again without a new command', () => {
  const { body, tip, back, r, reefs } = pair(true);
  back.pos.x = back.prevPos.x = 86;
  back.pos.y = back.prevPos.y = 104;
  reefs.step(DT);
  assert.equal(r.grips, 1);
  // The old clasp would translate the rear cell from (87,104) to
  // (89,104), inside the expanded disk. Neither incoming sweep hits it.
  tip.pos.x = 86;
  back.pos.x = 87;
  reefs.step(DT);
  assert.equal(body.reefGrips, 0);
  assert.equal(r.grips, 0);
  assert.equal(tip.reefContact, null);
  assert.equal(tip.isGrabbing, true);
  close(tip.pos.x, 86);
  close(back.pos.x, 87);
  tip.prevPos.x = 86;
  tip.pos.x = 88;
  back.prevPos.x = 87;
  reefs.step(DT);
  assert.equal(body.reefGrips, 1);
  assert.equal(r.grips, 1);
  assert.ok(tip.reefContact.gripped);
});

test('a held brain command and its remembered rock survive a cold specimen restore', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 141 });
  t.after(() => w.dispose());
  w.step();
  const b = w.living.get(43), p = b.massPoints[2];
  assert.ok(p.canBeGrabber && p.isGrabbing && p.reefGripOnly && !p.isFixed);
  const remaining = p.actuationCooldownByChannel.grabber;
  assert.ok(remaining > 0);
  w.step();
  assert.equal(p.actuationCooldownByChannel.grabber, remaining - 1);
  assert.equal(p.isGrabbing, true);
  // Place one test rock against this exposed cell. Start from rest.
  const r = rock(true);
  const settings = { ...config, EVOLUTION_RULES: w.rules };
  r.x = p.pos.x - p.radius - r.radius;
  r.y = p.pos.y;
  for (const q of b.massPoints) Object.assign(q.prevPos, q.pos);
  const state = { softBodyPopulation: [b], particles: [] };
  const reefs = createReefs({ state, config: settings, snapshot: [r] });
  reefs.step(DT);
  assert.ok(p.reefContact?.gripped);
  // A world restore builds the rock index before installing its residents.
  const empty = { softBodyPopulation: [], particles: [] };
  const restored = createReefs({ state: empty, config: settings, snapshot: [{ ...r }] });
  const body = decodeBody(encodeBody(b), w.state, w.rules);
  empty.softBodyPopulation.push(body);
  const tip = body.massPoints[2];
  assert.deepEqual(tip.reefContact, p.reefContact);
  assert.ok(tip.reefGripOnly && tip.isGrabbing && !tip.isFixed);
  for (const animal of [b, body]) for (const q of animal.massPoints) q.pos.x += 0.125;
  reefs.step(DT);
  restored.step(DT);
  assert.equal(body.reefGrips, 1);
  close(tip.pos.x, r.x + r.radius + tip.radius);
  assert.deepEqual(encodeBody(body), encodeBody(b));
});
