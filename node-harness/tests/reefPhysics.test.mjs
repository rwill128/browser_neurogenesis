import test from 'node:test';
import assert from 'node:assert/strict';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { mulberry32 } from '../../js/engine/random.mjs';

const dt = 1 / 60;
function fixture(scale = 1, rules) {
  const config = { WORLD_WIDTH: 600 * scale, WORLD_HEIGHT: 440 * scale, EVOLUTION_RULES: rules };
  const impulses = [];
  const flow = {
    IX: () => 0, scaleX: 5, scaleY: 5, Vx: [0], Vy: [0],
    addVelocity(x, y, vx, vy) { impulses.push({ x, y, vx, vy }); },
  };
  const state = { fluidField: flow, softBodyPopulation: [], particles: [] };
  const reefs = createReefs({ state, config, rng: mulberry32(92) });
  function oneRock(fixed) {
    reefs.rocks.length = 1;
    return Object.assign(reefs.rocks[0], { x: 100, y: 100, radius: 10, fixed, mass: 4 });
  }
  return { ...reefs, state, flow, impulses, oneRock };
}

test('area scales rock count, with consistent seeded placement and an exact viewport query', () => {
  const small = fixture(), big = fixture(12);
  assert.equal(small.rocks.length, 10);
  assert.deepEqual(small.rocks, fixture().rocks);
  assert.equal(big.rocks.length, 1440);
  assert.ok(big.rocks.every(r => r.radius >= 6 && r.radius <= 22));
  const visible = big.visible(500, 200, 1350, 710);
  const expected = big.rocks.filter(r => r.x + r.radius >= 500 && r.y + r.radius >= 200 &&
    r.x - r.radius <= 1350 && r.y - r.radius <= 710);
  assert.ok(visible.length > 0 && visible.length < big.rocks.length);
  assert.deepEqual(new Set(visible), new Set(expected));
  big.step(dt);
  assert.deepEqual(new Set(big.visible(500, 200, 1350, 710)), new Set(expected));
});

test('short sight boxes agree with every rock at tile edges and after drift', () => {
  for (const rules of [49, 50, 77]) {
    const f = fixture(1, rules);
    for (const rock of f.rocks) if (!rock.fixed) rock.vx = 210;
    for (let step = 0; step < 3; step++) {
      function check(x, y, w, h) {
        const expected = f.rocks.filter(r => r.x + r.radius >= x && r.x - r.radius <= x + w &&
          r.y + r.radius >= y && r.y - r.radius <= y + h);
        assert.deepEqual(new Set(f.visible(x, y, x + w, y + h)), new Set(expected));
      }
      for (let y = -16; y <= 440; y += 16)
        for (let x = -16; x <= 600; x += 16) check(x, y, 32, 32);
      for (const r of f.rocks) check(r.x + r.radius, r.y, 0, 0);
      f.step(dt);
    }
  }
});

test('a fast mesh cannot tunnel through a fixed obstacle or strain a spring during projection', () => {
  const f = fixture(), rock = f.oneRock(true);
  const a = new MassPoint(170, 100, 1, 2), b = new MassPoint(164, 100, 1, 2);
  a.prevPos.x = 30;
  b.prevPos.x = 24;
  const body = { massPoints: [a, b] };
  f.state.softBodyPopulation.push(body);
  f.step(dt);
  assert.equal(a.pos.x, 88);
  assert.equal(a.pos.x - b.pos.x, 6);
  assert.equal(a.prevPos.x - b.prevPos.x, 6);
  assert.ok(a.pos.x < a.prevPos.x && a.prevPos.x - a.pos.x < 140);
  assert.equal(rock.x, 100);
  assert.equal(body.reefContacts, 1);
  assert.ok(a.reefContact.fixed && a.reefContact.nx === -1 && a.reefContact.pressure > 0);
  assert.equal(a.reefContact.gripped, false);
});

