import test from 'node:test';
import assert from 'node:assert/strict';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { createReefLight } from '../../sim-server/public/observatory/reefLight.mjs';
import { SEED_RADIUS } from '../../sim-server/public/observatory/seedTravel.mjs';
import { wrap, wrapDelta } from '../../sim-server/public/full-sim/js/engine/topology.mjs';

// Partial final bins for all three indexes.
const W = 253, H = 193, dt = 1 / 60;
const config = { WORLD_WIDTH: W, WORLD_HEIGHT: H, EVOLUTION_RULES: 86, IS_WORLD_WRAPPING: true };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
const rock = (x, y, radius = 10, fixed = true) =>
  ({ id: 1, x, y, radius, mass: 7, fixed, vx: 0, vy: 0, grips: 0 });
function fixture(snapshot, softBodyPopulation = [], particles = []) {
  return createReefs({ state: { softBodyPopulation, particles }, config, snapshot });
}
function mesh(cells, links = []) {
  const massPoints = cells.map(([x, y, radius = 1]) =>
    ({ pos: { x, y }, prevPos: { x, y }, mass: 1, radius }));
  return { massPoints, springs: links.map(([a, b]) => ({ p1: massPoints[a], p2: massPoints[b] })) };
}

test('founders can place rocks on both joins but cannot overlap tissue or another rock across them', () => {
  const draws = [0, 0.001, 0.3, 0.003, 0.003, 0, 0.995, 0.995, 0.5, 0.5];
  let seed = 7319;
  const rng = () => draws.shift() ?? ((seed = Math.imul(seed, 16807) >>> 0) / 2 ** 32);
  const state = { softBodyPopulation: [mesh([[-0.1, H * 0.3]])], particles: [] };
  const { rocks } = createReefs({ state, config, rng });
  close(rocks[0].x, W * 0.003);
  close(rocks[0].y, H * 0.003);
  close(rocks[1].x, W / 2);
  assert.equal(rocks.length, 10);
  for (const r of rocks) for (const q of rocks)
    if (r.id !== q.id) assert.ok(Math.hypot(wrapDelta(r.x - q.x, W), wrapDelta(r.y - q.y, H)) >= r.radius + q.radius);
});

test('rock queries see local images at corners and in the remote part of the contact mask', () => {
  const r = rock(3, H - 2);
  const reefs = fixture([r]);
  for (const [x, y] of [[3, H - 2], [3, -2], [W + 3, -2], [W + 3, H - 2], [3 - W, H * 2 - 2]]) {
    const visible = reefs.visible(x - 1, y - 1, x + 1, y + 1);
    assert.equal(visible.length, 1);
    assert.deepEqual([visible[0].x, visible[0].y, visible[0].id], [x, y, 1]);
  }
  assert.equal(reefs.visible(W - 2, 0, W - 1, 1).length, 1);
  assert.equal(reefs.visible(0, 0, W, H).length, 1);
  assert.equal(reefs.visible(80, 80, 180, 140).length, 0);
  assert.equal(reefs.rocks[0], r);
});

test('a drifting rock crosses a corner with a short incoming sweep and no fictitious mid-world impact', () => {
  const r = rock(W - 1, H - 1, 10, false);
  r.vx = r.vy = 120;
  const far = { x: W / 2, y: H / 2, kind: 'pollen', vx: 0, vy: 0 };
  const reefs = fixture([r]);
  reefs.step(dt, [far]);
  const travel = 120 * Math.exp(-1.8 * dt) * dt;
  close(r.x, travel - 1);
  close(r.y, travel - 1);
  close(r.prevX, -1);
  close(r.prevY, -1);
  const image = reefs.visible(W - 2, H - 2, W + 2, H + 2)[0];
  close(image.prevX, W - 1);
  close(image.prevY, H - 1);
  assert.deepEqual([far.x, far.y, far.vx, far.vy], [W / 2, H / 2, 0, 0]);
});

test('seam collision of two floating rocks resolves once and updates both real rocks', () => {
  const a = rock(2, 34, 6, false), b = rock(W - 8, 34, 6, false);
  b.id = 2;
  a.vx = -30;
  b.vx = 30;
  fixture([a, b]).step(dt);
  close(a.x, 3);
  close(b.x, W - 9);
  close(a.vx, 0.16 * 30 * Math.exp(-1.8 * dt));
  close(b.vx, -a.vx);
});

