import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { RESERVOIR_RULES, reserveDye, ruptureDye } from '../../sim-server/public/full-sim/js/engine/reservoir.mjs';
import { readReservoirs, reservoirsFor } from '../../sim-server/public/observatory/reservoirView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const basin = rules => createBasin({ rules, scale: 1, seed: 1351, habitat: 'basin', controller: 'adaptive', gpu: false });

test('a reservoir shows stored pigment, rupture and paid repair in display and random-access review', async t => {
  const w = await basin(RESERVOIR_RULES);
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-reservoir-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'glands.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const first = packView(w).packet;
  assert.equal(first.reservoirs, undefined);
  w.step();
  const [id, i] = packView(w).packet.reservoirs;
  const b = w.living.get(id), p = b.massPoints[i];
  const read = world => reservoirsFor(world, world.living.get(id))?.[i];
  const display = unpackDisplay(first);
  const states = [];
  async function capture() {
    const packet = packView(w).packet;
    const review = unpackRecording(packet);
    unpackDisplay(packet, display);
    states.push(read(w));
    assert.deepEqual(read(display), states.at(-1));
    assert.deepEqual(read(review), states.at(-1));
    assert.ok(!review.living.get(id).shape);
    await writer.capture(w);
  }
  reserveDye(b, p, 1e6);
  const stored = p.dyeBlend.map(v => Math.round(v)/255);
  p.dyeColor = [255, 0, 0];
  await capture();
  assert.deepEqual(states[0], { fill: 1, torn: 0, rgb: stored });
  w.step();
  const release = ruptureDye({}, {}, b, p, { nx: 1, ny: 0, width: 1, cutWork: 1 }, w.fluid);
  assert.ok(release > 0);
  await capture();
  assert.deepEqual(states[1], { fill: 0, torn: 1, rgb: stored });
  w.step();
  reserveDye(b, p, p.dyeRepair * .5);
  await capture();
  assert.equal(states[2].fill, 0);
  assert.ok(states[2].torn > 0 && states[2].torn <= .51);
  w.step();
  reserveDye(b, p, 1e6);
  await capture();
  assert.equal(states[3].torn, 0);
  assert.equal(states[3].fill, 1);
  await writer.finish();
  const file = await openReview(new Blob([await readFile(path)]));
  for (const k of [3, 1, 2, 0]) assert.deepEqual(read((await file.frame(k)).view), states[k]);
  unpackDisplay(first, display);
  assert.equal(display.reservoirs, undefined);
});

test('sparse gland data rejects invented tissues, impossible stocks, duplicates and legacy frames', async t => {
  const w = await basin(RESERVOIR_RULES - 1);
  t.after(() => w.dispose());
  w.step();
  const packet = packView(w).packet;
  assert.equal(packet.reservoirs, undefined);
  const view = unpackRecording(packet);
  assert.equal(view.reservoirs, undefined);
  const row = [2, 5, 0x112233, 0xff00];
  assert.throws(() => readReservoirs(row, view, 1), /dye reservoir/);
  const current = { ...view, rules: RESERVOIR_RULES };
  assert.equal(readReservoirs(row, current, 1).get(2)[5].fill, 1);
  for (const data of [[], [...row, ...row], row.slice(1), row.with(0, -1), row.with(1, 1000),
    row.with(1, 0), row.with(2, NaN), row.with(2, 0x1000000), row.with(3, 0), row.with(3, 0xf030)])
    assert.throws(() => readReservoirs(data, current, 2), /dye reservoir/);
});
