import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { NodeType as N, MovementType as M } from '../../js/classes/constants.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { snapshotBites } from '../../sim-server/public/observatory/biteHistory.mjs';
import { prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';

// Keep the actual digestion, injury, grid scan and end-of-tick path. No
// controller, default activation or grab command runs in the chamber.
async function chamber(t, type, rules = 61) {
  const w = await createBasin({ seed: 7319, rules, gpu: false });
  t.after(() => w.dispose());
  const [body, other] = w.population;
  const p = body.massPoints[0];
  body.massPoints = [p];
  body.springs = [];
  body.brain.brainNode = null;
  p.neuronData = null;
  p.nodeType = type;
  p.radius = 2;
  p.movementType = M.FLOATING;
  p.currentExertionLevel = 0;
  p.predatorRadiusGene = 7;
  Object.assign(p.pos, { x: 23, y: 23 });
  body.setNutrientField(null);
  body.creatureEnergy = other.creatureEnergy = 50;
  const grid = Array.from({ length: config.GRID_ROWS * config.GRID_COLS }, () => []);
  body.setSpatialGrid(grid);
  const touch = (x, item) => grid[Math.floor(x / config.GRID_CELL_SIZE)].push(item);
  const prey = (x, options) => {
    const q = { pos: { x, y: 23 }, radius: 1, ...options };
    touch(x, { type: 'softbody_point', pointRef: q, bodyRef: other });
    return q;
  };
  const food = (x, radius) => {
    const particleRef = { pos: { x, y: 23 }, radius, life: 1, isEaten: false, detritusEnergy: 2 };
    touch(x, { type: 'particle', particleRef });
    return particleRef;
  };
  return { body, other, p, food, prey, step: () => body._finalizeUpdateAndCheckStability(DT) };
}

test('a depleted mouth leaves the same touching grain available until supply returns', async t => {
  const { body, p, food, step } = await chamber(t, N.EATER, 150);
  const grain = food(25, 1.5);
  body.currentMaxEnergy = 100;
  body.creatureEnergy = 2;
  prepareTissuePower(body);
  step();
  assert.ok(!grain.isEaten && !p.fedLastTick);
  assert.equal(body.creatureEnergy, 2);
  body.creatureEnergy = 10;
  prepareTissuePower(body);
  step();
  assert.ok(grain.isEaten && p.fedLastTick);
  assert.ok(body.creatureEnergy>10);
});

test('drained attractors and repulsors stop acting on a neighbor in range', async t => {
  for (const type of [N.ATTRACTOR, N.REPULSOR]) {
    const { body, p, prey, step } = await chamber(t, type, 150);
    prey(26, { isFixed:true });
    p.currentExertionLevel = 1;
    body.currentMaxEnergy = 100;
    function force(energy) {
      let x = 0;
      p.applyForce = f => { x += f.x; };
      body.creatureEnergy = energy;
      prepareTissuePower(body);
      step();
      return x;
    }
    assert.equal(force(2),0);
    const half = force(4.5), full = force(10);
    assert.ok(type === N.ATTRACTOR ? full > 0 : full < 0);
    assert.ok(half*full > 0 && Math.abs(half) < Math.abs(full));
  }
});

test('passive mouth catches the rim of a drifting grain across a bucket edge, independent of effort', async (t) => {
  const { p, body, step, food } = await chamber(t, N.EATER);
  const near = food(26.5, 1.5),
    miss = food(26.5, 1.49);
  p.movementType = M.FIXED;
  step();
  assert.ok(near.isEaten && !miss.isEaten);
  assert.equal(body.creatureEnergy, 52);
  assert.equal(sampleOrganSenses(body, p)[6], 1);
  p.currentExertionLevel = 1;
  step();
  assert.equal(miss.isEaten, false);
  assert.equal(body.creatureEnergy, 52);
  assert.equal(sampleOrganSenses(body, p)[6], 0);
});

test('R107 stores a share of the particle actually taken after the reserve limit', async (t) => {
  const { body, p, food, step } = await chamber(t, N.EATER, 107);
  const grain = food(25, 1.5);
  delete grain.detritusEnergy;
  p.shell = 0;
  body.surfaceGenes.packing = .5;
  body.currentMaxEnergy = body.creatureEnergy;
  const initial = body.autonomousInvestment ?? 0;
  step();
  assert.ok(p.feedingContact && !p.fedLastTick);
  assert.equal(grain.foodFraction, undefined);
  assert.deepEqual(body.provisions, emptyProvisions());

  body.currentMaxEnergy += 8;
  step();
  assert.ok(p.fedLastTick && !grain.isEaten);
  assert.equal(grain.foodFraction, (config.ENERGY_PER_PARTICLE - 8) / config.ENERGY_PER_PARTICLE);
  assert.equal(body.energyGainedFromEating, 8);
  assert.equal(body.creatureEnergy, 57);
  assert.deepEqual(body.provisions, { ...emptyProvisions(), held: 1, particles: 1 });
  assert.equal(body.autonomousInvestment - initial, 1);
});

test('passive fang feeds once per prey and tick even at rest, with no long-range bite', async (t) => {
  const { p, body, other, step, prey } = await chamber(t, N.PREDATOR);
  const first = prey(27.9),
    second = prey(27.8, { isFixed: true });
  prey(23.1, { detached: true });
  p.movementType = M.FIXED;
  step();
  const taken = 50 - other.creatureEnergy;
  assert.ok(taken > 0 && Math.abs(taken - 1.85) < 1e-10);
  assert.equal(body.creatureEnergy - 50, taken);
  assert.equal(sampleOrganSenses(body, p)[6], 1);
  p.currentExertionLevel = 1;
  step();
  assert.equal(50 - other.creatureEnergy, 2 * taken);
  first.pos.x = second.pos.x = 28;
  step();
  assert.equal(50 - other.creatureEnergy, 2 * taken);
  assert.equal(sampleOrganSenses(body, p)[6], 0);
});

test('a rule 60 fang still needs a command', async (t) => {
  const { p, other, step, prey } = await chamber(t, N.PREDATOR, 60);
  prey(25);
  step();
  assert.equal(other.creatureEnergy, 50);
  p.currentExertionLevel = 1;
  step();
  assert.ok(other.creatureEnergy < 50);
  assert.equal(p.fedLastTick, undefined);
});

test('feeding removes motor rows, retains independent grips and preserves sensory feedback in saves and recordings', async (t) => {
  const w = await createBasin({ gpu: false, seed: 7319, rules: 61 });
  t.after(() => w.dispose());
  assert.equal(snapshotBites(w), undefined);
  await w.step();
  let total = 0,
    grips = 0;
  for (const b of w.population) {
    const d = b.brain.brainNode.neuronData;
    assert.equal(d.commandFeedback.length * 2, d.outputVectorSize);
    assert.equal(d.policyLayout.outputs.length, d.outputVectorSize);
    assert.ok(d.policyLayout.outputs.every((k) => !/\/(PREDATOR|EATER)\//.test(k)));
    for (const a of d.currentFrameActionDetails) {
      assert.ok(!/^(Predator|Eater) /.test(a.label));
      assert.ok(a.outputIndex < d.outputVectorSize);
    }
    assert.equal(b.energyCostFromEaterNodes + b.energyCostFromPredatorNodes, 0);
    for (const p of b.massPoints)
      if (p.nodeType <= 1) {
        total++;
        if (!p.canBeGrabber) continue;
        grips++;
        assert.ok(d.policyLayout.outputs.includes(p.policyOrigin + '/' + p.nodeType + '/GRABBER_TOGGLE/0'));
      }
  }
  assert.ok(total && grips);
  const b = w.population.find((b) => b.massPoints.some((p) => p.nodeType <= 1));
  const i = b.massPoints.findIndex((p) => p.nodeType <= 1);
  b.massPoints[i].fedLastTick = true;
  const bytes = encodeBody(b);
  assert.ok(decodeBody(bytes, {}, 61).massPoints[i].fedLastTick);
  assert.throws(() => decodeBody(bytes, {}, 60), /specimen/);
  const packet = packView(w, b.id).packet;
  for (const display of [unpackView(packet), unpackRecording(packet)]) {
    assert.ok(display.living.get(b.id).massPoints[i].fedLastTick);
  }
});

test('resumption requires a real previous feeding turn and a bounded food footprint', async (t) => {
  const w = await createBasin({ seed: 7319, rules: 61, gpu: false });
  t.after(() => w.dispose());
  const p = w.population.flatMap((b) => b.massPoints).find((p) => p.nodeType <= 1);
  const { checkpointFrames, loadFrames } = await import(
    '../../sim-server/public/observatory/checkpoints.mjs'
  );
  const restore = () => loadFrames(new Response(checkpointFrames(w)).body, undefined, { gpu: false });
  p.fedLastTick = true;
  await assert.rejects(restore());
  delete p.fedLastTick;
  await w.step();
  const fed = p.fedLastTick;
  assert.equal(typeof fed, 'boolean');
  delete p.fedLastTick;
  await assert.rejects(restore());
  p.fedLastTick = fed;
  w.state.particles[0].radius = 100;
  await assert.rejects(restore());
});
