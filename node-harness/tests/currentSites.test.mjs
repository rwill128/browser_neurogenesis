import test from 'node:test';
import assert from 'node:assert/strict';
import { eddies, shelters, nextCurrentSite } from '../../sim-server/public/observatory/currentSites.mjs';
import { wrapDelta } from '../../sim-server/public/full-sim/js/engine/topology.mjs';

const side = 24;
const coord = n => 25*n;
function find(bearing) {
  return eddies({
    side, x: coord, y: coord, dx: 25, dy: 25,
    flow(i,j) {
      const a = bearing(wrapDelta(i,side), wrapDelta(j,side));
      return a == null ? 0 : 128 | (Math.round(a * 16 / Math.PI) & 31);
    },
  });
}

test('eddy search accepts both spins across the seam and rejects still water, a jet, shear and inflow', () => {
  for (const spin of [-1,1]) {
    const turning = find((x,y) => Math.atan2(y,x) + spin*Math.PI/2);
    assert.ok(turning.some(p => p.x === 0 && p.y === 0));
  }
  for (const field of [() => null, () => 0, (_,y) => y < 0 ? 0 : Math.PI, (x,y) => Math.atan2(-y,-x)])
    assert.deepEqual(find(field), []);
});

test('shelter requires a speed contrast in free water beside fixed rock, including across an edge', () => {
  const size = 128, width = 640, height = 640;
  const field = new Uint8ClampedArray(size*size*4).fill(60);
  const rock = { x: 634, y: 300, radius: 16, fixed: true };
  const world = { width, height, fluid: { size }, rocks: [rock], population: [], textures: { field } };
  assert.deepEqual(shelters(world), []);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
    if (Math.hypot(5*x-29,5*y-300) < 18) field[4*(y*size+x)+3] = 7;
  const p = nextCurrentSite(world, shelters(world), []);
  assert.equal(p.x, 29);
  assert.equal(p.y, 300);
  rock.fixed = false;
  assert.deepEqual(shelters(world), []);
});

test('visits favor occupied features, skip solid centers, cycle and forget stale readings', () => {
  const world = { width: 1200, height: 880, population: [{ getAveragePosition: () => ({x:1195,y:410}) }],
    rocks: [{ x: 1190, y: 390, fixed: true, radius: 18 }] };
  const life = { x: 40, y: 410, score: 2 }, bare = { x: 520, y: 20, score: 4 };
  const candidates = [bare, { x: 0, y: 390, score: 8 }, life];
  const history = [];
  for (const p of [life,bare,life]) assert.equal(nextCurrentSite(world,candidates,history), p);
  assert.equal(nextCurrentSite(world,[],history), undefined);
});
