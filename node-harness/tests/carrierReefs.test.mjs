import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  loadStream,
  saveStream,
  checkpointFrames,
} from '../../sim-server/public/observatory/checkpoints.mjs';

const circle = (x = 100, y = 100, fixed = true) => ({
  x,
  y,
  radius: 10,
  fixed,
  vx: 0,
  vy: 0,
  mass: 7,
  grips: 0,
});
function fixture(...rocks) {
  const state = { softBodyPopulation: [], particles: [] };
  rocks.forEach((r, i) => (r.id = i + 1));
  const config = { WORLD_WIDTH: 600, WORLD_HEIGHT: 440, EVOLUTION_RULES: 50 };
  return createReefs({ state, config, snapshot: rocks });
}
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);
const grain = (x, y) => ({ kind: 'pollen', x, y, vx: 0, vy: 0, landed: false });
const gap = (m, r) => Math.hypot(m.x - r.x, m.y - r.y) - r.radius;

test('a fast carrier cannot tunnel and a glancing impact preserves tangential speed', () => {
  for (const [kind, radius] of [
    ['pollen', 0.8],
    ['seed', 2.2],
  ]) {
    const r = circle(),
      reefs = fixture(r);
    const m = { ...grain(135, 100), kind, vx: 42 };
    reefs.deflect(m, 65, 100);
    close(m.x, 90 - radius);
    close(m.vx, -42 * 0.12);
    close(r.vx, 0);
    const tangent = { ...grain(93, 101), kind, vx: 3, vy: 0.6 };
    reefs.deflect(tangent, 90 - radius, 100);
    close(tangent.x, 90 - radius);
    close(tangent.y, 101);
    close(tangent.vy, 0.6);
    assert.ok(tangent.vx < 0);
  }
});

test('a moving rock can sweep over stationary pollen and push a grounded seed without relaunching it', () => {
  for (const landed of [false, true]) {
    const r = circle(100, 100, false);
    r.vx = 240;
    const reefs = fixture(r),
      m = { ...grain(113, 100), kind: landed ? 'seed' : 'pollen', landed, age: 4, readyAt: 5, life: 11 };
    const tracked = [];
    reefs.step(DT, [m], { trackMote: (carrier) => tracked.push(carrier) });
    close(gap(m, r), landed ? 2.2 : 0.8);
    assert.ok(m.x > 113 && r.x > 103);
    assert.equal(m.landed, landed);
    assert.equal(m.age, 4);
    assert.equal(m.life, 11);
    assert.equal(m.readyAt, 5);
    assert.equal(tracked.length, 1);
    assert.equal(tracked[0], m);
    if (landed) assert.equal(m.vx, 0);
    else {
      const incoming = 240 * Math.exp(-1.8 * DT);
      close(r.mass * r.vx + 0.005 * 0.8 ** 2 * m.vx * 100, r.mass * incoming);
      assert.ok(m.vx > 0);
    }
  }
});

test('an old rock sweep cannot strike twice and open-water motion is unchanged', () => {
  const r = { ...circle(105, 100, false), prevX: 100, prevY: 100 };
  const reefs = fixture(r),
    m = grain(90, 100);
  reefs.deflect(m, 90, 100);
  assert.deepEqual(m, grain(90, 100));
  const far = { ...grain(508, 410), vx: 1.2, vy: -0.1 };
  const before = { ...far };
  reefs.deflect(far, 506, 411);
  reefs.step(DT, [far]);
  assert.deepEqual(far, before);
});

test('a settled seed squeezed between two rocks or between a rock and the wall stays clear and at rest', () => {
  for (const rocks of [[circle(100, 100), circle(120, 100)], [circle(10, 100)], [circle(590, 100)]]) {
    const reefs = fixture(...rocks);
    const m = {
      ...grain(rocks.length === 2 ? 110 : rocks[0].x < 100 ? 0 : 599.999, 101),
      kind: 'seed',
      landed: true,
    };
    reefs.step(DT, [m]);
    assert.ok(m.x >= 0 && m.x < 600 && m.y >= 0 && m.y < 440);
    assert.ok(m.y > 100);
    for (const r of rocks) assert.ok(gap(m, r) >= 2.2 - 1e-8);
    assert.equal(m.vx, 0);
    assert.equal(m.vy, 0);
  }
});

