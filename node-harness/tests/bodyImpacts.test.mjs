import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { visitSweeps } from '../../sim-server/public/full-sim/js/engine/bodyPairs.mjs';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const settings = { GRID_CELL_SIZE: 24, WORLD_WIDTH: 256, WORLD_HEIGHT: 256 };
const vx = (p) => p.pos.x - p.prevPos.x;
const vy = (p) => p.pos.y - p.prevPos.y;
const distance = (p, q) => Math.hypot(p.pos.x - q.pos.x, p.pos.y - q.pos.y);
function close(a, b, tolerance = 1e-10) {
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b);
}
function body(id, cells, edges = []) {
  const massPoints = cells.map(([x, y, dx, dy, mass = 1, radius = 1, isFixed = false]) => ({
    mass,
    invMass: isFixed ? 0 : 1 / mass,
    radius,
    isFixed,
    pos: { x: 120 + x + dx, y: 120 + y + dy },
    prevPos: { x: 120 + x, y: 120 + y },
  }));
  return { id, massPoints, springs: edges.map(([i, j]) => ({ p1: massPoints[i], p2: massPoints[j] })) };
}
function totals(population) {
  let x = 0,
    y = 0,
    energy = 0;
  for (const b of population)
    for (const p of b.massPoints) {
      x += p.mass * vx(p);
      y += p.mass * vy(p);
      energy += 0.5 * p.mass * (vx(p) ** 2 + vy(p) ** 2);
    }
  return { x, y, energy };
}
function collide(population, pass = new CollisionPass(), rules = 69) {
  const grid = { points: [], starts: [] };
  pass.begin(population, grid);
  for (const [i, b] of population.entries()) {
    grid.starts.push(grid.points.length);
    const bounds = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of b.massPoints) {
      grid.points.push({
        pointRef: p,
        x0: p.prevPos.x,
        y0: p.prevPos.y,
        originalIndex: grid.points.length - grid.starts[i],
      });
      for (const pos of [p.prevPos, p.pos]) {
        bounds[0] = Math.min(bounds[0], pos.x - p.radius);
        bounds[1] = Math.max(bounds[1], pos.x + p.radius);
        bounds[2] = Math.min(bounds[2], pos.y - p.radius);
        bounds[3] = Math.max(bounds[3], pos.y + p.radius);
      }
    }
    pass.boxes.set(bounds, 4 * i);
  }
  grid.starts.push(grid.points.length);
  pass.finish(population, { ...settings, EVOLUTION_RULES: rules });
  return pass.hits;
}

test('normal impact transfers momentum by mass, even when both disks cross completely in a tick', () => {
  for (const reverse of [true, false]) {
    const a = body(2, [[-5, 0, 12, 0]]),
      b = body(3, [[1, 0, 0, 0, 3]]);
    const [p] = a.massPoints,
      [q] = b.massPoints;
    assert.equal(collide(reverse ? [b, a] : [a, b]), 1);
    close(vx(q) - vx(p), 0.43 * 12);
    close(vx(p) + 3 * vx(q), 12);
    assert.ok(p.pos.x + 2 < q.pos.x);
    assert.ok(vx(p) < 0);
  }
});

test('a swept hit on the middle of a long strut turns the whole body and preserves spring length', () => {
  const a = body(2, [[-3, 2, 6, 0]]),
    b = body(
      3,
      [
        [0, -6, 0, 0],
        [0, 6, 0, 0],
      ],
      [[0, 1]],
    );
  const [p] = a.massPoints,
    [q, r] = b.massPoints;
  assert.equal(collide([a, b]), 1);
  assert.ok(vx(r) > vx(q) && vx(q) > 0);
  assert.ok(p.pos.x < q.pos.x + ((r.pos.x - q.pos.x) * 2) / 3);
  close(distance(q, r), 12);
  close(vx(p) + vx(q) + vx(r), 6);
  close(vy(p) + vy(q) + vy(r), 0);
  const miss = body(4, [[-4, 9, 9, 0]]);
  const bare = body(
    3,
    [
      [0, -6, 0, 0],
      [0, 6, 0, 0],
    ],
    [[0, 1]],
  );
  assert.equal(collide([miss, bare]), 0, 'a finite segment has no invisible extension');
});

