import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

// This founder powers a jet and a swimmer in the first decision. Replay
// that whole step from the same seed without replacing either command.
async function stroke(control) {
  const w = await createBasin({ seed: 7319, rules: 143, scale: 1, habitat: 'basin', gpu: false });
  const b = w.living.get(38), grid = w.state.spatialGrid;
  const bills = () => [b.energyCostFromJetNodes, b.energyCostFromSwimmerNodes];
  const blocked = [], recoil = [];
  try {
    const motors = b.massPoints.filter(p => p.nodeType === N.JET || p.nodeType === N.SWIMMER);
    assert.deepEqual(motors.map(p => p.nodeType), [N.JET, N.SWIMMER]);
    if (control) {
      b[TRIAL] = { block(x, y) { blocked.push({ x, y, bills: bills() }); } };
      if (control.select) b[TRIAL].blockPoints = new Set(control.select(motors));
    }
    grid.observeRecoil = (body, p, x, y, turn) => {
      if (body === b) recoil.push({ index: motors.indexOf(p), x, y, turn });
    };
    w.step();
    return {
      blocked, recoil, bills: bills(), reserve: b.creatureEnergy,
      commands: b.brain.brainNode.neuronData.commandFeedback.slice(),
      effort: motors.map(p => p.currentExertionLevel),
      flow: motors.map(p => ({ ...motorFlow(p) })),
      pose: b.massPoints.map(p => [p.pos.x, p.pos.y]), digest: await digest(w),
    };
  } finally {
    delete grid.observeRecoil;
    delete b[TRIAL];
    w.dispose();
  }
}

test('a selected outlet closes after payment, with the other motor still pushing water and body', async () => {
  const ordinary = await stroke();
  assert.ok(ordinary.bills.every(x => x > 0));
  assert.ok(ordinary.effort.every(x => x > 0));
  assert.deepEqual(ordinary.recoil.map(r => r.index), [0, 1]);
  for (const index of [0, 1]) {
    const masked = await stroke({ select: motors => [motors[index]] });
    assert.deepEqual(masked.commands, ordinary.commands);
    assert.deepEqual(masked.effort, ordinary.effort);
    assert.deepEqual(masked.bills, ordinary.bills);
    assert.equal(masked.reserve, ordinary.reserve);
    // Neither ordinary discharge reaches a clipping limit on this step.
    assert.deepEqual(masked.blocked, [{ ...ordinary.flow[index], bills: ordinary.bills }]);
    assert.deepEqual(masked.flow[index], { x: 0, y: 0 });
    assert.deepEqual(masked.flow[1 - index], ordinary.flow[1 - index]);
    assert.deepEqual(masked.recoil, [ordinary.recoil[1 - index]]);
    assert.notDeepEqual(masked.pose, ordinary.pose);
  }
});

test('an omitted mask still blocks the body, while an empty or foreign identity set changes nothing', async () => {
  const all = await stroke({});
  assert.equal(all.blocked.length, 2);
  assert.deepEqual(all.recoil, []);
  assert.deepEqual(all.flow, [{ x: 0, y: 0 }, { x: 0, y: 0 }]);
  assert.deepEqual(await stroke({ select: motors => motors }), all);
  const ordinary = await stroke();
  assert.deepEqual(await stroke({ select: () => [] }), ordinary);
  // A matching anatomical address cannot stand in for the opening object.
  assert.deepEqual(await stroke({ select: motors => motors.map(p => ({ ...p })) }), ordinary);
});