test('three slowly closing rocks cannot eject a trapped seed through a narrower opening', () => {
  for (const landed of [false, true]) {
    const rocks = [0, 1, 2].map((i) => {
      const angle = Math.PI / 2 + (i * Math.PI * 2) / 3;
      const x = Math.cos(angle), y = Math.sin(angle);
      return { ...circle(101 + 11.2001 * x, 104 + 11.2001 * y, false), radius: 9, vx: -0.1 * x, vy: -0.1 * y };
    });
    const reefs = fixture(...rocks), m = { ...grain(101, 104), kind: 'seed', landed };
    for (const r of rocks) assert.ok(gap(m, r) > 2.2);
    reefs.step(DT, [m]);
    // Each rock has advanced less than 0.002. The far intersections
    // of its margins are over 11 units outside the pocket.
    assert.ok(Math.hypot(m.x - 101, m.y - 104) < 0.005);
    for (const r of rocks) assert.ok(gap(m, r) > 2.195);
    assert.equal(m.landed, landed);
  }
});

test('an oblique approach cannot force pollen through a closed gap', () => {
  const rocks = [
    { ...circle(135.96, 97.93), radius: 7.23 },
    { ...circle(125.92, 107.31), radius: 6.35 },
  ];
  const reefs = fixture(...rocks);
  const m = { ...grain(129.82, 103.71), vx: 1.704, vy: 2.166 };
  reefs.deflect(m, 126.98, 100.1);
  for (const r of rocks) assert.ok(gap(m, r) >= 0.8 - 1e-8);
});

test('a deflection beside a spatial bucket boundary accounts for both rocks', () => {
  const rocks = [
    { ...circle(128.449, 144.147, false), radius: 10.924 },
    { ...circle(122.836, 121.036, false), radius: 10.307 },
  ];
  const reefs = fixture(...rocks);
  const m = { ...grain(129.032, 131.648), kind: 'seed', vx: -2.395, vy: 0.246 };
  reefs.deflect(m, 133.023, 131.238);
  for (const r of rocks) assert.ok(gap(m, r) >= 2.2 - 1e-8);
});

test('a seed retains its core during prolonged asymmetric compression', () => {
  const rocks = [
    [96.34, 123.31, 10.34, 3.34, 3.72],
    [113.06, 129.87, 6.58, -4.75, 1.57],
    [102.86, 142.08, 7.43, 0.97, -4.90],
  ].map(([x, y, radius, vx, vy]) => ({
    ...circle(x, y, false), radius, vx, vy, mass: 1 + radius ** 2 * 0.06,
  }));
  const reefs = fixture(...rocks);
  const m = { ...grain(104.73, 132.64), kind: 'seed', landed: true };
  let minimum = Infinity;
  for (let i = 0; i < 90; i++) {
    const { x, y } = m;
    reefs.step(DT, [m]);
    assert.ok(Math.hypot(m.x - x, m.y - y) < 0.15);
    for (const r of rocks) minimum = Math.min(minimum, gap(m, r));
  }
  close(minimum, 0.8);
});

test('a real grain from #622 hits fixed rock 60 on the same path after saving in flight', async (t) => {
  const create = (rules) => createBasin({ gpu: false, scale: 4, seed: 7319, rules });
  const old = await create(49);
  const locate = (w) =>
    w.dispersal.motes.find(
      (m) => m.kind === 'pollen' && m.donor.record.id === 622 && w.tick - Math.round(m.age / DT) === 8,
    );
  const rock = (w) => w.rocks.find((r) => r.id === 60);
  while (old.tick < 26) old.step();
  assert.ok(gap(locate(old), rock(old)) < -2);
  old.dispose();
  const w = await create(50);
  t.after(() => w.dispose());
  while (w.tick < 17) w.step();
  const file = await new Response(saveStream(w)).blob();
  async function follow(v) {
    const m = locate(v),
      r = rock(v);
    assert.ok(m.vx > 0);
    let nearest = Infinity;
    while (v.tick < 26) {
      v.step();
      nearest = Math.min(nearest, gap(m, r));
    }
    // The remaining tangential displacement after contact moves the
    // center slightly outside the circle at the end of the step.
    assert.ok(nearest >= 0.8 - 1e-8 && nearest < 0.801);
    assert.ok(m.vx < 0 && gap(m, r) > 1);
    const hash = createHash('sha256');
    for await (const bytes of checkpointFrames(v)) hash.update(bytes);
    return hash.digest('hex');
  }
  const reference = await follow(w);
  const resumed = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => resumed.dispose());
  assert.equal(await follow(resumed), reference);
});