test('opposing disk and strut corrections keep a trapped cell on its original side', () => {
  for (const rules of [68, 69]) {
    // A reduced, stationary version of a seven-contact jam observed in Cove.
    const fork = body(
      1,
      [
        [0, 3.3, 0, 0, 1, 1.5],
        [4.7, 3.6, 0, 0, 1, 1.4],
        [4, -0.9, 0, 0, 1, 1.5],
        [-0.7, 0.6, 0, 0, 1, 1.1],
        [-3.3, -2.9, 0, 0, 1, 1.1],
      ],
      [
        [1, 0],
        [2, 1],
        [2, 3],
        [3, 4],
      ],
    );
    const brace = body(
      2,
      [
        [-3.5, 3.9, 0, 0, 1, 1.1],
        [-3.5, -0.2, 0, 0, 1, 1.5],
        [1.8, 1.5, 0, 0, 1, 1.6],
      ],
      [
        [0, 1],
        [0, 2],
        [2, 1],
      ],
    );
    const p = fork.massPoints[3].pos,
      a = brace.massPoints[2].pos,
      b = brace.massPoints[1].pos;
    const side = () => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    assert.ok(side() > 0);
    const pop = [fork, brace];
    const lengths = pop.flatMap((b) => b.springs.map((s) => distance(s.p1, s.p2)));
    assert.equal(collide(pop, undefined, rules), 7);
    assert.equal(side() > 0, rules === 69);
    pop.flatMap((b) => b.springs.map((s) => distance(s.p1, s.p2))).forEach((v, i) => close(v, lengths[i]));
    close(totals(pop).energy, 0);
  }
});

test('separating, coincident, sliding and anchored contacts do not gain normal speed', () => {
  const a = body(2, [[-0.6, 0, -0.1, 0]]),
    b = body(3, [[0.6, 0, 0.1, 0]]);
  collide([a, b]);
  close(vx(a.massPoints[0]), -0.1);
  close(vx(b.massPoints[0]), 0.1);
  const same = [body(1, [[0, 0, 0, 0]]), body(2, [[0, 0, 0, 0]])];
  collide(same);
  close(totals(same).energy, 0);
  assert.ok(distance(same[0].massPoints[0], same[1].massPoints[0]) > 1.99);
  const sliding = body(3, [[-0.6, 0, 0, 0.4]]),
    neighbor = body(4, [[0.6, 0, 0, 0.4]]);
  collide([sliding, neighbor]);
  close(vy(sliding.massPoints[0]), 0.4);
  close(vx(neighbor.massPoints[0]), 0);
  const post = body(5, [[0, 0, 0, 0, 1, 1, true]]),
    hit = body(6, [[-3, 0, 2, 0]]);
  const before = structuredClone(post);
  collide([post, hit]);
  assert.deepEqual(post, before);
  assert.ok(vx(hit.massPoints[0]) < 0);
});

test('reused contact memory keeps free motion passive across unequal, rotating, multi-contact shapes', () => {
  let seed = 57,
    hits = 0;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pass = new CollisionPass();
  for (let n = 0; n < 450; n++) {
    const pop = [-1, 1].map((sign, i) =>
      body(
        i,
        Array.from({ length: 3 }, (_, j) => [
          sign * (1 + rand() * 2),
          j * 4 + rand() * 2,
          -sign * rand() * 4,
          rand() - 0.5,
          0.1 + rand(),
          0.7 + rand(),
        ]),
        [
          [0, 1],
          [1, 2],
        ],
      ),
    );
    const before = totals(pop),
      lengths = pop.flatMap((b) => b.springs.map((e) => distance(e.p1, e.p2)));
    hits += collide(pop, pass);
    const after = totals(pop);
    close(before.x, after.x);
    close(before.y, after.y);
    assert.ok(after.energy <= before.energy + 1e-10);
    pop.flatMap((b) => b.springs.map((e) => distance(e.p1, e.p2))).forEach((v, i) => close(v, lengths[i]));
  }
  assert.ok(hits > 800);
  assert.equal(pass.used.length, 0);
  assert.ok(pass.items.every((b) => !b.body && !b.grid));
  assert.ok(pass.contacts.every((c) => !c.p && !c.q && !c.r && !c.a.p && !c.a.q && !c.b.p && !c.b.q));
});

