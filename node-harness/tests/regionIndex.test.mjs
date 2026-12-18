import test from 'node:test';
import assert from 'node:assert/strict';
import { regionIndex } from '../../sim-server/public/observatory/regions.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

function check(sites, support2, probes) {
  const nearby = regionIndex(sites, support2);
  let pruned = false;
  for (const [x, y] of probes) {
    const local = nearby(x, y);
    const distance = (s) => (x - s.x) ** 2 + (y - s.y) ** 2;
    const second = sites.map(distance).sort((a, b) => a - b)[1] ?? Infinity;
    const needed = (s) => distance(s) <= Math.max(second, support2);
    // Keep identity and input order, including all ties at second place.
    const want = sites.filter(needed);
    const got = local.filter(needed);
    assert.equal(got.length, want.length);
    for (let i = 0; i < want.length; i++) assert.equal(got[i], want[i]);
    if (local.length < sites.length) pruned = true;
  }
  return pruned;
}

test('regional candidates retain distant nearest ties even with no mixing support', () => {
  const sites = [
    { x: 0, y: 0 }, { x: 1024, y: 0 }, { x: 512, y: 512 }, { x: 512, y: 512 },
    ...Array.from({ length: 40 }, (_, i) => ({ x: 5000 + i, y: 8000 })),
  ];
  const probes = [[512, 0], [0, 0], [512, 512], [-120, -20], [512 - 1e-12, 0], [512 + 1e-12, 0]];
  assert.equal(check(sites, 1, probes), true);
  check(sites, 512 ** 2, probes);
  check(sites.slice(0, 1), 1, probes);
});

test('regional candidates retain contributors beyond the nearest pair, including warped edges', () => {
  const rng = mulberry32(7319);
  const sites = Array.from({ length: 150 }, () => ({ x: rng() * 12000, y: rng() * 8800 }));
  const probes = Array.from({ length: 256 }, () => [rng() * 12520 - 260, rng() * 9320 - 260]);
  probes.push([-260, -260], [12260, 9060], [0, 0], [12000, 8800], [512, 512], [1024, 0]);
  for (const spacing of [815, 1060]) assert.equal(check(sites, (1.26 * spacing) ** 2, probes), true);
});
