import test from 'node:test';
import assert from 'node:assert/strict';
import {
  biteBalances, encounterBites, involvedRows, bitePainter, biteValue, biteColor, reserveFraction,
} from '../../sim-server/public/observatory/biteMarks.mjs';

function strike(a, b, gain, last = 100) {
  return { a, b, last, gain, paid: gain, hits: 1, blocked: gain === 0 ? 1 : 0, fang: 0, target: 0 };
}

test('the same animal can be ahead against one opponent and losing overall', () => {
  const flow = { since: 40, rows: [strike(0, 1, 4.5), strike(1, 0, 2), strike(2, 0, 10)] };
  const totals = (id, pair) => biteBalances(involvedRows(flow, id, pair));
  const all = totals();
  assert.deepEqual([...all.values()].map(b => b.net), [-7.5, -2.5, 10]);
  assert.deepEqual(totals(0), all);
  const pair = totals(0, { a: 1, b: 0 });
  assert.deepEqual(pair, totals(1));
  assert.equal(pair.get(0).net, 2.5);
  assert.equal(pair.get(1).net, -2.5);
  assert.equal(biteValue(pair.get(0)), '+2.5');
  assert.equal(biteValue(pair.get(1)), '−2.5');
  assert.notEqual(biteColor(all.get(0)), biteColor(pair.get(0)));
  assert.equal(totals(3).size, 0);
});

test('blocked attacks, defended tissue, equal transfers and small payments have distinct signs', () => {
  const values = (...rows) => [...biteBalances(rows).values()].map(biteValue);
  assert.deepEqual(values(strike(0, 1, 0)), ['Bite took nothing', 'Blocked a bite']);
  assert.deepEqual(values(strike(0, 1, 0), strike(1, 0, 0)), ['Bites blocked', 'Bites blocked']);
  assert.deepEqual(values(strike(0, 1, 2), strike(1, 0, 2)), ['±0', '±0']);
  assert.deepEqual(values(strike(0, 1, .1 + .2), strike(1, 0, .3)), ['±0', '±0']);
  assert.deepEqual(values(strike(0, 1, .003)), ['+<0.01', '−<0.01']);
  assert.deepEqual(values(strike(0, 1, 2e-12), strike(1, 0, 1e-12)), ['+<0.01', '−<0.01']);
  const colors = gain => [...biteBalances([strike(0, 1, gain)]).values()].map(biteColor);
  assert.deepEqual(colors(1e-12), colors(1));
  assert.deepEqual(values(strike(0, 1, 3), strike(1, 0, 0)), ['+3.0', '−3.0']);
  assert.deepEqual([-1, 4, 12].map(creatureEnergy => reserveFraction({ currentMaxEnergy: 8, creatureEnergy })), [0, .5, 1]);
  assert.equal(reserveFraction({ currentMaxEnergy: 0, creatureEnergy: 10 }), 0);
});

test('a defender can also make a blocked attack against someone else in the same window', () => {
  const flow = { rows: [strike(0, 1, 0), strike(2, 0, 0)] };
  const label = pair => biteValue(biteBalances(involvedRows(flow, 0, pair)).get(0));
  assert.equal(label(), 'Bites blocked');
  assert.equal(label({ a: 0, b: 1 }), 'Bite took nothing');
  assert.equal(label({ a: 2, b: 0 }), 'Blocked a bite');
});

test('a pair film keeps outside attackers separate from transfers inside the pair',()=>{
  const rows=[strike(0,1,5),strike(1,3,0),strike(2,0,7),strike(2,3,9)];
  const pair={a:0,b:1};
  const flow=encounterBites({rows,chips:rows,drains:[{id:0},{id:3}]},pair);
  assert.deepEqual(flow.rows,rows.slice(0,3));
  assert.deepEqual(flow.chips,flow.rows);
  assert.deepEqual(flow.drains,[{id:0}]);
  assert.equal(encounterBites({rows:[rows[3]]},pair),null);
  assert.deepEqual(encounterBites({since:0,rows,chips:[rows[3]],drains:[{id:3}]},pair),
    {since:0,rows:flow.rows});
  assert.deepEqual(involvedRows(flow,0,pair),[rows[0]]);
  assert.equal(rows.length,4);
  assert.equal(encounterBites(null,pair),null);
  const paint=scene({contactsOnly:true,frameTicks:1});
  const result=paint(flow.rows);
  assert.ok(result.arcs.length);
  assert.deepEqual(result.labels,[]);
  assert.deepEqual(paint([strike(0,1,0,99)]).arcs,[]);
});