test('full step remembers real pre-integration coordinates across edits to prevPos and a shed cell', async () => {
  for (const bounded of [true, false])
    for (const rules of [67, 68]) {
      const w = await createBasin({ rules, seed: 4, gpu: false, scale: 1 });
      try {
        const [a, b] = w.population;
        w.population.length = 2;
        w.state.particles.length = 0;
        const old = body(3, [[200, 0, 0, 0]]).massPoints[0];
        const [p, q] = body(1, [
          [-5, 0, 0, 0],
          [0, 0, 0, 0],
        ]).massPoints;
        a.massPoints = [old, p];
        b.massPoints = [q];
        for (const o of [a, b]) {
          o.springs = [];
          o.__newbornStabilityApplied = true;
        }
        a.updateSelf = () => {
          old.detached = true;
          a.massPoints.shift();
          p.pos.x = 125;
          p.prevPos.x = 124;
        };
        b.updateSelf = () => {};
        stepWorld(w.state, DT, {
          config,
          useContactBounds: bounded,
          rng: w.checkpoint.rng,
          allowReproduction: false,
          maintainCreatureFloor: false,
          maintainParticleFloor: false,
          applyEmitters: false,
          applySelectedPointPush: false,
        });
        if (rules === 68) {
          assert.ok(p.pos.x < q.pos.x);
          assert.ok(vx(q) > 0);
          close(vx(p) + vx(q), 1);
        } else {
          close(p.pos.x, 125);
          close(q.pos.x, 120);
        }
      } finally {
        w.dispose();
      }
    }
});

test('swept tiles emit every overlapping pair once, including huge envelopes and exact ties', () => {
  const work = {};
  let seed = 1827869;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function trial(rows, w, h, pitch) {
    const n = rows.length,
      expected = new Set(),
      observed = new Set(),
      flat = Float64Array.from(rows.flat());
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i; j++) {
        const [a, b, c, d] = rows[i],
          [e, f, g, h] = rows[j];

        if (a <= b && c <= d && e <= f && g <= h && a <= f && e <= b && c <= h && g <= d)
          expected.add(i * n + j);
      }
    visitSweeps(
      flat,
      n,
      w,
      h,
      work,
      (i, j) => {
        assert(i > j && !observed.has(i * n + j));
        observed.add(i * n + j);
      },
      pitch,
    );
    assert.deepEqual(observed, expected);
  }
  for (let rep = 0; rep < 18; rep++) {
    const w = 100 + Math.floor(random() * 2400),
      h = 100 + Math.floor(random() * 1800);
    const rows = Array.from({ length: Math.floor(random() * 220) }, () => {
      const x = (random() * 1.3 - 0.15) * w,
        y = (random() * 1.3 - 0.15) * h;
      const s = random() < 0.05 ? 1000 : 60;
      return [x, x + random() * s, y, y + random() * s];
    });
    rows.push(
      [0, 24, 0, 24],
      [24, 48, 24, 48],
      [-10, 0, -10, 0],
      [1, -1, 1, -1],
      [0, Infinity, -10000, Infinity],
      [2, 1, 0, 50],
    );
    trial(rows, w, h, [6, 8, 16, 24, 32, 97][rep % 6]);
  }
});

