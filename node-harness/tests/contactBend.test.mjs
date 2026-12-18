import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { considerBend, releaseBend } from '../../sim-server/public/full-sim/js/engine/contactBend.mjs';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { crossed } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';

// Seed 1321, rules 72, 8×, tick 1932. Recorded original and integrated
// positions, radii, Verlet displacements, masses and joint materials.
// Each bend stores the two spoke indices around its pivot, rest cosine,
// rest sine and stiffness, in the same orientation as applyBends.
const shapes = JSON.parse(readFileSync(new URL('./fixtures/fork-contact.json', import.meta.url)));
function energy(body) {
  return body.bends.map(({ a, c, b, cos, sin, k }) => {
    const x = a.pos.x - c.pos.x,
      y = a.pos.y - c.pos.y,
      u = b.pos.x - c.pos.x,
      v = b.pos.y - c.pos.y;
    return (
      k * (1 - ((x * u + y * v) * cos + (x * v - y * u) * sin) / Math.sqrt((x * x + y * y) * (u * u + v * v)))
    );
  });
}
const span = (p, q) => Math.hypot(q.pos.x - p.pos.x, q.pos.y - p.pos.y);
function solve(rules, seed = 0, setup) {
  const grid = { points: [], starts: [] },
    boxes = [];
  const bodies = shapes.toReversed().map(({ id, cells, struts, bends }) => {
    grid.starts.push(grid.points.length);
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    const massPoints = cells.map(([x0, y0, x, y, radius, u, v, mass], originalIndex) => {
      const pointRef = {
        x0,
        y0,
        pos: { x, y },
        prevPos: { x: x - u, y: y - v },
        radius,
        mass,
        invMass: 1 / mass,
      };
      grid.points.push({ originalIndex, x0, y0, pointRef });
      left = Math.min(left, x0 - radius, x - radius);
      right = Math.max(right, x0 + radius, x + radius);
      top = Math.min(top, y0 - radius, y - radius);
      bottom = Math.max(bottom, y0 + radius, y + radius);
      return pointRef;
    });
    boxes.push(left, right, top, bottom);
    const springs = struts.map(([i, j]) => ({
      p1: massPoints[i],
      p2: massPoints[j],
      length: span(massPoints[i], massPoints[j]),
    }));
    if (seed)
      for (let i = springs.length - 1; i > 0; --i) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = Math.floor((seed / 2 ** 32) * (i + 1));
        [springs[i], springs[j]] = [springs[j], springs[i]];
      }
    return {
      id,
      massPoints,
      springs,
      bends: bends.map(([a, c, b, cos, sin, k]) => ({
        a: massPoints[a],
        c: massPoints[c],
        b: massPoints[b],
        cos,
        sin,
        k,
      })),
    };
  });
  setup?.(bodies[1], bodies[0]);
  grid.starts.push(grid.points.length);
  const center = () =>
    bodies
      .flatMap((b) => b.massPoints)
      .reduce(([x, y], p) => [x + p.mass * p.pos.x, y + p.mass * p.pos.y], [0, 0]);
  const before = center(),
    prior = bodies.flatMap(energy);
  const pass = new CollisionPass();
  pass.begin(bodies, grid);
  pass.boxes.set(boxes);
  pass.finish(bodies, { EVOLUTION_RULES: rules, WORLD_WIDTH: 4800, WORLD_HEIGHT: 3520, GRID_CELL_SIZE: 24 });
  const after = center();
  assert.equal(pass.hits, 10);
  assert.ok(Math.hypot(after[0] - before[0], after[1] - before[1]) < 1e-9);
  for (const b of bodies) for (const s of b.springs) assert.ok(Math.abs(span(s.p1, s.p2) - s.length) < 1e-9);
  let crossings = 0,
    depth = 0;
  for (const { p1: a, p2: b } of bodies[0].springs)
    for (const { p1: c, p2: d } of bodies[1].springs)
      if (crossed(a.pos.x, a.pos.y, b.pos.x, b.pos.y, c.pos.x, c.pos.y, d.pos.x, d.pos.y)) crossings++;
  for (const a of bodies[0].massPoints)
    for (const b of bodies[1].massPoints) depth = Math.max(depth, 1 - span(a, b) / (a.radius + b.radius));
  const now = bodies.flatMap(energy);
  now.forEach((e, i) => assert.ok(e <= prior[i] + 1e-8));
  return { crossings, depth, bodies, released: prior.reduce((d, e, i) => d + e - now[i], 0) };
}

// A moving cell and a linearly moving strut become collinear at a
// quadratic root. Passing beyond either tip is allowed.
function passesThrough(p, a, b) {
  const x = b.x0 - a.x0,
    y = b.y0 - a.y0,
    u = p.x0 - a.x0,
    v = p.y0 - a.y0;
  const dx = b.pos.x - a.pos.x - x,
    dy = b.pos.y - a.pos.y - y;
  const du = p.pos.x - a.pos.x - u,
    dv = p.pos.y - a.pos.y - v;
  const A = dx * dv - dy * du,
    B = dx * v - dy * u + x * dv - y * du,
    C = x * v - y * u;
  const D = B * B - 4 * A * C;
  if (D < 0) return false;
  const roots = A === 0 ? [-C / B] : [(-B + Math.sqrt(D)) / (2 * A), (-B - Math.sqrt(D)) / (2 * A)];
  return roots.some((t) => {
    if (!(t > 0 && t < 1)) return false;
    const ex = x + t * dx,
      ey = y + t * dy,
      d = ex * (u + t * du) + ey * (v + t * dv);
    return d > 0 && d < ex * ex + ey * ey;
  });
}

