import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../../sim-server/public/observatory/checkpoints.mjs';

test('each animal is observed once in population order after its reef and wall corrections', () => {
  const a = new MassPoint(2.1, 50, 1, 2);
  const b = new MassPoint(8.1, 50, 1, 2);
  const c = new MassPoint(84, 18, 1, 2);
  const bodies = [{ id: 4, massPoints: [a, b] }, { id: 9, massPoints: [c] }];
  const reefs = createReefs({
    state: { softBodyPopulation: bodies, particles: [] },
    config: { WORLD_WIDTH: 100, WORLD_HEIGHT: 100, EVOLUTION_RULES: 58 },
    snapshot: [{ id: 1, x: 20, y: 50, radius: 10, mass: 4, vx: -18, vy: 0, fixed: false }],
  });
  const record = (body) => [body.id, body.reefContacts, ...body.massPoints.flatMap(p => [p.pos.x, p.pos.y])];
  const events = [];
  reefs.step(1 / 60, [], null, body => events.push(record(body)));
  assert.equal(a.pos.x, a.radius);
  assert.equal(b.reefContact.id, 1);
  assert.equal(c.reefContact, null);
  assert.deepEqual(events, bodies.map(record));
});

test('immediate observation matches the deferred sweep with a pinned census, births and feeding', async () => {
  async function run(defer) {
    const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 58 });
    try {
      if (defer) {
        const step = w.fluid.reefs.step;
        w.fluid.reefs.step = (dt, motes, regions, observe) => {
          step(dt, motes, regions);
          for (const b of w.population) observe(b);
        };
      }
      const hashes = [];
      for (let tick = 1; tick <= 240; tick++) {
        if (tick === 36) w.pinAncestry();
        if (tick === 60) w.brush('feed', 214, 220);
        w.step();
        if (tick === 36 || tick === 120 || tick === 240) {
          const hash = createHash('sha256');
          for await (const bytes of checkpointBlocks(w)) hash.update(bytes);
          hashes.push(hash.digest('hex'));
        }
      }
      assert.ok(w.births > 0);
      assert.ok(w.population.some(b => b.observation.lastMeal > 0));
      return hashes;
    } finally {
      w.dispose();
    }
  }
  assert.deepEqual(await run(false), await run(true));
});
