import assert from 'node:assert/strict';
import test from 'node:test';
import { CHIP_TICKS } from '../../sim-server/public/observatory/biteFlow.mjs';
import { fragments, scatter, shadeReserves } from '../../sim-server/public/observatory/strikeMotion.mjs';
import { showTeeth } from '../../sim-server/public/observatory/toothView.mjs';

const hit = { a: 2, b: 3, tick: 60, order: 0, x: 599, y: 112, nx: 0, ny: 1,
  width: 1.6, radius: 1.2, loss: .24, slip: .4, cleared: true };
const view = { x: 2, y: 100, w: 650, h: 440, z: 5 };
const world = { width: 600, height: 500, tick: 69, rules: 149 };
const spray = (tick, e = hit) => {
  const chips = [];
  fragments(e, tick, (...chip) => chips.push(chip));
  return chips;
};

test('wear scatters along signed slip from the recorded contact even after a seek', () => {
  const right = spray(69), left = spray(69, { ...hit, slip: -.4 });
  assert.ok(right.length > 1 && right.length <= 15);
  assert.equal(right.length, left.length);
  for (let i=0; i<right.length; i++) {
    assert.ok(right[i][0] > left[i][0]);
    assert.ok(right[i][1] > hit.y);
    assert.ok(right[i][2] > 0 && right[i][4] > 0 && right[i][4] <= 1);
  }
  assert.deepEqual(spray(hit.tick-1), []);
  assert.deepEqual(spray(hit.tick+CHIP_TICKS), []);
  assert.deepEqual(spray(69), right);
  assert.deepEqual(spray(69, { ...hit, loss: .000001 }), []);
});

test('fragments wrap to the visible shore and respect a tracked pair in either order', () => {
  const points = [];
  const ctx = new Proxy({ translate: (x,y) => points.push([x,y]) }, { get: (o,k) => o[k] ?? (()=>{}) });
  assert.equal(scatter(ctx, world, view, [hit], { a: 3, b: 1 }), false);
  assert.equal(scatter(ctx, world, view, [hit], { a: 3, b: 2 }), true);
  assert.equal(points.length, spray(69).length);
  assert.ok(points.every(([x,y]) => Math.abs(x-325) < 80 && y > 220 && y < 440));
  assert.equal(scatter(ctx, world, { ...view, z: .2 }, [hit]), false);
});

test('the dark annulus follows local reserves and leaves the full cell alone', () => {
  const arcs = [];
  const ctx = { save() {}, restore() {}, beginPath() {}, stroke() {}, arc: (...a) => arcs.push(a) };
  const body = { massPoints: [1, 2].map(x => ({ pos: { x, y: 100 }, radius: 4 })) };
  const visible = new Map([[3, { body, age: 0 }]]);
  shadeReserves(ctx, world, view, [{ id: 3, levels: [1, .25] }], visible, b => b);
  assert.equal(arcs.length, 2);
  assert.ok(arcs.every(([x,y]) => x === 325 && y === 220));
  assert.equal(arcs[1][2], .76*4*5*.5);
});

test('projection reads only visible bodies, wraps at the seam, and never expands at map scale', () => {
  const fang = { nodeType: 0, radius: 2, fangStrength: .5, pos: { x: 598, y: 100 } };
  const p = { pos: { x: 594, y: 100 } };
  const body = x => ({ getBoundingBox: () => ({ minX: x-3, maxX: x+3, minY: 98, maxY: 102,
    width: 6, height: 4 }), massPoints: [fang, p], springs: [{ p1: fang, p2: p }] });
  const scene = { ...world, population: [body(598),body(350)] };
  let count = 0;
  const read = b => { count++; return b; };
  const tips = [];
  const paint = (...args) => tips.push(args);
  showTeeth(scene, { ...view, z: .1 }, world, read, null, null, paint);
  assert.equal(count, 0);
  showTeeth(scene, view, world, read, null, null, paint);
  assert.equal(count, 1);
  assert.equal(tips.length, 1);
  assert.equal(tips[0][1] + tips[0][2], 4.4);
});