test('clearing one arm keeps the opposite arm clear without a second impulse', () => {
  for (let seed = 0; seed <= 64; ++seed) {
    const old = solve(73, seed),
      trial = solve(74, seed);
    if (!seed) {
      assert.equal(old.crossings, 3);
      assert.ok(Math.abs(old.released) < 1e-8);
      assert.ok(trial.released > 10);
    }
    assert.equal(trial.crossings, 0);
    assert.ok(trial.depth <= old.depth);
    for (const i of [0, 1])
      for (const [k, p] of trial.bodies[i].massPoints.entries()) {
        const prev = old.bodies[i].massPoints[k];
        assert.equal(p.impactLoad, prev.impactLoad);
        assert.ok(Math.abs(p.pos.x - p.prevPos.x - (prev.pos.x - prev.prevPos.x)) < 1e-9);
        assert.ok(Math.abs(p.pos.y - p.prevPos.y - (prev.pos.y - prev.prevPos.y)) < 1e-9);
        for (const { p1, p2 } of trial.bodies[1 - i].springs) assert.ok(!passesThrough(p, p1, p2));
      }
  }
});

test('bending a loaded arm requires free bodies and cannot wind up a relaxed joint', () => {
  for (const setup of [
    (_, neighbor) => {
      neighbor.massPoints[2].reefContact = { gripped: false };
    },
    (body) => {
      body.massPoints[0].reefContact = { gripped: true };
    },
    (body) => {
      for (const j of body.bends) {
        const u = j.a.pos.x - j.c.pos.x,
          v = j.a.pos.y - j.c.pos.y;
        const x = j.b.pos.x - j.c.pos.x,
          y = j.b.pos.y - j.c.pos.y;
        const size = Math.hypot(u, v) * Math.hypot(x, y);
        j.cos = (u * x + v * y) / size;
        j.sin = (u * y - v * x) / size;
      }
    },
  ]) {
    const old = solve(73, 0, setup),
      newer = solve(74, 0, setup);
    assert.deepEqual(newer.bodies, old.bodies);
  }
});

// Use an asymmetric branch so its finite turn has a nonzero second-order
// contribution about the body's center. An infinitesimal fit is insufficient.
test('a branch under pressure changes shape without translating or spinning the entire body', () => {
  const point = (x, y, mass = 1) => ({
    pos: { x, y },
    prevPos: { x: x - 0.25, y: y + 0.125 },
    mass,
    radius: 1,
  });
  const pts = [point(7, 9), point(8, 16), point(11, 14), point(16, 14), point(19, 16, 2)];
  const body = {
    massPoints: pts,
    springs: [
      [0, 2],
      [1, 2],
      [2, 3],
      [3, 4],
    ].map(([i, j]) => ({ p1: pts[i], p2: pts[j] })),
  };
  const before = pts.map((p) => ({ ...p.pos })),
    cx = pts.reduce((z, p) => z + p.mass * p.pos.x, 0) / 6,
    cy = pts.reduce((z, p) => z + p.mass * p.pos.y, 0) / 6;
  const ii = 1 / pts.reduce((z, p) => z + p.mass * ((p.pos.x - cx) ** 2 + (p.pos.y - cy) ** 2), 0);
  const host = { body, cx, cy, im: 1 / 6, ii, x: 0, y: 0, angle: 0, bestGap: 1 };
  const nx = -2 / Math.sqrt(13),
    ny = 3 / Math.sqrt(13),
    t = 0.6;
  const x = 16 + 3 * t,
    y = 14 + 2 * t;
  const arm = (x - cx) * ny - (y - cy) * nx;
  const p = point(x + 0.2 * nx, y + 0.2 * ny);
  considerBend({
    p,
    q: pts[3],
    r: pts[4],
    nx,
    ny,
    t,
    reach: 1.32,
    a: { b: { body: { massPoints: [p] } }, mobility: 1 },
    b: { b: host, arm, mobility: host.im + arm * arm * ii },
  });
  assert.equal(host.bend.branch.length, 2);
  releaseBend(host, { WORLD_WIDTH: 80, WORLD_HEIGHT: 80 });
  assert.ok(host.bent);
  let sx = 0,
    sy = 0,
    spin = 0,
    largest = 0;
  for (const [i, p] of pts.entries()) {
    const { x, y } = before[i],
      dx = p.pos.x - x,
      dy = p.pos.y - y;
    sx += dx * p.mass;
    sy += dy * p.mass;
    spin += p.mass * ((x - cx) * dy - (y - cy) * dx);
    largest = Math.max(largest, Math.hypot(dx, dy));
    assert.ok(Math.abs(p.pos.x - p.prevPos.x - 0.25) < 1e-12);
    assert.ok(Math.abs(p.pos.y - p.prevPos.y + 0.125) < 1e-12);
  }
  assert.ok(largest > 0.01);
  assert.ok(Math.hypot(sx, sy) < 1e-11);
  assert.ok(Math.abs(spin) < 1e-11);
});