test('a drifting rock exchanges momentum with a living cell and loses speed to water drag', () => {
  const f = fixture(), r = f.oneRock(false);
  const p = new MassPoint(89, 100, 1, 2);
  p.prevPos.x = 87;
  f.state.softBodyPopulation.push({ massPoints: [p] });
  f.step(dt);
  const speed = (p.pos.x - p.prevPos.x) / dt;
  assert.ok(r.vx > 0 && speed < r.vx);
  assert.ok(speed ** 2 + r.mass * r.vx ** 2 < (2 / dt) ** 2, 'inelastic contact loses energy');
  assert.ok(Math.abs(speed + r.mass * r.vx - 2 / dt) < 1e-8);
  f.state.softBodyPopulation.length = 0;
  const before = r.vx;
  f.step(dt);
  assert.ok(r.x > 100 && r.vx > 0 && r.vx < before);
  assert.ok(f.impulses.at(-1).vx > 0);
});

test('only a commanded grabber can pull a rock, hold it through motion and let go', () => {
  const f = fixture(), r = f.oneRock(false);
  const p = new MassPoint(88, 100, 1, 2);
  p.canBeGrabber = true;
  p.isGrabbing = true;
  const body = { massPoints: [p] };
  f.state.softBodyPopulation.push(body);
  f.step(dt);
  assert.ok(p.reefContact.gripped);
  assert.equal(r.grips, 1);
  assert.equal(body.reefGrips, 1);
  p.pos.x -= 1;
  f.step(dt);
  assert.equal(p.pos.x, r.x - 12);
  assert.ok(r.vx < 0);
  f.step(dt);
  assert.ok(r.x < 100);
  assert.equal(p.pos.x, r.x - 12);
  p.isGrabbing = false;
  p.pos.x -= 4;
  f.step(dt);
  assert.equal(p.reefContact, null);
  assert.equal(r.grips, 0);
  p.isGrabbing = true;
  assert.equal(p.isFixed, false, 'grip cannot anchor in open water');
  const classic = new MassPoint(0, 0, 1, 2);
  classic.isGrabbing = true;
  assert.equal(classic.isFixed, true, 'the shared prototype is untouched');
});

test('a held grip cannot drag a second cell back inside the same rock', () => {
  for (const rules of [68, 69]) {
    const f = fixture(1, rules), r = f.oneRock(true);
    const tip = new MassPoint(112, 100, 1, 2), limb = new MassPoint(106, 100, 1, 2);
    tip.canBeGrabber = tip.isGrabbing = true;
    tip.reefContact = { gripped: true, id: r.id, nx: 1, ny: 0 };
    const body = { massPoints: [limb, tip] };
    f.state.softBodyPopulation.push(body);
    f.step(dt);
    assert.equal(body.reefGrips, rules === 68 ? 1 : 0);
    assert.equal(r.grips, body.reefGrips);
    assert.equal(limb.pos.x, rules === 68 ? 108 : 112);
    assert.equal(tip.pos.x, rules === 68 ? 112 : 118);
    assert.equal(tip.isGrabbing, true, 'a failed grip does not rewrite the motor command');
    for (const p of body.massPoints) assert.equal(p.pos.x, p.prevPos.x);
  }
});

test('a compatible clasp still pulls the whole mesh without stretching it', () => {
  const f = fixture(1, 69), r = f.oneRock(true);
  const tip = new MassPoint(113, 100, 1, 2), limb = new MassPoint(119, 100, 1, 2);
  tip.canBeGrabber = tip.isGrabbing = true;
  tip.reefContact = { gripped: true, id: r.id, nx: 1, ny: 0 };
  const body = { massPoints: [limb, tip] };
  f.state.softBodyPopulation.push(body);
  f.step(dt);
  assert.equal(body.reefGrips, 1);
  assert.equal(tip.pos.x, 112);
  assert.equal(limb.pos.x, 118);
});

test('current advects a loose rock and edible particles bounce off the moving surface', () => {
  const f = fixture(), r = f.oneRock(false);
  f.flow.Vx[0] = 0.8;
  f.step(dt);
  assert.ok(r.x > 100 && r.vx > 0 && f.impulses.at(-1).vx < 0);
  const food = { pos: {x: 122, y: 100}, vel: {x: 24, y: 0}, radius: 1, life: 1 };
  f.state.particles.push(food);
  f.step(dt);
  assert.ok(food.pos.x <= r.x - 11 + 1e-8 && food.vel.x < 0);
  assert.equal(food.life, 1);
});

