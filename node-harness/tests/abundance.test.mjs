import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abundance,
  abundanceOverview,
  leadingSource,
  nearestGrip,
  matchesAbundance,
  paintAbundance,
  sampleAbundance,
  shades,
  sparseMembers,
} from '../../sim-server/public/observatory/abundance.mjs';
import { CURRENT_RULES } from '../../sim-server/public/observatory/dimensions.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

const animal = (x, y, light = 0, food = 0, prey = 0) =>
  Object.freeze({
    getAveragePosition: () => ({ x, y }),
    energyGainedFromPhotosynthesis: light,
    energyGainedFromEating: food,
    energyGainedFromPredation: prey,
  });
const worldOf = (...population) => ({ width: 600, height: 440, tick: 1, population });

test('grip channels count actual participants once across a seam and preserve the diet raster',()=>{
  const a={id:0,...animal(598,0,20)},b={id:9,...animal(5,0,0,5)},c={id:42,...animal(40,10)};
  const w={...worldOf(a,b,c),rules:CURRENT_RULES,living:new Map([a,b,c].map(x=>[x.id,x])),
    clasps:[
      {a:0,b:9,flow:3,scrubA:0,scrubB:.02},
      {a:42,b:0,flow:-2,scrubA:.1,scrubB:0},
      {a:42,b:9,flow:0,scrubA:.01,scrubB:0},
    ]};
  const diet=abundance(w);
  assert.deepEqual([...sampleAbundance(w,0,0,7).totals],[3,3,1,2]);
  assert.deepEqual(abundance(w,4).totals,[3,3,1,2]);
  assert.deepEqual(abundance(w).totals,[3,1,1,0]);
  assert.equal(abundance(w),diet);
  assert.deepEqual(sparseMembers(w,6),[598,0]);
  assert.deepEqual(sparseMembers(w,7),[598,0,5,0]);
  assert(matchesAbundance(w,b,7)&&!matchesAbundance(w,b,6)&&matchesAbundance(w,b,2));
  assert.deepEqual(nearestGrip(w,{x:0,y:0},7),{body:a,partner:9});
  assert.deepEqual(nearestGrip(w,{x:5,y:0},7),{body:b,partner:42});
  assert.equal(nearestGrip(w,{x:5,y:0},4),undefined);
  w.clasps=[{a:9,b:42,flow:0,forward:9,cleanA:50,cleanB:1,scrubA:0,scrubB:0}];
  w.tick++;
  assert.deepEqual(abundance(w,6).totals,[3,2,0,0]);
  assert.deepEqual(sparseMembers(w,7),[]);
  assert.equal(nearestGrip(w,{x:0,y:0},6),undefined);
  assert.deepEqual(nearestGrip(w,{x:0,y:0},5),{body:b,partner:42});
  const field=abundance(w,7),pixels=new Uint8ClampedArray(field.pixels.length);
  paintAbundance(field,7,pixels);
  assert(pixels[0]>pixels[4*(5*field.width+7)]);
  w.version=3;
  w.clasps=undefined;
  assert.deepEqual(abundance(w,7).totals,[3,0,0,0]);
});

test('abundance counts exact center positions once, retaining unfed and rare diets', () => {
  const w = worldOf(
    animal(0, 0),
    animal(100, 100, 1, 1, 1),
    animal(199.999, 126, 0, 2, 2),
    animal(200, 140, 0, 0, 2),
    animal(200, 200, 0, 1, 2),
    animal(600, 440, 4),
    animal(NaN, 0),
    animal(-2, 3),
  );
  assert.deepEqual(w.population.slice(0, 5).map(leadingSource), [0, 1, 2, 3, 3]);
  for (const [x, y] of [
    [0, 0],
    [90, 30],
    [119.99, 119.99],
  ]) {
    const sample = sampleAbundance(w, x, y);
    assert.deepEqual([sample.x, sample.y, ...sample.totals], [0, 0, 3, 1, 1, 0]);
  }
  assert.deepEqual([...sampleAbundance(w, 120, 120).totals], [4, 1, 1, 2]);
  const corner = sampleAbundance(w, 600, 440);
  assert.deepEqual([corner.x, corner.y, ...corner.totals], [400, 240, 1, 1, 0, 0]);
  assert.equal(sampleAbundance(w, 0, 441), undefined);
  assert.deepEqual(sparseMembers(w, 3), [200, 140, 200, 200]);
  const map = abundance(w);
  const points = sparseMembers(w, 3);
  assert.equal(points, sparseMembers(w, 3));
  w.tick++;
  w.population.push(animal(200, 200, 0, 1, 3), animal(200, 200, 0, 1, 3), animal(200, 200, 0, 1, 3));
  assert.equal(abundance(w), map);
  assert.deepEqual(sparseMembers(w, 3), []);
  assert.equal(sampleAbundance(w, 120, 120).totals[3], 5);
});

test('the exact counter survives saturation of the color scale and byte texture', () => {
  const w = worldOf(...Array.from({ length: 775 }, () => animal(3, 4, 0, 0, 1)));
  const map = abundance(w);
  assert.deepEqual([...sampleAbundance(w, 0, 0).totals], [775, 0, 0, 775]);
  assert.deepEqual([...map.pixels.slice(0, 4)], [255, 0, 0, 255]);
  const raster = new Uint8ClampedArray(map.pixels.length);
  const rgba = (hex) => [...Buffer.from(hex.slice(1), 'hex'), 255];
  paintAbundance(map, 3, raster);
  assert.deepEqual([...raster.slice(0, 4)], rgba(shades.at(-1)));
  assert.deepEqual([...raster.slice(-4)], rgba(shades[0]));
  paintAbundance(map, 1, raster);
  assert.deepEqual([...raster.slice(0, 4)], rgba(shades[0]));
});

for (const rules of new Set([85, CURRENT_RULES]))
test('every window agrees with a direct count through packet reuse and same-tick seeks, rules ' + rules, async (t) => {
  const w = await createBasin({ seed: 7319, gpu: false, rules });
  t.after(() => w.dispose());
  for (let tick = 0; tick < 10; tick++) w.step();
  const view = unpackView(packView(w).packet);
  // Independent reference in continuous coordinates. Avoid sharing the
  // raster's implementation of the two-bin halo or its bin calculation.
  function inWindow(value, origin, span) {
    if (rules < 86) {
      const lower = Math.min(span - 200, Math.max(0, origin));
      return value >= lower && value < lower + 200;
    }
    return ((value - origin) % span + span) % span < 200;
  }
  function compare(world) {
    const { width, height, counts } = abundance(world);
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const x = (i - 2) * 40;
        const y = (j - 2) * 40;
        const totals = [0, 0, 0, 0];
        for (const b of world.population) {
          const p = b.getAveragePosition();
          if (inWindow(p.x, x, world.width) && inWindow(p.y, y, world.height)) {
            totals[0]++;
            const source = leadingSource(b);
            if (source) totals[source]++;
          }
        }
        const start = 4 * (j * width + i);
        assert.deepEqual([...counts.slice(start, start + 4)], totals);
      }
  }
  compare(w);
  compare(view);
  const before = abundance(view).counts.slice();
  w.population[0].energyGainedFromPredation = 10000;
  unpackView(packView(w).packet, view);
  compare(view);
  assert.notDeepEqual(abundance(view).counts, before);
  assert.equal(abundanceOverview(w, { w: 1200, h: 880, z: 2 }), true);
  assert.equal(abundanceOverview(w, { w: 1200, h: 880, z: 3 }), false);
});
