import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { copyPath, extendPath, startPath, validPath, validPathData } from '../../sim-server/public/observatory/lifePath.mjs';
import { pathDrawing, pathSites, trailInterval } from '../../sim-server/public/observatory/lifePathView.mjs';
import { trailSamples } from '../../sim-server/public/observatory/energyTrail.mjs';
import { inspectExpenses } from '../../sim-server/public/observatory/metabolismView.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const make = rules => createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules, gpu: false });

test('retained income stays aligned with the center route through repeated thinning and a seam', async t => {
  const w = await make(130);
  t.after(() => w.dispose());
  const b = w.population[0], pos = { x: w.width - 5, y: 4 };
  const p = b.observation.path = startPath(b, pos, w);
  const born = b.creatureEnergy;
  for (let age = 1; age <= 10000; age++) {
    w.tick = b.absoluteAgeTicks = age;
    pos.x = (pos.x + 1) % w.width;
    b.energyGainedFromEating += 3;
    b.observation.seedIntake = age * .25;
    b.energyCostFromBaseNodes += .5;
    b.energyCostFromJetNodes += 1;
    b.energyCostFromActuationEvents += .5; // split of the same charge
    b.energyTransferredToOffspring = 17 * Math.floor(age / 127);
    extendPath(p, pos, age, w, b);
    if (age === 12 || age % 97 === 0 || age === 10000) {
      assert.ok(validPath(b, w));
      const view = copyPath(p, b), rows = trailSamples(view);
      assert.ok(validPathData(view, w, age, null));
      assert.ok(rows.length <= 65);
      assert.equal(rows.at(-1).age, age);
      for (const r of rows) {
        assert.equal(r.reserve, born);
        assert.equal(r.loose, 2.75 * r.age);
        assert.equal(r.seeds, r.age / 4);
        assert.equal(r.motion, r.age);
        assert.equal(r.upkeep, r.age * 1.5);
        assert.equal(r.length, r.age);
        assert.equal(r.transfer, 17 * Math.floor(r.age / 127));
        assert.equal(r.x, (w.width - 5 + r.age) % w.width);
      }
      if (age === 12) {
        const camera = { view: { x: w.width/2, y: w.height/2, w: w.width, h: w.height, z: 1 }, screenPos: q => q };
        const drawing = pathDrawing(w, camera, pathSites(view), view, (_boxes,_p,text) => text, 9);
        assert.match(drawing, /Age 0–12/);
        const selected = drawing.split('<path ').find(line => line.includes('#ffcf65'));
        assert.ok(selected.includes('M595.00 4.00L600.00 4.00'));
        assert.ok(selected.includes('M0.00 4.00L7.00 4.00'));
        assert.ok(!selected.includes('M595.00 4.00L7.00 4.00'));
      }
    }
  }
  assert.equal(p.stride, 192);
  assert.deepEqual(trailInterval(p, 209), { start: 192, end: 384 });
  assert.deepEqual(trailInterval(p, 10300), { start: 9984, end: 10000 });
  assert.deepEqual(trailInterval(p, null), { start: 9984, end: 10000 });
});

test('real controls, checkpoint, selected packets and backwards film seeks retain one measured tail', async t => {
  const w = await make(130), old = await make(129);
  t.after(() => { w.dispose(); old.dispose(); });
  const dir = await mkdtemp(join(tmpdir(), 'ng-energy-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const file = join(dir,'sample.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  const id = w.population[0].id, frames = [];
  const observed = b => trailSamples(copyPath(b.observation.path, b));
  for (const tick of [0, 11, 12, 13]) {
    while (w.tick < tick) { w.step(); old.step(); }
    const b = w.living.get(id);
    const rows = observed(b);
    assert.equal(rows.at(-1).age, tick);
    assert.equal(rows.at(-1).reserve, b.creatureEnergy);
    assert.equal(rows.at(-1).upkeep, Object.values(inspectExpenses(b,w.rules)).reduce((n,x)=>n+x,0));
    assert.equal(rows.at(-1).length, b.observation.path.length);
    assert.deepEqual(w.population.map(x=>x.creatureEnergy),old.population.map(x=>x.creatureEnergy));
    assert.equal(w.living.get(id).observation.path.energy.length, 10 * (1 + Math.floor(tick / 12)));
    const v = unpackDisplay(packView(w,id).packet);
    assert.deepEqual(trailSamples(v.development.path), rows);
    frames.push(v.development.path);
    await writer.capture(w);
  }
  assert.equal(trailSamples(unpackDisplay(packView(old,id).packet).development.path), null);
  await writer.finish();
  const film = await openReview(new Blob([await readFile(file)]));
  for (const i of [3,0,2,1,3]) {
    const f = await film.frame(i);
    const detail = await f.detail(id);
    assert.deepEqual(detail.development.path, frames[i]);
  }
  const clone = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => clone.dispose());
  assert.equal(await digest(w), await digest(clone));
  for (let i=0;i<25;i++) { w.step(); clone.step(); }
  assert.equal(await digest(w), await digest(clone));
  const body = w.living.get(id), p = body.observation.path;
  const saved = p.energy;
  for (const alter of [
    q=>q.pop(), q=>q.push(1), q=>q[0]=Infinity, q=>q[1]=0,
    q=>q[3]=1e6, q=>q[7]=1e6, q=>q[9]=1, q=>q[14]=-1, q=>q[12]=1e10,
  ]) {
    p.energy = saved.slice(); alter(p.energy);
    assert.equal(validPath(body,w),false);
  }
  delete p.energy;
  await assert.rejects(loadFrames(checkpointFrames(w), undefined, { gpu: false }));
  old.living.get(id).observation.path.energy = saved;
  assert.equal(validPath(old.living.get(id), old), false);
});
