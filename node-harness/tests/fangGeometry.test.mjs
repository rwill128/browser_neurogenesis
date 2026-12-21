import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { POINT, makeShapeReader, readPoint } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { packFang, validFangScalar, visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { inspectFangs } from '../../sim-server/public/observatory/fangView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording, validateReviewGeometry } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('a live projection follows its supports and disappears with loss of activity', () => {
  const p = { pos: { x: 0, y: 0 }, radius: 2, nodeType: 0,
    predatorRadiusGene: config.PREDATOR_RADIUS_GENE_MAX / 2 };
  const a = { pos: { x: -4, y: 0 } }, b = { pos: { x: 4, y: 0 } };
  const shape = { massPoints: [p, a, b], springs: [{ p1: p, p2: a }], _sanitizePredatorRadiusGene: v => v };
  const first = visibleFang(shape, p, 149);
  assert.equal(first.tip, .98);
  assert.equal(first.length + first.tip, 4.4);
  assert.equal(first.ux, 1);
  shape.springs.push({ p1: b, p2: p });
  assert.equal(visibleFang(shape, p, 149), undefined);
  b.pos.y = 4;
  const shifted = visibleFang(shape, p, 149);
  assert.ok(shifted.length < first.length && shifted.uy < 0);
  shape.springs[1].detached = true;
  assert.deepEqual(visibleFang(shape, p, 149), first);
  p.dyeLoad = .8;
  assert.equal(visibleFang(shape, p, 149), undefined);
  assert.deepEqual(visibleFang(shape, p, 148), first);
  const view = { pos: {} };
  readPoint(view, 0, 0, 2, 0, 2, packFang(shape, p, 149));
  assert.equal(view.fangStrength, 0);
  assert.equal(view.currentExertionLevel, 0);
  assert.equal(view.feedingContact, true);
  p.dyeLoad = .79;
  assert.deepEqual(visibleFang(shape, p, 149), first);
  assert.equal(visibleFang(shape, p, 108), undefined);
  p.detached = true;
  assert.equal(visibleFang(shape, p, 149), undefined);
});

test('legacy exertion, unmeasured width and role changes in recycled shapes cannot invent a projection', () => {
  const p = { pos: {} };
  const sample = (type, value) => readPoint(p, 0, 0, 2, type * 4, 1, value);
  sample(0, -.4);
  assert.equal(p.fangStrength, .4);
  assert.equal(p.fedLastTick, true);
  assert.equal(p.feedingContact, true);
  sample(1, .2);
  assert.equal(p.fangStrength, undefined);
  assert.equal(p.currentExertionLevel, .2);
  for (const legacy of [0, .4, 1]) {
    sample(0, -.9);
    sample(0, legacy);
    assert.equal(p.fangStrength, undefined);
    assert.equal(p.currentExertionLevel, legacy);
    assert.equal(validFangScalar(legacy, 65), true);
  }
  assert.equal(validFangScalar(-.1, 108), false);
  assert.equal(validFangScalar(-2, 148), false);
  assert.equal(validFangScalar(-2, 149), true);
  assert.equal(validFangScalar(-1, 109), true);
  for (const bad of [NaN, -Infinity, 1.01, -1.01, -3]) assert.equal(validFangScalar(bad, 149), false);
});

test('unselected teeth on borrowed film shapes and in live packets agree with the solver pose', async t => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules: 149, controller: 'adaptive' });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'fang-geometry-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'poses.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  const expected = [];
  function verify(view, rows) {
    const read = makeShapeReader();
    let count = 0;
    for (const [id, fangs] of rows) {
      const shape = read(view.living.get(id));
      for (const fang of fangs ?? []) {
        const tip = visibleFang(shape, shape.massPoints[fang.cell - 1], view.rules);
        if (!fang.tip) assert.equal(tip, undefined);
        else {
          count++;
          assert.ok(Math.abs(tip.tip - fang.tip) < .00001);
          // The display links use Float32 world coordinates.
          assert.ok(Math.hypot(tip.ux * tip.length - fang.dx, tip.uy * tip.length - fang.dy) < .005);
        }
      }
    }
    assert.ok(count > 1);
  }
  let live;
  for (let i = 0; i < 2; i++) {
    if (i) for (let j = 0; j < 6; j++) w.step();
    const before = await digest(w);
    const rows = w.population.map(b => [b.id, inspectFangs(b, w.rules)]);
    expected.push(rows);
    const { packet } = packView(w);
    validateReviewGeometry(packet);
    live = unpackDisplay(packet, live);
    verify(live, rows);
    const replay = unpackRecording(packet);
    verify(replay, rows);
    assert.ok(replay.population.every(b => !b.shape));
    await writer.capture(w);
    assert.equal(await digest(w), before);
    const [id, [tooth]] = rows.find(([, fangs]) => fangs?.length);
    const body = replay.living.get(id);
    body.source.points[body.pointOffset + (tooth.cell - 1) * POINT + 5] = -3;
    assert.throws(() => validateReviewGeometry(packet), /Invalid cell/);
  }
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(file)]));
  for (const i of [1, 0, 1]) verify((await movie.frame(i)).view, expected[i]);
});
