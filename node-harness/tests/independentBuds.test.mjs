import assert from 'node:assert/strict';
import test from 'node:test';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { Spring } from '../../js/classes/Spring.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import {
  advanceMaturation,
  startMaturation,
} from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { DT } from '../../sim-server/public/observatory/world.mjs';

const noDraw = () => assert.fail('A paid growth plan must not draw again');

// Two living cells with six planned tips. The child needs the head as its
// anchor. The opposite tip has a living anchor but needs the head as its axis.
function proposal(rules = 145) {
  const config = { EVOLUTION_RULES: rules };
  const cell = (x, y) =>
    withRandomSource(
      () => 0.5,
      () => new MassPoint(x, y, 0.5, 1),
    );
  const a = cell(40, 40),
    b = cell(48, 40);
  const first = cell(34, 40),
    head = cell(40, 46),
    child = cell(40, 52),
    opposite = cell(40, 34);
  const east = cell(54, 40),
    north = cell(48, 34);
  const axes = new Map([
    [first, b],
    [head, b],
    [child, a],
    [opposite, head],
    [east, a],
    [north, a],
  ]);
  const targets = new Map([...axes.keys()].map((p) => [p, { ...p.pos }]));
  const link = (from, to) => new Spring(from, to, 190, 10);
  const body = Object.assign(SoftBody.forRestore(), {
    massPoints: [a, b, first, head, child, opposite, east, north],
    springs: [
      link(a, b),
      link(a, first),
      link(a, head),
      link(head, child),
      link(a, opposite),
      link(b, east),
      link(b, north),
    ],
    growthGenome: { growthPlan: { bending: 0.6 } },
    creatureEnergy: 80,
    maturation: null,
  });
  function rock(p) {
    // East clips just the emerging bud, missing the link and adult tip.
    if (p === east) return { x: 49.7, y: 40.9, radius: 0.75 };
    // Other rocks clip only the adult radius. In particular, the link
    // leading from the head to its child remains clear.
    const { x, y } = targets.get(p);
    return { x: x - 1.5, y, radius: 0.75 };
  }
  const reefs = (...points) => ({ visible: () => points.map(rock) });
  const start = (...rocks) =>
    withRandomSource(noDraw, () => startMaturation(body, 2, 1, 120, config, reefs(...rocks), axes));
  const tick = (...rocks) =>
    withRandomSource(noDraw, () => advanceMaturation(body, DT, config, reefs(...rocks)));
  function mature(...rocks) {
    const active = body.maturation.active;
    // Supply a settled pose in place of running the solver. Only the last
    // tick may add tissue, and that tick contributes exactly DT if idle.
    Object.assign(active.point.pos, targets.get(active.point));
    const ticks = Math.ceil((active.seconds - active.elapsed) / DT);
    for (let i = 1; i < ticks; i++) assert.equal(tick(...rocks), false);
    return tick(...rocks);
  }
  const pending = () => body.maturation.pending.map((item) => item.point);
  return { body, first, head, child, opposite, east, north, start, tick, mature, pending };
}

test('an independent tip grows in its paid slot and the blocked head gets the next chance', () => {
  const { body, first, head, child, opposite, east, north, start, tick, mature, pending } = proposal();
  const eastLink = body.springs[5];
  assert.ok(start());
  assert.equal(body.maturation.active.point, first);
  assert.ok(mature(head));
  assert.equal(body.maturation.active.point, east);
  assert.equal(body.massPoints.at(-1), east);
  assert.equal(body.massPoints.length, 4);
  assert.equal(body.springs.at(-1), eastLink);
  assert.equal(body.bends.at(-1).b, east);
  assert.deepEqual(pending(), [head, child, opposite, north]);
  assert.equal(body.maturation.waiting, 0);
  for (const p of pending()) assert.equal(p.tissueEnergy, undefined);
  assert.equal(east.tissueEnergy, 10);
  const mass = east.mass;
  assert.equal(tick(), false);
  assert.ok(east.mass > mass && east.mass < 0.5);
  for (const p of [head, child, opposite, north]) {
    assert.ok(mature());
    assert.equal(body.maturation.active.point, p);
  }
  assert.equal(mature(), false);
  assert.equal(body.maturation, null);
  assert.equal(body.creatureEnergy, 80);
  for (const p of body.massPoints.slice(2)) {
    assert.equal(p.tissueEnergy, 10);
    assert.equal(p.mass, 0.5);
    assert.equal(p.invMass, 2);
    assert.equal(p.radius, 1);
  }
  for (const s of body.springs.slice(1)) assert.equal(s.restLength, 6);
});

