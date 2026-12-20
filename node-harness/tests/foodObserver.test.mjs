import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { compareEye } from '../../scripts/audit-vision.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

async function digest(w) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(w)) hash.update(frame);
  return hash.digest('hex');
}

// Keep a founder's actual sensors, controller, muscles and mouths. Offer
// one piece of detritus at a mouth with room for only a partial transfer.
async function chamber(t, seam, rules = 111) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const body = w.living.get(5), mouth = body.massPoints.find(p => p.nodeType === NodeType.EATER);
  const eye = body.massPoints.find(p => p.nodeType === NodeType.EYE);
  assert.equal(eye.eyeTargetType, EyeTargetType.PARTICLE);
  if (seam) body.translateBody(w.width - 2 - eye.pos.x, 0);
  const particle = w.state.particles[0];
  w.state.particles.length = 1;
  particle.pos.copyFrom(mouth.pos);
  particle.pos.x %= w.width;
  particle.vel.x = particle.vel.y = 0;
  particle.detritusEnergy = 16;
  body.creatureEnergy = body.currentMaxEnergy - 4;
  body.surfaceGenes.packing = 1;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  return { w, body, mouth, eye, particle, grid: w.state.spatialGrid };
}

for (const seam of [false, true]) {
  const place = seam ? 'across a join' : 'in the interior';
  test('the same particle is seen and paid once ' + place + ', without changing replay', async t => {
    const { w, body, mouth, eye, particle, grid } = await chamber(t, seam);
    const { w: plain } = await chamber(t, seam);
    const events = [], receipts = [];
    Object.defineProperty(body, 'onParticleBite', { value: (...row) => receipts.push(row) });
    grid.observeFood = {
      sight(b, p, food) {
        assert.equal(b, body);
        assert.equal(p, eye);
        assert.equal(food, particle);
        assert.equal(p.seesTarget, true);
        assert.equal(p.eyeSeedCoat, -1);
        events.push('seen');
      },
      bite(b, p, food, amount) {
        assert.equal(b, body);
        assert.equal(p, mouth);
        assert.equal(food, particle);
        assert.ok(amount > 0 && amount < 16);
        assert.equal(b.energyGainedFromEating, amount);
        events.push('paid');
      },
    };
    w.step();
    plain.step();
    assert.deepEqual(events, ['seen', 'paid']);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0][1], particle);
    assert.equal(receipts[0][2], body.energyGainedFromEating);
    assert.ok(body.provisions.held > 0);
    assert.equal(particle.detritusEnergy, 16 - receipts[0][2]);
    if (seam) assert.ok(eye.eyeScanX - particle.pos.x > w.width / 2);
    assert.equal(await digest(w), await digest(plain));
  });

  test('only the final loose-food winner counts ' + place + ', even after optical retries and audit probes', async t => {
    const { body, eye, particle, grid, w } = await chamber(t, seam);
    const x = dx => (eye.pos.x + dx) % w.width, y = eye.pos.y;
    const near = { pos: { x: x(8), y }, life: 1 };
    Object.assign(particle.pos, { x: x(16), y });
    const other = { massPoints: [{ pos: { x: x(10), y }, radius: 1 }] };
    rebuildSpatialGrid({ spatialGrid: grid, softBodyPopulation: [body, other], particles: [particle, near] }, config);
    grid.stationaryFoodCellSize = config.GRID_CELL_SIZE;
    const seed = { kind: 'seed', x: x(4), y, coat: 0, consumed: true };
    const meals = seedMeals([seed], {}, config);
    meals.reset(DT, 1, 1);
    meals.index(0, seed, seed.x, seed.y);
    grid.seedSight = meals.sight;
    const light = new Float64Array(w.width).fill(1);
    const fluid = { scaleX: 1, scaleY: 1, IX: x => (x + w.width) % w.width };
    const seen = [];
    grid.observeFood = { sight: (b, p, food) => seen.push(food), bite: assert.fail };
    const scan = () => body._updateEyeNodes(fluid, light, DT, body.brain.brainNode);
    scan();
    assert.equal(seen[0], near);
    light[Math.floor(near.pos.x)] = 0;
    scan();
    assert.equal(seen[1], particle);
    body._updateEyeNodes(fluid, light); // no controller call
    assert.equal(compareEye(body, eye, fluid, light).to, 'loose');
    seed.consumed = false;
    scan();
    assert.equal(eye.eyeSeedCoat, 0);
    light.fill(0);
    scan();
    assert.equal(eye.seesTarget, false);
    light.fill(1);
    eye.eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
    scan();
    assert.equal(eye.seesTarget, true);
    assert.equal(seen.length, 2);
  });
}

test('brain loss leaves a paid meal observable, while contact at capacity and older worlds stay silent', async t => {
  const { w, body, mouth, eye, grid } = await chamber(t, false);
  for (const p of body.massPoints) p.neuronData = null;
  body.brain.brainNode = null;
  let payments = 0;
  grid.observeFood = { sight: assert.fail, bite: () => payments++ };
  body.creatureEnergy = body.currentMaxEnergy;
  rebuildSpatialGrid(w.state, config);
  body._finalizeUpdateAndCheckStability(DT);
  assert.equal(mouth.feedingContact, true);
  assert.equal(payments, 0);
  body.creatureEnergy -= 4;
  w.step();
  assert.equal(eye.seesTarget, true);
  assert.equal(payments, 1);
  const prior = await chamber(t, false, 110);
  prior.grid.observeFood = { sight: assert.fail, bite: assert.fail };
  prior.w.step();
  assert.ok(prior.eye.seesTarget && prior.body.energyGainedFromEating > 0);
});
