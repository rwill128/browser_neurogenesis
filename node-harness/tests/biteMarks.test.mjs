import test from 'node:test';
import assert from 'node:assert/strict';
import {
  biteBalances, involvedRows, bitePainter, biteValue, biteColor, reserveFraction,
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
  assert.deepEqual(values(strike(0, 1, 0)), ['Blocked', 'Held']);
  assert.deepEqual(values(strike(0, 1, 2), strike(1, 0, 2)), ['±0', '±0']);
  assert.deepEqual(values(strike(0, 1, .003)), ['+<0.01', '−<0.01']);
  assert.deepEqual(values(strike(0, 1, 3), strike(1, 0, 0)), ['+3.0', '−3.0']);
  assert.deepEqual([-1, 4, 12].map(creatureEnergy => reserveFraction({ currentMaxEnergy: 8, creatureEnergy })), [0, .5, 1]);
  assert.equal(reserveFraction({ currentMaxEnergy: 0, creatureEnergy: 10 }), 0);
});

function scene() {
  const living = new Map([598, 2].map((x, id) => [id, {
    id, massPoints: [{ pos: { x, y: 200 }, radius: 2 }], currentMaxEnergy: 80, creatureEnergy: 40,
    getBoundingBox: () => ({ minX: x - 2, minY: 198, width: 4, height: 4 }),
  }]));
  const world = { tick: 100, width: 600, height: 440, living };
  const v = { x: 0, y: 200, z: 6, w: 850, h: 490 };
  const draw = bitePainter();
  return (rows, options = {}) => {
    const labels = [], arcs = [], shifts = [], boxes = [];
    const ctx = new Proxy({
      measureText: text => ({ width: text.length * 7 }),
      fillText: text => labels.push(text),
      arc: (x, y, radius, start, end) => { if (end - start < Math.PI) arcs.push([x, y, radius]); },
      translate: (x, y) => shifts.push([x, y]),
      roundRect: (x, y, w, h) => boxes.push([x, y, w, h]),
    }, { get: (obj, key) => obj[key] ?? (() => {}) });
    const flow = rows && { since: options.since ?? 40, rows };
    if (options.dead) living.delete(1);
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
  assert.deepEqual(arcs.map(a => a[0]), [0, 24, 0, 24]);
  assert.equal(shifts.filter(([x, y]) => x === 0 && y > 0).length, 2);
  const [a, b] = boxes;
  assert.ok(a[0]+a[2] < b[0] || b[0]+b[2] < a[0] || a[1]+a[3] < b[1] || b[1]+b[3] < a[1]);
  const pair = draw(rows, { pair: { a: 0, b: 1 } });
  assert.ok(pair.labels.includes('Pair · 60 ticks'));
  assert.equal(pair.labels.includes('#0'), false);
  assert.equal(pair.arcs.length, 4);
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
