import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { auditEncounters, approach, identify, observer } from '../../scripts/audit-particle-encounters.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../../sim-server/public/observatory/checkpoints.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';

const world = { width: 600, height: 440 };
const particle = (x, y) => ({ pos: { x, y }, radius: 1, life: 1, walkKey: 12 });

test('resolve the measured ray across a corner, refusing coincident identities', () => {
  const eye = { pos: { x: 1, y: 1 }, eyeSeedCoat: -1, nearestTargetMagnitude: 5 / 52,
    nearestTargetDirection: Math.atan2(-4, -3) };
  const target = particle(598, 437);
  const other = particle(598, 437);
  const seed = { kind: 'seed', x: 598, y: 437, coat: .2 };
  assert.equal(identify(eye, [particle(2, 1), seed, target], world, 52), target);
  assert.equal(identify(eye, [target, other], world, 52), null);
  other.life = 0;
  assert.equal(identify(eye, [target, other], world, 52), target);
  eye.eyeSeedCoat = .2;
  assert.equal(identify(eye, [seed, target], world, 52), seed);
  seed.consumed = true;
  assert.equal(identify(eye, [seed, target], world, 52), null);
});

test('endpoint contributions distinguish arriving food, a moving mouth and separation', () => {
  const m = { x: 2, y: 4 }, s = { x: 596, y: 4 };
  const food = approach(world, m, s, m, { x: 0, y: 4 });
  assert.equal(food.foodClosure, 4);
  assert.equal(food.mouthClosure, 0);
  const both = approach(world, m, s, { x: 599, y: 4 }, { x: 595, y: 4 });
  assert.equal(both.mouthClosure, 3);
  assert.equal(both.foodClosure, -1);
  assert.equal(both.mouthClosure + both.foodClosure, both.initial - both.final);
});

test('repeated receipts and duplicate eyes do not inflate first-sighting evidence', () => {
  const w = { ...world, tick: 20 }, mouth = { ...particle(10, 10), nodeType: N.EATER };
  const b = { observation: {}, massPoints: [mouth], getAveragePosition: () => ({ ...mouth.pos }), energyGainedFromEating: 0 };
  const eye = { pos: { x: 12, y: 8 }, seesTarget: true };
  let next = 0;
  const o = observer(w, b, () => ++next);
  const p = particle(16, 10), second = particle(16, 10);
  o.look(eye, p);
  o.look(eye, p);
  w.tick++;
  mouth.pos.x = 15;
  o.look(eye, p);
  p.foodFraction = .75;
  o.contact(p);
  o.contact(p);
  o.bite(mouth, p, 4);
  w.tick++;
  o.contact(p);
  o.bite(mouth, p, 2);
  o.contact(second);
  o.bite(mouth, second, 1);
  const d = { ...particle(15, 10), detritusEnergy: 1 };
  o.look(eye, d);
  o.contact(d);
  o.bite(mouth, d, 1);
  const seed = { kind: 'seed', x: 14, y: 10 };
  o.contact(seed);
  o.bite(mouth, seed, 3);
  b.observation.seedIntake = 3;
  b.energyGainedFromEating = 11;
  const r = o.finish();
  assert.equal(r.plankton.seen, 1);
  assert.equal(r.targets[0].sightTicks, 2);
  assert.equal(r.targets[0].contactTicks, 2);
  assert.equal(r.targets[0].initialFraction, .75);
  assert.equal(r.meals[0].movement.centerTravel, 5);
  assert.equal(r.plankton.eaten, 2);
  assert.equal(r.plankton.bites, 3);
  assert.equal(r.plankton.priorSight, 1);
  assert.equal(r.plankton.sawBeforeFirstContact, 1);
  assert.equal(r.plankton.noSight, 1);
  assert.equal(r.detritus.sameTickOnly, 1);
  assert.equal(r.seed.energy, 3);
  assert.equal(r.meals[0].prior, 20);
  assert.equal(r.meals[0].gapAtFirstSight, 4);
  assert.equal(r.meals[1].repeat, true);
  assert.equal(r.meals[1].source, r.meals[0].source);
  assert.notEqual(r.meals[2].source, r.meals[0].source);
});

test('ordinary and observed physical runs have identical full checkpoints', async () => {
  const opts = { rules: 103, seed: 1321, scale: 1, habitat: 'basin', gpu: false };
  const ordinary = await createBasin(opts), hash = createHash('sha256');
  try {
    for (let i = 0; i < 10; i++) ordinary.step();
    for await (const block of checkpointBlocks(ordinary)) hash.update(block);
  } finally {
    ordinary.dispose();
  }
  const w = await createBasin(opts);
  try {
    const result = await auditEncounters(w, w.population.map(b => b.id), 10);
    assert.equal(result.digest, hash.digest('hex'));
    assert(result.subjects.some(b => b.meals.length));
    assert(result.subjects.some(b => b.plankton.seen));
    assert(result.subjects.every(b => b.unresolved === 0));
    assert(w.population.every(b => !Object.hasOwn(b, 'onParticleBite')));
  } finally {
    w.dispose();
  }
});