test('a disk pushed clear of the tip does not collide with an extended support line', () => {
  const rod = body(
    1,
    [
      [-8, 0, 0, 0, 1, 1.6],
      [0, 0, 0, 0, 1, 1.6],
    ],
    [[0, 1]],
  );
  const disk = body(2, [[0.5, -5, -0.51, 5.35, 1, 1.5]]);
  assert.equal(collide([rod, disk]), 2);
  const [a, b] = rod.massPoints,
    [p] = disk.massPoints;
  const ex = b.pos.x - a.pos.x,
    ey = b.pos.y - a.pos.y;
  assert.ok((p.pos.x - b.pos.x) * ex + (p.pos.y - b.pos.y) * ey > 0);
  assert.ok(distance(p, b) > p.radius + b.radius);
});

test('contact scratch follows living endpoints after reordering, growth and a change of strut', () => {
  const pass = new CollisionPass();
  const support = body(1, []);
  const moving = body(2, []);
  for (let step = 0; step < 8; step++) {
    const far = [55, -48, 0, 0];
    const cells = [
      [0, -6, 0.3, 0],
      [0, 6, -0.2, 0],
    ];
    const shift = step % 3;
    for (let j = 0; j < shift; j++) cells.unshift(far);
    const order = step % 2 ? [shift + 1, shift] : [shift, shift + 1];
    Object.assign(support, body(1, cells, [order]));
    Object.assign(moving, body(2, [[-3, 2, 6, 0]]));
    const population = step % 2 ? [support, moving] : [moving, support];
    const expected = structuredClone(population);
    assert.equal(collide(expected), 1);
    assert.equal(collide(population, pass), 1);
    assert.deepEqual(population, expected);
  }
});

test('a pair that began threaded can leave the strut without a second correction pulling it back in', () => {
  // Stationary, rounded reduction of Cove #3445 and #4813 at t3000.
  const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  for (const rules of [68, 69]) {
    const a = body(
      1,
      [
        [6.6, -2.9, 0, 0, 1, 2.4],
        [6.9, -11.3, 0, 0, 1, 2.1],
      ],
      [[0, 1]],
    );
    const b = body(
      2,
      [
        [8.3, -11.2, 0, 0, 1, 1.1],
        [3.7, -11.9, 0, 0, 1, 1],
        [7, -7.7, 0, 0, 1, 1.1],
      ],
      [
        [0, 1],
        [1, 2],
      ],
    );
    const [p, q] = a.massPoints.map((cell) => cell.pos);
    const crossed = () =>
      b.springs.some((s) => {
        const x = s.p1.pos,
          y = s.p2.pos;
        return side(p, q, x) * side(p, q, y) < 0 && side(x, y, p) * side(x, y, q) < 0;
      });
    assert.equal(crossed(), true);
    assert.equal(collide([a, b], undefined, rules), 5);
    assert.equal(crossed(), false);
    close(totals([a, b]).energy, 0);
  }
});

test('a cell moving beyond a tip cannot leave its own strut threaded through the tip', () => {
  const a = body(
    1,
    [
      [-1.5, -2, 0.25, 3.25],
      [-5, -5, 0.25, 3.25],
    ],
    [[0, 1]],
  );
  const b = body(
    2,
    [
      [-7, 0, -0.25, -3.25],
      [0, 0, -0.25, -3.25],
    ],
    [[0, 1]],
  );
  const [p, q] = a.massPoints,
    [s, t] = b.massPoints;
  const span = distance(p, q),
    pop = [a, b];
  const before = totals(pop);
  assert.equal(collide(pop), 3);
  const side = ({ pos }) => (q.pos.x - p.pos.x) * (pos.y - p.pos.y) - (q.pos.y - p.pos.y) * (pos.x - p.pos.x);
  assert.ok(side(s) * side(t) > 0);
  close(distance(p, q), span);
  close(distance(s, t), 7);
  const after = totals(pop);
  close(after.x, before.x);
  close(after.y, before.y);
  assert.ok(after.energy < before.energy);
});