test('lookahead checks the emerging site and skips missing anchors and axes without deleting them', () => {
  const { body, head, child, opposite, east, north, start, mature, pending } = proposal();
  assert.ok(start());
  assert.ok(mature(head, east));
  assert.equal(body.maturation.active.point, north);
  assert.deepEqual(pending(), [head, child, opposite, east]);
  assert.ok(mature(head));
  assert.equal(body.maturation.active.point, east);
  assert.deepEqual(pending(), [head, child, opposite]);
  assert.ok(mature());
  assert.equal(body.maturation.active.point, head);
});

test('only the first blocked tick scans siblings and a full idle second expires the head', () => {
  const { body, head, child, opposite, east, north, start, tick, mature } = proposal();
  assert.ok(start());
  assert.equal(mature(head, east, north), false);
  assert.equal(body.maturation.waiting, DT);
  for (let i = 1; i < 59; i++) assert.equal(tick(head), false);
  assert.equal(body.maturation.pending[0].point, head);
  assert.ok(tick(head));
  assert.equal(body.maturation.waiting, 0);
  assert.equal(body.maturation.active.point, east);
  assert.ok(mature());
  assert.equal(body.maturation.active.point, north);
  assert.equal(mature(), false);
  assert.equal(body.maturation, null);
  for (const p of [head, child, opposite]) {
    assert.ok(!body.massPoints.includes(p));
    assert.equal(p.tissueEnergy, undefined);
  }
  assert.equal(body.creatureEnergy, 80);
  assert.equal(body.massPoints.length, 5);
  assert.equal(
    body.massPoints.slice(2).reduce((sum, p) => sum + p.tissueEnergy, 0),
    30,
  );
});

test('R144 waits for the head even when another tip is ready', () => {
  const { body, head, start, tick, mature } = proposal(144);
  assert.ok(start());
  assert.equal(mature(head), false);
  assert.equal(body.maturation.active, null);
  assert.equal(body.maturation.waiting, DT);
  assert.ok(tick());
  assert.equal(body.maturation.active.point, head);
  assert.equal(body.maturation.waiting, 0);
});

test('a delayed fork counts the first obstruction, tries one sibling scan and resets the wait', () => {
  const { body, head, east, north, start, tick, mature } = proposal(144);
  const waits = [];
  body.spatialGrid = {
    siblingDelayTicks: 12,
    allowSiblingBud: (b) => b === body,
    observeBudWait: (b, item, reason) => waits.push([item.point, reason]),
  };
  assert.ok(start());
  for (const tip of [east, north]) {
    assert.equal(mature(head), false);
    assert.deepEqual(waits.pop(), [head, 'blocked']);
    for (let i = 1; i < 12; i++) assert.equal(tick(head), false);
    assert.ok(tick(head));
    assert.equal(body.maturation.active.point, tip);
    assert.equal(body.maturation.waiting, 0);
    assert.equal(waits.length, 0);
  }
});

test('delaying the scan gives the head priority without moving the expiry tick', () => {
  for (const clears of [true, false]) {
    const { body, head, east, north, start, tick, mature } = proposal(144);
    body.spatialGrid = { siblingDelayTicks: 24, allowSiblingBud: () => true };
    assert.ok(start());
    assert.equal(mature(head), false);
    for (let i = 1; i < 24; i++) assert.equal(tick(head), false);
    if (clears) {
      assert.ok(tick());
      assert.equal(body.maturation.active.point, head);
    } else {
      assert.equal(tick(head, east, north), false);
      for (let i = 25; i < 59; i++) assert.equal(tick(head), false);
      assert.ok(tick(head));
      assert.equal(body.maturation.active.point, east);
      assert.ok(!body.massPoints.includes(head));
    }
  }
});

test('a blocked first proposal still rolls back every tip and spring', () => {
  const { body, first, start } = proposal();
  const base = body.springs[0],
    plan = body.massPoints.slice(2);
  assert.equal(start(first), false);
  assert.equal(body.maturation, null);
  assert.deepEqual(body.massPoints, [base.p1, base.p2]);
  assert.deepEqual(body.springs, [base]);
  assert.equal(body.creatureEnergy, 80);
  for (const p of plan) assert.equal(p.tissueEnergy, undefined);
});
