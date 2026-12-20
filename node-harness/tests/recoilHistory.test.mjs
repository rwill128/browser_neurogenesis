import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { inspectRecoil, startRecoilHistory, stopRecoilHistory } from '../../sim-server/public/observatory/recoilHistory.mjs';

function fixture() {
  const spatialGrid = {}, state = { spatialGrid, simulationStep: 40 };
  const world = { state, rules: 113, get tick() { return state.simulationStep; } };
  const body = { spatialGrid, massPoints: [{}, {}] };
  return { world, body, state, grid: spatialGrid };
}

test('recoil uses net translation each tick, fills idle gaps and drops old samples after 60 ticks', () => {
  const { world, body, state, grid } = fixture();
  assert.equal(startRecoilHistory(world), true);
  const push = (i, x, y) => grid.observeRecoil(body, body.massPoints[i], x, y, -8, 0, 0, 0.5, 0.125);
  push(0, 2, 0); // The boundary tick was already in progress when observation began.
  assert.equal(inspectRecoil(body), undefined);
  state.simulationStep = 44;
  assert.equal(inspectRecoil(body), undefined);
  push(0, 6, 0);
  assert.equal(startRecoilHistory(world), true);
  push(1, -6, 8);
  const first = inspectRecoil(body);
  assert.deepEqual(first, { tick: 44, pushes: [
    { cell: 1, x: 3, y: 0, turn: -1 }, { cell: 2, x: -3, y: 4, turn: -1 },
  ], speeds: [4] });
  state.simulationStep = 46;
  assert.deepEqual(inspectRecoil(body), { tick: 46, pushes: [], speeds: [4, 0, 0] });
  push(1, 6, 8);
  assert.deepEqual(inspectRecoil(body).speeds, [4, 0, 5]);
  assert.equal(first.pushes[0].y, 0, 'earlier inspections do not alias reused push slots');
  state.simulationStep = 104;
  assert.deepEqual(inspectRecoil(body).speeds, [0, 5, ...Array(58).fill(0)]);
  state.simulationStep = 226;
  push(0, 0, 2);
  assert.deepEqual(inspectRecoil(body).speeds, [...Array(59).fill(0), 1]);
  stopRecoilHistory(world);
  assert.equal(inspectRecoil(body), undefined);
  assert.equal('observeRecoil' in grid, false);
  assert.equal(startRecoilHistory(world), true);
  assert.equal(inspectRecoil(body), undefined);
  stopRecoilHistory(world);
});

test('old worlds and competing stroke observers are untouched on attach and detach', () => {
  const { world, grid } = fixture();
  assert.equal(startRecoilHistory({ ...world, rules: 112 }), false);
  assert.equal('observeRecoil' in grid, false);
  const other = () => {};
  grid.observeRecoil = other;
  assert.equal(startRecoilHistory(world), false);
  stopRecoilHistory(world);
  assert.equal(grid.observeRecoil, other);
  delete grid.observeRecoil;
  assert.equal(startRecoilHistory(world), true);
  Object.defineProperty(grid, 'observeRecoil', { value: other });
  assert.equal(startRecoilHistory(world), false);
  stopRecoilHistory(world);
  assert.equal(grid.observeRecoil, other);
});

const basin = () => createBasin({ seed: 15, rules: 113, scale: 1, gpu: false, habitat: 'basin' });

test('real two-motor recoil survives worker transfer and recording seeks without changing the checkpoint', async t => {
  const id = 15, expected = [];
  const control = await basin();
  let end;
  try {
    // Independent of the history observer, derive velocity and spin from the
    // water impulse and the mobile tissue at discharge, before integration.
    control.state.spatialGrid.observeRecoil = (body, point, x, y, angular, cx, cy) => {
      if (body.id !== id) return;
      let mass = 0, inertia = 0;
      for (const p of body.massPoints) if (!p.isFixed && p.invMass > 0) {
        mass += p.mass;
        inertia += p.mass * ((p.pos.x - cx) ** 2 + (p.pos.y - cy) ** 2);
      }
      expected.push({ cell: body.massPoints.indexOf(point) + 1, x: x * (1 / mass), y: y * (1 / mass),
        turn: angular * (1 / inertia) });
    };
    control.step();
    delete control.state.spatialGrid.observeRecoil;
    assert.deepEqual(expected.map(p => p.cell), [9, 15]);
    control.step();
    end = await digest(control);
  } finally { control.dispose(); }

  const w = await basin();
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'recoil-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'recoil.ngv');
  const writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const b = w.living.get(id);
  packView(w);
  assert.equal(typeof w.state.spatialGrid.observeRecoil, 'function');
  assert.equal(inspectRecoil(b), undefined);
  await writer.capture(w);
  w.step();
  const d = inspectView(w, id).development;
  assert.ok(d.bodyMap);
  assert.deepEqual(d.recoil.pushes, expected);
  const [a, c] = expected;
  assert.deepEqual(d.recoil.speeds, [Math.sqrt((a.x + c.x) ** 2 + (a.y + c.y) ** 2)]);
  const { packet, transfer } = packView(w, id);
  const view = unpackDisplay(structuredClone(packet, { transfer }));
  assert.deepEqual(view.development.recoil, d.recoil);
  await writer.capture(w);
  w.step();
  const next = inspectRecoil(b);
  assert.equal(next.speeds.length, 2);
  assert.equal(next.pushes.length, 1);
  await writer.capture(w);
  await writer.finish();
  assert.equal(await digest(w), end);

  const nd = b.brain.brainNode.neuronData, saved = nd.rawOutputs;
  try {
    nd.rawOutputs = undefined; // Layout has changed but no fresh map is available yet.
    assert.equal(inspectView(w, id).development.recoil, undefined);
  } finally { nd.rawOutputs = saved; }
  const film = await openReview(new Blob([await readFile(path)]));
  const samples = [undefined, d.recoil, next];
  for (const i of [1, 2, 0, 1]) {
    const { view, detail } = await film.frame(i);
    applyViewDetail(view, await detail(id));
    assert.deepEqual(view.development.recoil, samples[i]);
  }
});
