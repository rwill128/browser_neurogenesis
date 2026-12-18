import { MovementType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { motorFlow, setMotorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import {
  dischargeArrow,
  inspectMotors,
  motorPanel,
  pinnedMotor,
} from '../../sim-server/public/observatory/motorView.mjs';

async function basin(t) {
  const w = await createBasin({ gpu: false, seed: 1321, rules: 26 });
  t.after(() => w.dispose());
  return w;
}

test('water vectors follow actual swimmer and jet calls including clipping, inhibition and fixed cells', async (t) => {
  const w = await basin(t);
  const b = w.population.find((b) => b.numJetNodes && b.massPoints.some((p) => p.nodeType === 5));
  const jet = b.massPoints.find((p) => p.nodeType === 7);
  const paddle = b.massPoints.find((p) => p.nodeType === 5);
  assert.equal(motorFlow(jet), undefined);
  const inputs = [];
  w.fluid.addVelocity = (gx, gy, x, y) => inputs.push({ x, y });
  const before = config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP;
  t.after(() => {
    config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP = before;
  });
  config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP = 0.06;
  jet.currentExertionLevel = 0.95;
  jet.jetData.currentMagnitude = 0.17;
  jet.jetData.currentAngle = 0.2;
  jet.maxEffectiveJetVelocity = 10;
  paddle.swimmerActuation = { magnitude: 1, angle: -Math.PI / 2 };
  paddle.movementType = MovementType.NEUTRAL;
  b._performPhysicalUpdates(DT, w.fluid);
  const j = motorFlow(jet),
    s = motorFlow(paddle);
  assert.ok(j.x > 0 && j.x <= 0.06 && j.y > 0 && j.y < j.x);
  assert.ok(s.y > 0 && Math.abs(s.x) < 1e-10);
  for (const flow of [j, s]) assert.ok(inputs.some((v) => v.x === flow.x && v.y === flow.y));
  const snapshot = inspectMotors(b);
  jet.maxEffectiveJetVelocity = 0;
  paddle.movementType = MovementType.FIXED;
  b._performPhysicalUpdates(DT, w.fluid);
  assert.deepEqual(motorFlow(jet), { x: 0, y: 0 });
  assert.deepEqual(motorFlow(paddle), { x: 0, y: 0 });
  assert.equal(jet.currentExertionLevel, 0.95);
  assert.ok(snapshot.find((r) => r.jet).flow.x > 0);
  assert.equal(dischargeArrow(jet, 3), null);
  assert.match(motorPanel(inspectMotors(b)), /Idle/);
});

test('select an active organ and keep the signed input through buffer reuse and index shifts', async (t) => {
  const w = await basin(t);
  assert.equal(observeLife(w, 'jet').count, 0);
  w.step();
  const b = observeLife(w, 'jet').body;
  const send = (id, prior, legacy = false) => {
    const { packet } = packView(w, id, prior?.buffers);
    if (legacy) delete packet.meta.motorVectors;
    return unpackView(packet, prior);
  };
  const v = send(b.id);
  const body = v.living.get(b.id);
  const row = v.development.motors.find((r) => r.jet && r.flow?.x);
  const { key, index, flow } = row;
  const p = pinnedMotor(v, body, key);
  assert.equal(p, body.massPoints[index]);
  assert.equal(pinnedMotor(w, b, key), b.massPoints[index]);
  assert.deepEqual(motorFlow(p), { x: Math.fround(flow.x), y: Math.fround(flow.y) });
  const arrow = dischargeArrow(p, 4);
  assert.ok(Math.abs(arrow.ux * flow.y - arrow.uy * flow.x) < 1e-7);
  assert.ok(arrow.ux * flow.x + arrow.uy * flow.y > 0);
  assert.match(motorPanel(v.development.motors, key), /aria-pressed="true"/);
  for (const filter of ['jet', 'paddle']) {
    assert.ok(observeLife(w, filter).count > 0);
    assert.equal(observeLife(v, filter).count, observeLife(w, filter).count);
  }
  const shifted = { massPoints: [{ nodeType: 0 }, ...b.massPoints] };
  assert.equal(pinnedMotor(w, shifted, key), b.massPoints[index]);
  send(null, v, true);
  assert.equal(pinnedMotor(v, body, key), null);
  assert.equal(motorFlow(p), undefined);
  assert.equal(observeLife(v, 'jet').count, 0);
  send(b.id, v);
  assert.equal(pinnedMotor(v, body, key), p);
  b.massPoints[index].nodeType = 2;
  send(b.id, v);
  assert.equal(motorFlow(p), undefined);
  assert.equal(pinnedMotor(v, body, key), null);
});

test('new archives preserve exact water measurements without changing the living specimen', async (t) => {
  const w = await basin(t);
  w.step();
  const bytes = async () => new Uint8Array(await new Response(checkpointFrames(w)).arrayBuffer());
  const data = await bytes();
  const body = observeLife(w, 'jet').body;
  const observed = inspectMotors(body);
  assert.equal(body.observation.motorSamples, undefined);
  const r = await loadStream(saveStream(w), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.deepEqual(inspectMotors(r.living.get(body.id)), observed);
  assert.equal(r.living.get(body.id).observation.motorSamples, undefined);
  assert.deepEqual(new Uint8Array(await new Response(checkpointFrames(r)).arrayBuffer()), data);
});

test('a legacy save retains its format and never invents a water sample on load', async (t) => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: 25 });
  t.after(() => w.dispose());
  w.step();
  const body = observeLife(w, 'jet').body;
  const bytes = async () => new Uint8Array(await new Response(checkpointFrames(w)).arrayBuffer());
  const data = await bytes();
  setMotorFlow(body.massPoints.find(p => p.nodeType === 7), 0.3, -1);
  assert.deepEqual(await bytes(), data);
  const r = await loadStream(saveStream(w), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.equal(observeLife(r, 'jet').count, 0);
  assert.match(motorPanel(inspectMotors(r.living.get(body.id))), /—/);
  r.step();
  assert.ok(observeLife(r, 'jet').count > 0);
});