test('short sweeps near tile edges agree with the ordered rock query for moving and stationary reefs', () => {
  const fast = fixture(2), reference = fixture(2);
  const random = mulberry32(32463);
  const populate = (f, forceQuery) => {
    for (const [i, rock] of f.rocks.entries()) {
      if (!rock.fixed) {
        rock.vx = (i % 2 ? 1 : -1) * 260;
        rock.vy = (i % 3 ? 1 : -1) * 215;
      }
    }
    for (const {x,y,x0,y0,r} of probes) {
      const p = new MassPoint(x, y, 1, r);
      p.prevPos.x = x0;
      p.prevPos.y = y0;
      // A stale clasp forces the complete scan. Its ID cannot match a rock.
      if (forceQuery) p.reefContact = {gripped:true,id:-1};
      f.state.softBodyPopulation.push({massPoints:[p]});
    }
  };
  const probes = [];
  for (let i=0;i<3000;i++) {
    const rock=fast.rocks[i%fast.rocks.length], r=0.1+random()*8;
    const angle = random()*2*Math.PI, dist=rock.radius+r+random()*18-9;
    let x=rock.x+Math.cos(angle)*dist, y=rock.y+Math.sin(angle)*dist;
    if (i%4===0) x=Math.round(x/16)*16;
    if (i%6===0) y=Math.round(y/16)*16;
    const travel = i%10===0 ? 8-r : random()*(8-r);
    probes.push({x,y,x0:x+(i%2?1:-1)*travel,y0:y+(i%3?1:-1)*travel,r});
  }
  populate(fast, false);
  populate(reference, true);
  fast.step(dt);
  reference.step(dt);
  assert.deepEqual(fast.rocks,reference.rocks);
  assert.ok(fast.state.softBodyPopulation.some(b=>b.reefContacts>0));
  for(let i=0;i<probes.length;i++){
    const a=fast.state.softBodyPopulation[i].massPoints[0];
    const b=reference.state.softBodyPopulation[i].massPoints[0];
    assert.deepEqual([a.reefContact, a.pos, a.prevPos], [b.reefContact, b.pos, b.prevPos]);
  }
});

test('an off-center second reef contact can turn a free mesh without pushing its link through a neighbor', () => {
  // Reduced geometry of the rules 69 trial at t1512. Two contacts on
  // one side of the body used to translate the whole mesh twice.
  for (const rules of [69, 70, 71]) {
    const f = fixture(1, rules), rock = f.oneRock(true);
    rock.radius = 6.5;
    const a = new MassPoint(92.5, 88.5, 0.67, 1.7);
    const b = new MassPoint(94, 95.5, 0.68, 1.5);
    const c = new MassPoint(95.5, 104.3, 0.35, 1.1);
    const d = new MassPoint(91.7, 91, 0.4, 0.8);
    const e = new MassPoint(83, 94, 0.4, 1);
    const body = { massPoints: [a, b, c], springs: [{ p1: a, p2: b }, { p1: b, p2: c }] };
    const neighbor = { massPoints: [d, e], springs: [{ p1: d, p2: e }] };
    f.state.softBodyPopulation.push(body, neighbor);
    const orient = (p, q, r) => (q.pos.x - p.pos.x) * (r.pos.y - p.pos.y) - (q.pos.y - p.pos.y) * (r.pos.x - p.pos.x);
    const cross = () => orient(a,b,d) * orient(a,b,e) < 0 && orient(d,e,a) * orient(d,e,b) < 0;
    const length = ({ p1, p2 }) => Math.hypot(p1.pos.x - p2.pos.x, p1.pos.y - p2.pos.y);
    const lengths = body.springs.map(length);
    assert.ok(!cross());
    f.step(dt);
    assert.equal(body.reefContacts, 2);
    assert.equal(cross(), rules < 71);
    body.springs.forEach((s, i) => assert.ok(Math.abs(length(s) - lengths[i]) < 1e-10));
    for (const p of body.massPoints) {
      assert.ok(Math.hypot(p.pos.x - rock.x, p.pos.y - rock.y) >= p.radius + rock.radius - 1e-10);
      assert.ok(Math.hypot(p.pos.x - p.prevPos.x, p.pos.y - p.prevPos.y) < 1e-10);
    }
  }
});

