import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { inspectMotors, motorPanel } from '../../sim-server/public/observatory/motorView.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { Propulsion } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { senescenceScale } from '../../sim-server/public/full-sim/js/classes/senescence.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 2e-9 * Math.max(1, Math.abs(b)), a + ' != ' + b);
const start = (rules) => createBasin({ gpu: false, scale: 1, seed: 7319, rules });

// Replay one real neural command, keeping the mesh and the surrounding water
// fixed. Measure the integrated momentum of all cells relative to idle.
function stroke(w, bytes, index, fraction, fresh, { idle = false, weak = false, locked = false } = {}) {
  const b = decodeBody(bytes, w.state),
    p = b.massPoints[index],
    jet = p.nodeType === 7;
  const field = jet ? 'energyCostFromJetNodes' : 'energyCostFromSwimmerNodes';
  const max = jet ? config.MAX_JET_OUTPUT_MAGNITUDE : config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
  const read = () => (jet ? p.jetData.currentMagnitude : p.swimmerActuation.magnitude);
  close(read(), p.currentExertionLevel * max);
  const effort = idle ? 0 : weak ? 0.03 : p.currentExertionLevel;
  w.fluid.clear();
  for (const q of b.massPoints) {
    q.prevPos.copyFrom(q.pos);
    q.force.x = q.force.y = 0;
    q.currentExertionLevel = q === p ? effort : 0;
    if (q.jetData) q.jetData.currentMagnitude = q.currentExertionLevel * config.MAX_JET_OUTPUT_MAGNITUDE;
    if (q.swimmerActuation)
      q.swimmerActuation.magnitude = q.currentExertionLevel * config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
  }
  if (locked) p.maxEffectiveJetVelocity = 0;
  p.__actuationEvaluatedThisTick = fresh ? 1 : 0;
  p.ageTicks = Math.max(0, Math.min(p.maxAgeTicks - 2, Math.floor(fraction * p.maxAgeTicks) - 1));
  assert.equal(b._applyNodeAgingAndSenescence(), 0);
  const k = p.senescenceScale;
  const costs = b[field];
  const dye = b._updateEnergyBudget(DT, w.fluid, b.nutrientField, b.lightField);
  b._performPhysicalUpdates(DT, w.fluid, dye);
  assert.ok(!b.isUnstable);
  close(read(), effort * max);
  close(p.currentExertionLevel, effort);
  let x = 0,
    y = 0;
  for (const q of b.massPoints) {
    const dx = (q.mass * (q.pos.x - q.prevPos.x)) / DT;
    const dy = (q.mass * (q.pos.y - q.prevPos.y)) / DT;
    x += dx;
    y += dy;
  }
  const flow = motorFlow(p);
  return { k, cost: b[field] - costs, wx: flow.x, wy: flow.y, x, y };
}

for (const rules of [89, 90]) {
  test('cell age, work and recoil for held and fresh motor commands, rules ' + rules, async (t) => {
    const w = await start(rules);
    t.after(() => w.dispose());
    await w.step();
    const source = w.living.get(6);
    assert.deepEqual(
      [3, 5].map((i) => source.massPoints[i].nodeType),
      [5, 7],
    );
    const bytes = encodeBody(source);
    // Torque is the angular impulse applied at the nozzle. Its subsequent
    // redistribution through the bending mesh need not be linear.
    const apply = t.mock.method(Propulsion.prototype, 'apply');
    for (const index of [3, 5])
      for (const fresh of [true, false]) {
        const measure = (fraction, options) => {
          const result = stroke(w, bytes, index, fraction, fresh, options);
          const impulse = apply.mock.calls.at(-1).this;
          return { ...result, turn: impulse.angular };
        };
        const young = measure(0),
          idle = measure(0, { idle: true });
        assert.ok(Math.abs(young.turn) > 0);
        assert.ok(young.cost > 0 && Math.hypot(young.wx, young.wy) > 0);
        assert.ok(Math.hypot(young.x - idle.x, young.y - idle.y) > 0);
        for (const age of [0.8, 0.9, 1]) {
          const r = measure(age),
            rest = measure(age, { idle: true });
          const scale = index === 5 && rules < 90 ? 1 : r.k;
          close(r.cost, young.cost * r.k * r.k);
          close(r.wx, young.wx * scale);
          close(r.wy, young.wy * scale);
          for (const key of ['x', 'y', 'turn']) close(r[key] - rest[key], (young[key] - idle[key]) * scale);
          assert.equal(Math.hypot(rest.wx, rest.wy), 0);
        }
        if (index === 5) {
          assert.equal(measure(0, { locked: true }).wx, 0);
          assert.notEqual(measure(0, { weak: true }).wx, 0);
          assert.equal(measure(1, { weak: true }).wx, 0);
          const cap = config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP;
          try {
            config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP = 0.05;
            const limited = measure(1);
            const aged = measure(1, { idle: true });
            const ratio =
              (Math.sqrt(config.JET_NODE_ENERGY_COST / config.SWIMMER_NODE_ENERGY_COST) *
                config.MAX_SWIMMER_OUTPUT_MAGNITUDE) /
              config.MAX_JET_OUTPUT_MAGNITUDE /
              Math.sqrt(w.fluid.scaleX * w.fluid.scaleY);
            close(limited.x - aged.x, -limited.wx * w.fluid.scaleX * ratio);
            close(limited.y - aged.y, -limited.wy * w.fluid.scaleY * ratio);
          } finally {
            config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP = cap;
          }
        }
      }
  });
}

test('the motor display refers to the age during work across a save and a recording', async (t) => {
  const w = await start(90);
  t.after(() => w.dispose());
  const b = w.living.get(6),
    p = b.massPoints[5];
  p.ageTicks = Math.floor(0.9 * p.maxAgeTicks);
  const k = (p.senescenceScale = senescenceScale(p.ageTicks, p.maxAgeTicks));
  assert.equal(inspectMotors(b).find((r) => r.index === 5).ageScale, undefined);
  await w.step();
  const rows = inspectMotors(b);
  const jet = rows.find((r) => r.index === 5);
  assert.equal(jet.ageScale, k);
  assert.notEqual(jet.ageScale, p.senescenceScale);
  assert.match(motorPanel(rows, jet.key, 90), /Effect of cell age/);
  assert.doesNotMatch(motorPanel(rows, jet.key, 89), /Effect of cell age/);
  assert.doesNotMatch(motorPanel([{ ...jet, ageScale: NaN }], jet.key, 90), /Effect of cell age/);
  const film = unpackRecording(packView(w, b.id).packet);
  assert.deepEqual(film.development.motors, rows);
  const r = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.deepEqual(inspectMotors(r.living.get(b.id)), rows);
  await w.step();
  await r.step();
  assert.deepEqual(inspectMotors(r.living.get(b.id)), inspectMotors(b));
});
