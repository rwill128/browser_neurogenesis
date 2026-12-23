import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { DEPTH_DRIVE_RULES as rules } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { MOTOR_DEPTH_LABEL, ORGAN_INPUTS, organLabels, sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { validCommands, validCommandColumns } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { coreColumns, temporalColumns, MEMBRANE, SIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const options = { gpu: false, seed: 1321, scale: 1, habitat: 'tidelands', controller: 'neural' };
const depthColumn = name => name.endsWith('/' + MOTOR_DEPTH_LABEL);

test('local water depth follows each powered motor without changing eye or feeding signals', async t => {
  for (const version of [rules - 1, rules]) {
    const w = await createBasin({ ...options, rules: version });
    t.after(() => w.dispose());
    const f = w.fluid;
    f.depthField[f.IX(f.size - 1, 0)] = .875;
    f.depthField[f.IX(0, 0)] = .25;
    for (const nodeType of [N.SWIMMER, N.JET]) {
      const p = { nodeType, pos: { x: -.01, y: 0 }, localPower: .5 };
      const read = () => sampleOrganSenses({ massPoints: [p] }, p, f, null, [], 0, 0)[15];
      assert.equal(read(), version === rules ? .4375 : 0);
      p.pos.x = .01;
      assert.equal(read(), version === rules ? .125 : 0);
      p.localPower = 0;
      assert.equal(read(), 0);
    }
  }
  for (const nodeType of [N.EYE, N.FANG, N.EATER]) {
    assert.deepEqual(organLabels({ nodeType }, rules), organLabels({ nodeType }, rules - 1));
  }
});

test('motor depth uses existing neural columns, survives replay and validates detached donor layouts', async t => {
  const old = await createBasin({ ...options, rules: rules - 1 });
  t.after(() => old.dispose());
  const w = await createBasin({ ...options, rules });
  t.after(() => w.dispose());
  const data = b => b.brain.brainNode?.neuronData;
  const b = w.population.find(p => data(p)?.policyLayout.inputs.filter(depthColumn).length >= 2);
  const nd = data(b), previous = data(old.living.get(b.id));
  assert.equal(nd.inputVectorSize, previous.inputVectorSize);
  assert.deepEqual(nd.weightsIH, previous.weightsIH);
  assert.deepEqual(nd.policyLayout.outputs, previous.policyLayout.outputs);
  assert.equal(ORGAN_INPUTS, 16);
  const layout = nd.policyLayout, i = layout.inputs.findIndex(depthColumn);
  assert.ok(coreColumns(layout).includes(i));
  assert.ok(temporalColumns(layout, { mask: MEMBRANE }).includes(i));
  assert.ok(!temporalColumns(layout, { mask: SIGHT }).includes(i));
  assert.ok(validCommands(b, rules));
  assert.ok(validCommands(b));
  assert.ok(validCommandColumns(layout, true, undefined, rules));
  assert.ok(!validCommandColumns(layout, true, undefined, rules - 1));
  assert.ok(!validCommandColumns(previous.policyLayout, true, undefined, rules));
  const mixed = structuredClone(layout);
  mixed.inputs[i] = previous.policyLayout.inputs[i];
  assert.ok(!validCommandColumns(mixed, true, undefined, rules));
  assert.ok(!validCommandColumns(mixed, true));
  for (let k = 0; k < 10; k++) w.step();
  const value = nd.pendingState[i];
  assert.ok(value >= 0 && value <= 1);
  nd.pendingState[i] = 1.001;
  assert.ok(!validCommands(b, rules));
  nd.pendingState[i] = value;
  assert.ok(validCommands(b, rules));
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  for (let k = 0; k < 5; k++) { w.step(); copy.step(); }
  assert.equal(await digest(w), await digest(copy));
});
