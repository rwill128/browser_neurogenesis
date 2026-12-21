import assert from 'node:assert/strict';
import test from 'node:test';
import { FANG, DEFENSE, INTAKE, LOSS, LIGHT_TICKS, biteLights, cellLight, wideStrikes,
  lightColors } from '../../sim-server/public/observatory/biteLight.mjs';
import { strikeCaption } from '../../sim-server/public/observatory/biteMarks.mjs';

const hit = { a: 137, b: 490, fang: 10, target: 7, last: 295, paid: 0, blocked: 1, gain: 40,
  coatedLast: true, contact: { tick: 295, before: .2539, after: .1824, paid: 0 } };
const flow = (...rows) => ({ since: 275, rows });
const bite = { ...hit, paid: 22.145, last: 296, contact: { tick: 296, before: .1835, after: 0, paid: 22.145 } };

test('a new block supersedes a prior gain and a new payment supersedes a block', () => {
  const block = biteLights(295, flow(hit));
  assert.equal(block.get(137).role, FANG);
  assert.equal(block.get(490).role, DEFENSE);
  assert.equal(block.get(490).index, 7);
  assert.equal(strikeCaption(hit), '#490 blocked #137  ·  Shell 25.4% → 18.2%');
  const success = biteLights(296, flow(bite));
  assert.equal(success.get(137).role, INTAKE);
  assert.equal(success.get(490).role, LOSS);
  assert.equal(strikeCaption(bite), '#137 broke through #490’s shell  ·  +22.1');
  const bare = { ...bite };
  delete bare.coatedLast;
  assert.equal(strikeCaption(bare), '#137 bit #490  ·  +22.1');
  const old = { ...hit };
  delete old.coatedLast;
  assert.equal(strikeCaption(old), '#490 blocked #137');
});

test('the GPU code keeps the cell, role and age separate, with deterministic pauses and reduced motion', () => {
  for (let age = 0; age < LIGHT_TICKS; age++) {
    for (const row of [hit, bite]) {
      const step = row.last + age;
      const active = flow({ ...row, fang: 31, target: 0 });
      const lights = biteLights(step, active);
      assert.deepEqual(lights, biteLights(step, active));
      for (const v of lights.values()) {
        const raw = Math.fround(v.code);
        assert.equal(Math.floor((raw - 1)/4), v.index);
        assert.equal((Math.floor(raw) - 1) & 3, v.role);
        assert.ok(Math.abs(raw % 1 - age/LIGHT_TICKS) < .00001);
      }
      for (const v of biteLights(step, active, true).values()) assert.equal(v.phase, 0);
    }
  }
  assert.equal(biteLights(295+LIGHT_TICKS, flow(hit)), undefined);
  assert.equal(biteLights(294, flow(hit)), undefined);
  assert.equal(biteLights(295, { since: 234, rows: [hit] }), undefined);
});

test('light follows surviving cells and never substitutes another organ for a lost endpoint', () => {
  const other = { ...hit, a: 0, target: 4, last: 296 };
  const both = flow(hit, other);
  assert.equal(biteLights(296, both).get(490).index, 4);
  const pair = biteLights(296, both, false, { a: hit.b, b: hit.a });
  assert.equal(pair.get(490).index, 7);
  assert.ok(!pair.has(0));
  assert.deepEqual([...biteLights(296, flow({ ...hit, fang: -1 })).keys()], [490]);
  assert.deepEqual([...biteLights(296, flow({ ...hit, target: -1 })).keys()], [137]);
  const p = { pos: { x: 100, y: 5 }, radius: 2 };
  assert.ok(cellLight(p, p, pair.get(490)) > .8);
  assert.equal(cellLight({ pos: { x: 25, y: 5 } }, p, pair.get(490)), 0);
});

test('colony marks straddle the seam, do not require persistent shapes and stop at separation', () => {
  const living = new Map([[137, { x: 599 }], [490, { x: 1 }]]);
  const world = { width: 600, height: 440, living };
  // The same borrowed geometry is overwritten when the second animal is read.
  const p = { pos: { y: 100 }, radius: 2 };
  function read(b) {
    p.pos.x = b.x;
    return { massPoints: [p] };
  }
  function paint(row, age = 0, zoom = .6) {
    const drawn = [];
    wideStrikes(world, biteLights(row.last+age, flow({ ...row, fang: 0, target: 0 })), zoom, read,
      (...args) => drawn.push(args));
    return drawn;
  }
  const block = paint(hit);
  assert.equal(block.length, 2);
  assert.deepEqual(block.map(c => c[4]), [lightColors[FANG], lightColors[DEFENSE]]);
  assert.ok(block.every(([x,y,r]) => x === 600 && y === 100 && r < 10));
  assert.deepEqual(paint(bite).map(c => c[4]), [lightColors[INTAKE], lightColors[LOSS]]);
  assert.deepEqual(paint(bite, 12), []);
  assert.deepEqual(paint(bite, 0, 1.25), []);
  living.get(490).x = 300;
  assert.deepEqual(paint(hit), []);
  living.delete(490);
  assert.deepEqual(paint(hit), []);
});