test('a grabber on the opposite side exchanges momentum and follows its rock across the join', () => {
  const r = rock(3, 44, 8, false);
  const body = mesh([[W - 5, 44]]);
  const p = body.massPoints[0];
  p.canBeGrabber = p.isGrabbing = true;
  p.prevPos.x -= 3;
  const reefs = fixture([r], [body]);
  reefs.step(dt);
  close(p.pos.x, W - 6);
  close(r.vx, (3 / dt) / 8);
  close((p.pos.x - p.prevPos.x) / dt, r.vx);
  assert.equal(r.grips, 1);
  r.vx = -240;
  reefs.step(dt);
  assert.ok(r.x > W - 2 && r.x < W);
  close(p.pos.x, r.x - 9);
  assert.equal(r.grips, 1);
  assert.equal(body.reefGrips, 1);
  assert.equal(p.reefContact.id, 1);
});

test('the carrier leg leaves its response local, the moving-rock leg recanonicalizes before regional tracking', () => {
  for (const [kind, radius] of [['pollen', 0.8], ['seed', SEED_RADIUS]]) {
    const m = { kind, x: W + 20, y: 24, vx: 12, vy: 0 };
    fixture([rock(12, 24, 5)]).deflect(m, W - 8, 24);
    close(m.x, W + 7 - radius);
    close(m.vx, -12 * 0.12);
    const r = rock(W - 13, 24, 10, false);
    r.vx = 210;
    const n = { kind, x: W - 0.5, y: 24, vx: 0, vy: 0, landed: kind === 'seed' };
    const touches = [];
    fixture([r]).step(dt, [n], { trackMote: p => touches.push(p.x) });
    close(n.x, r.x + 10 + radius - W);
    assert.deepEqual(touches, [n.x]);
    if (n.landed) assert.equal(n.vx, 0);
    else assert.ok(n.vx > 0);
  }
});

test('food receives a real sweep across a join and is returned to canonical storage', () => {
  const p = { pos: { x: 8, y: 80 }, vel: { x: 12, y: 0 }, radius: 1, life: 5 };
  fixture([rock(3, 80, 6)], [], [p]).step(dt);
  close(p.pos.x, W - 4);
  close(p.vel.x, -0.12 * 12);
  close(p.pos.y, 80);
});

test('a passive turn carries the actual opposite-side neighbor and a retained grip cannot cross it', () => {
  for (const grip of [false, true]) {
    const dx = grip ? 0 : W - 126, dy = grip ? -90 : 0;
    const a = mesh([[111 + dx, 100 + dy, 2], [125 + dx, 90 + dy, 1.1875 - 0.32],
      [130 + dx, 114 + dy], [132 + dx, 122 + dy]], [[0, 1], [0, 2], [2, 3]]);
    const b = mesh(grip ? [[121, H - 1.1875], [129, H - 1.1875]] : [[0.1875, 86], [0.1875, 94]], [[0, 1]]);
    const reefs = fixture([rock(100 + dx, 100 + dy)], [a, b]);
    const p = a.massPoints[0];
    p.prevPos.x += 2;
    if (grip) {
      p.canBeGrabber = p.isGrabbing = true;
      p.reefContact = { id: 1, gripped: true, nx: Math.cos(0.17), ny: -Math.sin(0.17) };
      a.reefGrips = 1;
    }
    reefs.recordPair(a, b);
    reefs.step(dt);
    if (grip) {
      assert.ok(p.reefContact.gripped);
      close(p.reefContact.ny, 0);
    } else {
      assert.ok(b.massPoints[0].pos.x > 0.1875);
      for (const q of b.massPoints) {
        close(q.pos.x, a.massPoints[1].pos.x + 0.32 - W);
        close(q.prevPos.x, q.pos.x);
      }
    }
  }
});

test('corner shadows follow a moving rock across both seams and agree with every displayed texel', () => {
  const r = rock(W - 2, H - 4, 14), n = 96;
  const field = createReefLight([r], W, H, true);
  const incident = new Float32Array(n * n).fill(1);
  const image = new Uint8Array(4 * n * n);
  const scaleX = W / n, scaleY = H / n;
  const ref = createReefLight([rock(100, 100, 14)], W, H);
  for (const delta of [0, 15, -28]) {
    r.x = wrap(W - 2 + delta, W);
    r.y = wrap(H - 4 + delta, H);
    field.rebuild();
    for (let x = -16; x <= 32; x++) for (let y = -16; y <= 32; y++)
      close(field.transmission(r.x + x - W, r.y + y + H), ref.transmission(100 + x, 100 + y));
    image.fill(255);
    field.shadeTexture(image, incident, 100, { size: n, scaleX, scaleY });
    for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
      const t = field.transmission((col + 0.5) * scaleX, (row + 0.5) * scaleY);
      assert.equal(image[4 * (row * n + col)], Math.trunc(255 * t));
    }
  }
});
