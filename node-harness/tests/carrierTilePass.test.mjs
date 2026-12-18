import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';

const settings = {
  ...config, FLUID_GRID_SIZE_CONTROL: 37, WORLD_WIDTH: 111, WORLD_HEIGHT: 74,
  FLUID_ACTIVE_TILE_SIZE_CELLS: 8, FLUID_ACTIVE_TILE_TTL_STEPS: 3,
};
const field = () => createFlow(settings, { gpu: false });

function reference(tracker, gx, gy) {
  const cell = v => Math.floor(Math.max(0, Math.min(this.size - 1, Math.floor(v))) / this.activeTileSize);
  const tx = cell(gx), ty = cell(gy), h = this.activeTileHalo;
  for (let y = -h; y <= h; y++)
    for (let x = -h; x <= h; x++) this._markTileByCoord(tracker, tx + x, ty + y);
}

test('clipped tile marks preserve first activation, edge duplicates, expiry and wake-up order', async () => {
  const a = await field(), b = await field();
  a._markTileAroundCell = reference;
  const marks = [[0, 0], [8, 3], [7.999, 13], [-100, 20], [36, 36], [60, 30], [0, 0],
    [NaN, 5], [41, -Infinity], [8, Infinity], [7, 9], [0, 23], [0, 0]];
  for (const halo of [0, 1, 3, 1.5, 7]) {
    for (const f of [a, b]) {
      f.activeTileHalo = halo;
      for (const [x, y] of marks) {
        f.markCarrierCell(x, y);
        f.markMomentumCell(y, x);
      }
    }
    for (let i = 0; i < 5; i++) {
      assert.deepEqual(a.carrierTiles, b.carrierTiles);
      assert.deepEqual(a.momentumTiles, b.momentumTiles);
      a._finalizeActiveTileTelemetry();
      b._finalizeActiveTileTelemetry();
      assert.deepEqual(a.lastActiveTileTelemetry, b.lastActiveTileTelemetry);
    }
  }
});

test('a fresh placement index replaces only valid center reads, in the same body order', async () => {
  const a = await field(), b = await field();
  let calls = 0;
  const point = (x, y, isUnstable = false) => ({
    massPoints: [], isUnstable, getAveragePosition() { calls++; return { x, y }; },
  });
  const bodies = [point(111, 74), point(24, 0), point(20, 45, true), point(NaN, 24),
    point(33.5, 18), point(-50, 200), point(0, 0), point(85, -3)];
  const centers = buildReproductionIndex(bodies, bodies, settings);
  calls = 0;
  b.seedCarrierTilesFromBodies(bodies, centers);
  assert.equal(calls, 1); // The NaN center was omitted from the placement buckets.
  a.seedCarrierTilesFromBodies(bodies);
  assert.deepEqual(a.carrierTiles, b.carrierTiles);
  calls = 0;
  b.seedCarrierTilesFromBodies(bodies.slice().reverse(), centers);
  assert.equal(calls, bodies.length - 1);
});
