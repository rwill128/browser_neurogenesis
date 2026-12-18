import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { nearbyBirth } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' vs ' + b);

test('local birth proposals turn and reflect with sampled sites and respect the radial gene', () => {
  const origin = { x: 50, y: 50 };
  function probes(turn, sign) {
    const sites = [0.25, 2.2, 4.9].map((a, i) => {
      const angle = turn + sign * a,
        r = [10, 15, 20][i];
      return { angle, x: 50 + r * Math.cos(angle), y: 50 + r * Math.sin(angle) };
    });
    const points = [{ radius: 0.4 }, { radius: 1.7 }],
      last = sites.at(-1),
      results = [];
    const answer = nearbyBirth(points, origin, 20, sites, (dx, dy) => {
      const x = last.x + dx,
        y = last.y + dy;
      const d = Math.hypot(x - 50, y - 50);
      assert.ok(d >= 10 && d <= 20);
      close(Math.min(...sites.map((s) => Math.hypot(x - s.x, y - s.y))), 0.8);
      results.push([x - 50, y - 50]);
      return false;
    });
    assert.equal(answer, null);
    assert.ok(results.length > 0 && results.length < 18);
    return results;
  }
  const base = probes(0, 1);
  for (const sign of [1, -1]) {
    const a = 1.1,
      transformed = probes(a, sign);
    assert.equal(base.length, transformed.length);
    for (const [i, [x, y]] of base.entries()) {
      close(transformed[i][0], x * Math.cos(a) - sign * y * Math.sin(a));
      close(transformed[i][1], x * Math.sin(a) + sign * y * Math.cos(a));
    }
  }
});

async function attempt(rules, onTrial, acceptShift, tries = 3) {
  const world = await createBasin({ seed: 231, gpu: false, rules });
  const attempts = config.OFFSPRING_PLACEMENT_ATTEMPTS;
  try {
    config.OFFSPRING_PLACEMENT_ATTEMPTS = tries;
    const p = world.population[0];
    p.creatureEnergy = p.currentMaxEnergy;
    p.canReproduce = true;
    p.failedReproductionCooldown = 0;
    p.numOffspring = 2;
    p.offspringSpawnRadius = 30;
    world.state.nutrientField.fill(1);
    const draws = [],
      ordinary = [],
      byChild = new Set(),
      probes = [],
      admitted = [],
      debits = [];
    const rng = mulberry32(6);
    const reproductionIndex = { population: world.population, countNearby: () => 0 };
    p._applyReproductionResourceDebitAt = (x, y) => debits.push({ x, y });
    const birthSpace = {
      canPlace(child, parent, population, index, dx, dy) {
        assert.equal(parent, p);
        assert.equal(population, world.population);
        assert.equal(index, reproductionIndex);
        const point = child.massPoints[0];
        if (dx === undefined) {
          byChild.add(child);
          ordinary.push([point.pos.x, point.pos.y]);
          return ordinary.length === onTrial;
        }
        assert.equal(child, Array.from(byChild).at(-1));
        const final = ordinary.at(-1);
        assert.equal(point.pos.x, final[0]);
        assert.equal(point.pos.y, final[1]);
        const x = point.pos.x + dx,
          y = point.pos.y + dy;
        close(
          Math.min(...ordinary.slice(-3).map(([a, b]) => Math.hypot(x - a, y - b))),
          Math.min(2, ...child.massPoints.map((q) => 2 * q.radius)),
        );
        probes.push({ x, y, vx: point.pos.x - point.prevPos.x, vy: point.pos.y - point.prevPos.y });
        return acceptShift;
      },
      reserve(child) {
        admitted.push(child);
      },
    };
    const children = withRandomSource(
      () => {
        const draw = rng();
        draws.push(draw);
        return draw;
      },
      () => p.reproduce({ reproductionIndex, birthSpace }),
    );
    assert.deepEqual(children, admitted);
    assert.equal(debits.length, admitted.length);
    if (children.length) {
      const child = children[0],
        first = child.massPoints[0],
        center = child.getAveragePosition();
      close(debits[0].x, center.x);
      close(debits[0].y, center.y);
      const cost = p.currentMaxEnergy * config.OFFSPRING_INITIAL_ENERGY_SHARE;
      close(child.creatureEnergy, cost);
      close(p.creatureEnergy, (p.currentMaxEnergy - cost) * (1 - config.REPRODUCTION_ADDITIONAL_COST_FACTOR));
      assert.equal(p.reproductionEventsCompleted, 1);
      if (probes.length) {
        assert.equal(child, Array.from(byChild).at(-1));
        close(first.pos.x, probes[0].x);
        close(first.pos.y, probes[0].y);
        close(first.pos.x - first.prevPos.x, probes[0].vx);
        close(first.pos.y - first.prevPos.y, probes[0].vy);
      }
    } else {
      close(p.creatureEnergy, p.currentMaxEnergy);
      assert.equal(p.failedReproductionCooldown, config.FAILED_REPRODUCTION_COOLDOWN_TICKS);
      assert.equal(p.reproductionEventsCompleted, 0);
    }
    return { draws, ordinary, probes: probes.length, children: children.length, debits };
  } finally {
    config.OFFSPRING_PLACEMENT_ATTEMPTS = attempts;
    world.dispose();
  }
}

test('all regular siblings retain their draws, accepted sites, charges and precedence', async () => {
  for (const onTrial of [1, 5]) {
    const old = await attempt(71, onTrial, true);
    assert.equal(old.children, 1);
    assert.equal(old.probes, 0);
    assert.deepEqual(await attempt(72, onTrial, true), old);
  }
});

test('a completely blocked brood tries only its last embryo, once, with no new draw', async () => {
  const old = await attempt(71, 0, true),
    shifted = await attempt(72, 0, true),
    blocked = await attempt(72, 0, false);
  assert.equal(old.ordinary.length, 6);
  assert.equal(old.probes, 0);
  assert.equal(shifted.probes, 1);
  assert.equal(shifted.children, 1);
  assert.equal(blocked.children, 0);
  assert.ok(blocked.probes > 0 && blocked.probes <= 18);
  assert.ok((await attempt(72, 0, false, 9)).probes <= 18);
  for (const current of [shifted, blocked]) {
    assert.deepEqual(current.draws, old.draws);
    assert.deepEqual(current.ordinary, old.ordinary);
  }
});