function scene(options) {
  const living = new Map([598, 2].map((x, id) => [id, {
    id, massPoints: [{ pos: { x, y: 200 }, radius: 2 }], currentMaxEnergy: 80, creatureEnergy: 40,
    getBoundingBox: () => ({ minX: x - 2, minY: 198, width: 4, height: 4 }),
  }]));
  const world = { tick: 100, width: 600, height: 440, living };
  const v = { x: 0, y: 200, z: 6, w: 850, h: 490 };
  const draw = bitePainter(options);
  return (rows, options = {}) => {
    const labels = [], arcs = [], shifts = [], boxes = [];
    const ctx = new Proxy({
      measureText: text => ({ width: text.length * 7 }),
      fillText: text => labels.push(text),
      // Ignore the tiny filled dots that attach the labels.
      arc: (x, y, radius, start, end) => { if (radius > 3) arcs.push([x, y, radius, start, end]); },
      translate: (x, y) => shifts.push([x, y]),
      roundRect: (x, y, w, h) => boxes.push([x, y, w, h]),
    }, { get: (obj, key) => obj[key] ?? (() => {}) });
    const flow = rows && { since: options.since ?? 40, rows };
    if (options.dead) living.delete(1);
    if (options.ring) living.get(1).massPoints[0].ring = options.ring;
    const shown = draw(ctx, world, { ...v, ...options.view }, flow, options.id, options.pair);
    return { labels, arcs, shifts, shown, boxes };
  };
}

test('paint across the periodic seam with separate arrows for reciprocal fangs and no duplicate pair tags', () => {
  const draw = scene(), rows = [strike(0, 1, 5), strike(1, 0, 1)];
  const { labels, arcs, shifts, shown, boxes } = draw(rows, { id: 0 });
  assert.ok(shown);
  assert.ok(labels.includes('Bites · #0 · 60 ticks'));
  assert.ok(['#0', '#1', '+4.0', '−4.0'].every(text => labels.includes(text)));
  // Both offered endpoints are known but the old recording has no
  // local sectors. Do not imply a location on either side of either cell.
  assert.deepEqual(arcs.map(a => a[0]), [437, 413, 413, 437]);
  assert.ok(arcs.every(a => a[4] - a[3] === 2 * Math.PI));
  assert.equal(shifts.filter(([x, y]) => x === 0 && y > 0).length, 2);
  const [a, b] = boxes;
  assert.ok(a[0]+a[2] < b[0] || b[0]+b[2] < a[0] || a[1]+a[3] < b[1] || b[1]+b[3] < a[1]);
  const pair = draw(rows, { pair: { a: 0, b: 1 } });
  assert.ok(pair.labels.includes('Pair · 60 ticks'));
  assert.equal(pair.labels.includes('#0'), false);
  assert.equal(pair.arcs.length, 4);
});

test('the shield describes a blocked bite and the two labels describe energy, even on a small canvas', () => {
  const draw = scene();
  for (const w of [320, 850]) {
    const { labels, boxes } = draw([strike(0, 1, 0)], { view: { w } });
    assert.ok([w === 320 ? 'Blocked' : 'Blocked bite', 'Bite took nothing', 'Blocked a bite'].every(s => labels.includes(s)));
    assert.ok(boxes.every(([x,, width]) => x >= 0 && x + width <= w));
  }
});

test('quiet, distant and stale views clear, and lost tissue cannot inherit a contact marker', () => {
  const draw = scene(), row = strike(0, 1, 5);
  assert.equal(draw([row]).shown, true);
  assert.equal(draw(null).shown, false);
  assert.equal(draw([row], { since: 39 }).shown, false);
  assert.equal(draw([row], { view: { z: .1 } }).shown, false);
  for (const event of [{ ...row, target: -1 }, { ...row, last: 88 }]) {
    const result = draw([event]);
    assert.equal(result.arcs.length, 0);
    assert.ok(result.labels.includes('+5.0'));
  }
  const survivor = draw([row], { dead: true });
  assert.deepEqual(survivor.arcs, []);
  assert.ok(survivor.labels.includes('+5.0'));
  assert.ok(!survivor.labels.includes('#1'));
});

test('a glancing contact follows the struck sectors as they turn, even with a new hit elsewhere', () => {
  const draw = scene(), step = Math.PI / 16;
  const hit = { ...strike(0, 1, 3, 92), footprint: [31, 4] };
  // Another fang has since hit sector 12. The observed pair still points
  // at its own footprint, crossing sector zero, in both display modes.
  const ring = { start: 12, count: 1, angle: -.67 };
  for (const opts of [{ id: 0 }, { pair: { a: 0, b: 1 } }]) {
    ring.angle += 1;
    const { arcs: [target, source] } = draw([hit], { ...opts, ring });
    assert.deepEqual(target.slice(0,3), [437,245,14]);
    assert.equal(target[3], ring.angle + 30.5 * step);
    assert.equal(target[4], target[3] + 4 * step);
    assert.equal(source[4] - source[3], 2 * Math.PI);
  }
  const result = draw([{ ...strike(0, 1, 0), footprint: [0, 16] }], { ring });
  assert.equal(result.arcs.length, 1);
  assert.equal(result.arcs[0][3], ring.angle - step / 2);
  assert.equal(result.arcs[0][4], ring.angle - step / 2 + Math.PI);
  assert.ok(result.shifts.some(([x,y]) => x === 24 * .88 && y === 0));
});

test('the pair readout reports both directions when a bite and a block coincide', () => {
  const draw = scene();
  const { labels } = draw([strike(0, 1, 3), strike(1, 0, 0)], { pair: { a: 0, b: 1 } });
  assert.ok(labels.includes('#0 bit #1  ·  +3.0'));
  assert.ok(labels.includes('#0 blocked #1'));
  assert.ok(labels.includes('Same tick'));
});