test('contact load follows each side’s change of speed without changing the collision', () => {
  const pair = () => [body(2, [[-2.1, 0, 0.3, 0]]), body(3, [[0, 0, 0, 0, 3]])];
  const before = pair(),
    after = pair();
  assert.equal(collide(before), 1);
  assert.equal(collide(after, undefined, 70), 1);
  const [p, q] = after.map((b) => b.massPoints[0]);
  close(p.impactLoad, 0.3 - vx(p));
  close(q.impactLoad, vx(q));
  close(p.impactLoad, 3 * q.impactLoad);
  for (const b of after) delete b.massPoints[0].impactLoad;
  assert.deepEqual(after, before);
});

test('directional pressure points toward the other tissue and leaves the physical response unchanged', () => {
  for (const order of [false,true]) {
    const strike = rules => {
      const a=body(1,[[-1.4,3,.25,0]]), b=body(2,[[0,-6,0,0],[0,6,0,0]],[[0,1]]);
      assert.equal(collide(order ? [b,a] : [a,b],undefined,rules),1);
      return [a.massPoints[0], ...b.massPoints];
    };
    const actual=strike(126), prior=strike(125);
    for (let i=0; i<actual.length; i++) {
      const {pressureX,pressureY,...cell}=actual[i];
      assert.deepEqual(cell,prior[i]);
      close(pressureX,(i===0?1:-1)*cell.impactLoad);
      close(pressureY,0);
    }
    close(actual[2].pressureX,3*actual[1].pressureX);
    const a=body(1,[[-2.1,0,.3,0]]), b=body(2,[[0,0,0,0,3]]);
    assert.equal(collide(order ? [a,b] : [b,a],undefined,126),1);
    const [p,q]=[a.massPoints[0],b.massPoints[0]];
    close(p.pressureX,p.impactLoad);
    close(q.pressureX,-q.impactLoad);
  }
});

test('a hit on a strut supplies graded touch at both ends, and resting contact reads zero', () => {
  const a = body(1, [[-1.4, 3, 0.25, 0]]);
  const b = body(
    2,
    [
      [0, -6, 0, 0],
      [0, 6, 0, 0],
    ],
    [[0, 1]],
  );
  assert.equal(collide([a, b], undefined, 70), 1);
  const [q, r] = b.massPoints;
  assert.ok(q.impactLoad > 0);
  close(r.impactLoad, 3 * q.impactLoad);
  const wall = body(4, [[0, 0, 0, 0]]),
    resting = body(5, [[1.99, 0, 0, 0]]);
  assert.equal(collide([wall, resting], undefined, 70), 1);
  for (const b of [wall, resting]) assert.equal(b.massPoints[0].impactLoad, 0);
});

test('a corner impact has one impulse with the same momentum and turn as an interior hit', () => {
  const scene = (link, reverse, shift) => {
    const a = body(2, [[-3, 0.5, 6, 0]]);
    const b = link ? body(3, [[0,-4,0,0],[0,4,0,0]], [[0,1]]) : body(3, [[0,1,0,0,3]]);
    if (shift) {
      for (const cell of a.massPoints) for (const p of [cell.pos, cell.prevPos]) {p.x+=136; p.y+=136;}
      for (const cell of b.massPoints) for (const p of [cell.pos, cell.prevPos]) {p.x-=120; p.y-=120;}
    }
    const grid = new CollisionPass();
    const saved = settings.IS_WORLD_WRAPPING;
    settings.IS_WORLD_WRAPPING = true;
    try {
      assert.equal(collide(reverse ? [b,a] : [a,b], grid, 86), 1);
    } finally {
      if (saved === undefined) delete settings.IS_WORLD_WRAPPING;
      else settings.IS_WORLD_WRAPPING = saved;
    }
    return [...a.massPoints,...b.massPoints].flatMap((p,i) => {
      const offset = shift ? (i===0 ? 136 : -120) : 0;
      return [p.pos.x-offset,p.pos.y-offset,vx(p),vy(p),p.impactLoad];
    });
  };
  for (const link of [true,false]) for (const reverse of [true,false]) {
    const plain=scene(link, reverse, false);
    const corner=scene(link, reverse, true);
    corner.forEach((v,i)=>close(v,plain[i]));
  }
});
