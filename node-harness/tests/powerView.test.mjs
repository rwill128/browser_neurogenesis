import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { inspectFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { displayedPower, powerPanel } from '../../sim-server/public/observatory/powerView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function example(t) {
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'archipelago', rules: 150, controller: 'adaptive', gpu: false });
  t.after(() => w.dispose());
  const b = w.living.get(3);
  assert.equal(inspectFangs(b, w.rules).find(f => f.tip).cell, 2);
  const stock = b.creatureEnergy / b.massPoints.length;
  const fang = b.massPoints[1], swimmer = b.massPoints[3];
  for (const p of b.massPoints) p.localReserve = stock;
  fang.localReserve = 0;
  swimmer.localReserve = .44*stock;
  return { w, b, fang, swimmer, stock };
}

test('cell power uses current reserves even without bite history and keeps cyan separate', async t => {
  const { w, b, fang, swimmer, stock } = await example(t);
  const fangs = () => inspectFangs(b, w.rules);
  const caption = () => fangPanel(b, fangs(), w.rules, (name, value) => name + ' ' + value);
  const { html, summary } = powerPanel(w, b);
  assert.equal(summary, 'Fang 2 inactive');
  assert.match(html, /Swimmer 4.*47%/);
  assert.doesNotMatch(html, /Fang 5/);
  assert.equal(visibleFang(b, fang, w.rules), undefined);
  assert.ok(visibleFang(b, fang, 149)?.tip > 0);
  assert.equal(displayedPower({ rules: 149 }, b), undefined);
  assert.match(caption(), /Cell 2 Low reserves/);
  assert.doesNotMatch(caption(), /cyan/);
  fang.dyeLoad = .9;
  assert.match(caption(), /Cell 2 Low reserves and cyan/);
  prepareTissuePower(b);
  fang.localReserve = stock;
  assert.equal(fang.localPower, 0);
  assert.match(caption(), /Cell 2 Disabled by cyan/);
  fang.dyeLoad = 0;
  assert.ok(visibleFang(b, fang, w.rules)?.tip > 0);
  assert.ok(fangs()[0].tip > 0);
  assert.equal(powerPanel(w, b).summary, 'Swimmer 4 · 47%');
  swimmer.localReserve = stock;
  assert.equal(powerPanel(w, b), '');
});

test('sparse readings survive transfer, proxy reuse and seeking a real recording', async t => {
  const { w, b, fang, swimmer, stock } = await example(t);
  const levels = displayedPower(w, b);
  const dir = await mkdtemp(join(tmpdir(), 'power-view-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'power.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  function check(view, impaired, lazy = false) {
    const body = view.living.get(b.id);
    assert.deepEqual(displayedPower(view, body), impaired ? levels : undefined);
    const shape = makeShapeReader()(body);
    assert.equal(!!visibleFang(shape, shape.massPoints[1], view.rules), !impaired);
    if (lazy) assert.ok(!body.shape);
    assert.equal(powerPanel(view, body)?.summary, impaired ? 'Fang 2 inactive' : undefined);
  }
  const { packet, transfer } = packView(w, b.id);
  assert.equal(packet.powerRows.length, 1);
  const [row] = packet.powerRows;
  assert.deepEqual(row.slice(1), [1, 0, 3, levels[3]]);
  for (const powerRows of [[], [[-1, 0, 0]], [row, row], [[row[0], 1, 0, 1, .4]],
    [[row[0], b.massPoints.length, 0]], [[row[0], 1, NaN]], [[row[0], 1, 1]]])
    assert.throws(() => unpackRecording({ ...packet, powerRows }), /power/);
  check(unpackRecording(packet), true, true);
  const display = unpackDisplay(structuredClone(packet, { transfer }));
  check(display, true);
  assert.equal(display.development.fangs[0].depleted, true);
  await writer.capture(w);
  w.step();
  for (const p of b.massPoints) p.localReserve = stock;
  assert.ok(fang.localPower === 0 && swimmer.localPower < 1);
  const restored = packView(w, b.id).packet;
  assert.equal(restored.powerRows, undefined);
  check(unpackDisplay(restored, display), false);
  await writer.capture(w);
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(file)]));
  for (const i of [0, 1, 0]) check((await movie.frame(i)).view, i === 0, true);
});