test('a second rock beside the far tip can veto an otherwise safe turn', () => {
  function pose(rules, nearby) {
    const f = fixture(1, rules), rock = f.oneRock(true);
    rock.radius = 6.5;
    if (nearby) f.rocks.push({ ...rock, id: 100, x: 92.3, y: 85.23, radius: 1.5 });
    const massPoints = [
      new MassPoint(92.5, 88.5, .67, 1.7),
      new MassPoint(94, 95.5, .68, 1.5),
      new MassPoint(95.5, 104.3, .35, 1.1),
    ];
    f.state.softBodyPopulation.push({ massPoints });
    f.step(dt);
    return massPoints.map(p => [p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y]);
  }
  const clear = pose(71, false), gap = pose(71, true);
  const distance = p => Math.hypot(p[0][0] - 92.3, p[0][1] - 85.23);
  assert.ok(distance(clear) < 3.2);
  assert.ok(distance(gap) > 3.2);
  assert.deepEqual(gap,pose(70, true));
});

test('a passive turn can leave its next cell to finish the same contact without crossing a neighbor', () => {
  // Reduced from #756 and #1012 at t1006. Two central masses preserve the
  // spread of the rest of the mesh. The outer link faces the neighbor.
  function solve(rules) {
    const f = fixture(1, rules), rock = f.oneRock(true);
    rock.radius = 16.5;
    const points = [
      new MassPoint(129.5, 81.4, 2.36, 1),
      new MassPoint(129.5, 103.3, 2.36, 1),
      new MassPoint(126.57, 83.12, .48, 2.29),
      new MassPoint(124.12, 77.85, .40, 1.70),
      new MassPoint(110.49, 88.24, .28, 1.41),
      new MassPoint(101.64, 86.58, .13, .96),
    ];
    const body = { massPoints: points };
    f.state.softBodyPopulation.push(body);
    const [, , a, b] = points;
    const side = () => (b.pos.x - a.pos.x) * (78.66 - a.pos.y) - (b.pos.y - a.pos.y) * (127.5 - a.pos.x);
    const span = () => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
    const length = span();
    assert.ok(side() > 0);
    f.step(dt);
    assert.equal(body.reefContacts, 2);
    assert.equal(points[4].reefContact.id, rock.id);
    assert.equal(points[5].reefContact.id, rock.id);
    assert.ok(Math.abs(span() - length) < 1e-10);
    for (const p of points) {
      assert.ok(Math.hypot(p.pos.x - rock.x, p.pos.y - rock.y) >= p.radius + rock.radius - 1e-9);
      assert.ok(Math.hypot(p.pos.x - p.prevPos.x, p.pos.y - p.prevPos.y) < 1e-10);
    }
    return side();
  }
  assert.ok(solve(72) < 0);
  assert.ok(solve(73) > 0);
});

test('a later rock can veto a first turn when the next straight correction would bury the far end', () => {
  const f = fixture(1, 73), rock = f.oneRock(true);
  rock.radius = 15.685;
  f.rocks.push({ ...rock, id: 100, x: 80.482, y: 102.763, radius: 3 });
  const points = [
    [87.004, 93.954, .474, 1.436, 86.949, 94.105],
    [102.616, 88.100, .259, 1.060, 103.794, 88.373],
    [81.311, 123.463, .555, 1.553, 81.473, 122.173],
    [76.206, 113.199, .914, 1.994, 75.961, 113.666],
    [76.389, 92.016, .364, 1.258, 75.522, 91.645],
    [81.107, 108.125, .639, 1.667, 81.916, 107.360],
  ].map(([x, y, mass, radius, px, py]) => {
    const p = new MassPoint(x, y, mass, radius);
    p.prevPos.x = px;
    p.prevPos.y = py;
    return p;
  });
  f.state.softBodyPopulation.push({ massPoints: points });
  const reach = () => Math.hypot(points[5].pos.x - points[0].pos.x, points[5].pos.y - points[0].pos.y);
  const original = reach();
  f.step(dt);
  for (const p of points) for (const r of f.rocks) {
    assert.ok(Math.hypot(p.pos.x - r.x, p.pos.y - r.y) >= p.radius + r.radius - 1e-7);
  }
  assert.ok(Math.abs(reach() - original) < 1e-10);
});
