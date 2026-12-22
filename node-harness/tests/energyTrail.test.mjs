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
import { energyTrailPanel } from '../../sim-server/public/observatory/energyTrailView.mjs';

const make = rules => createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules, gpu: false });

test('capacity loss and all-partner payments thin with the path and close only once per interval', async t => {
  const w = await make(160);
  t.after(() => w.dispose());
  const b = w.population[0], p = b.observation.path, pos = b.getAveragePosition();
  const h = b.observation.gripHistory = { sent:0, received:0, cost:0 };
  const born = b.creatureEnergy;
  for (let age = 1; age <= 3101; age++) {
    w.tick = b.absoluteAgeTicks = age;
    if (age > 24) {
      b.energyGainedFromPhotosynthesis += 4;
      w.state.spatialGrid.observeLightLoss(b, 1);
      b.energyCostFromBaseNodes += 1;
      h.sent += 3;
      h.received += 1;
      h.cost += .25; // part of the charge above
    }
    extendPath(p, pos, age, w, b);
    if (age < 36) assert.deepEqual(p.balance, []);
    if (age > 36 && age % 97 && age !== 3101) continue;
    assert.ok(validPath(b, w));
    const view = copyPath(p, b);
    assert.ok(validPathData(view, w, age, null));
    assert.notEqual(view.balance, p.balance);
    const rows = trailSamples(view);
    for (const r of rows) {
      const n = Math.max(0,r.age-24);
      assert.deepEqual([r.reserve,r.sent,r.received,r.lost,r.washing], [born,3*n,n,n,n*.25]);
    }
  }
  const view = copyPath(p,b);
  const html = energyTrailPanel(view, 192);
  assert.match(html, /Light lost at capacity<\/dt><dd>−96.00/);
  assert.match(html, /Sent through pores<\/dt><dd>−288.0/);
  assert.match(html, /Cleaning · in upkeep<\/dt><dd>24.00/);
  assert.match(html, /Other reserve changes<\/dt><dd>0</);
  assert.match(html, /data-trail-peak="sent" data-trail-age="192"/);
  assert.equal(validPathData(view, { ...w, rules:159 }, w.tick, null), false);
  for (const alter of [
    q => q.balance.pop(), q => q.balance[0]=1, q => q.balance[5]=NaN, q => q.balance[10]=-1,
    q => q.balance[4]=289, q => q.balance[7]=73, q => q.lostLight++, q => delete q.balance,
  ]) {
    const q = structuredClone(view); alter(q);
    assert.equal(trailSamples(q),null);
    assert.equal(validPathData(q,w,w.tick,null),false);
  }
  h.sent = 1;
  assert.equal(validPath(b,w),false);
});

test('solar loss is measured after upkeep and cannot include existing excess', async t => {
  const w = await make(160);
  t.after(() => w.dispose());
  const grid = w.state.spatialGrid, count = grid.observeLightLoss;
  let clipped = 0, preexisting = 0;
  grid.observeLightLoss = (b, lost) => {
    const excess = b.creatureEnergy - b.currentMaxEnergy;
    assert.equal(lost, Math.min(b.energyGainedFromPhotosynthesisThisTick, excess));
    if (excess > lost) preexisting++;
    else clipped++;
    count(b, lost);
  };
  w.state.lightField.fill(1);
  for (const b of w.population) b.creatureEnergy = b.currentMaxEnergy;
  w.step();
  for (const b of w.population) b.creatureEnergy = b.currentMaxEnergy + 10;
  w.step();
  assert.ok(clipped > 0 && preexisting > 0);
});

test('R160 loss and payment readings survive checkpoints, worker views and backward recording seeks', async t => {
  const w = await make(160), old = await make(159);
  t.after(() => { w.dispose(); old.dispose(); });
  const dir = await mkdtemp(join(tmpdir(), 'ng-balance-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const file = join(dir,'sample.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  for (const v of [w,old]) {
    v.state.lightField.fill(1);
    for (const b of v.population) b.creatureEnergy = b.currentMaxEnergy;
  }
  const frames = [];
  let id;
  for (const tick of [1,12,13,24]) {
    while (w.tick < tick) { w.step(); old.step(); }
    assert.deepEqual(w.population.map(b=>b.creatureEnergy),old.population.map(b=>b.creatureEnergy));
    id ??= w.population.find(b=>b.observation.path.lostLight > 0).id;
    const live = w.living.get(id);
    const view = unpackDisplay(packView(w,id).packet).development.path;
    assert.deepEqual(view,copyPath(live.observation.path,live));
    assert.ok(trailSamples(view).at(-1).lost > 0);
    assert.equal('lost' in trailSamples(copyPath(old.living.get(id).observation.path,old.living.get(id))).at(-1),false);
    frames.push(view);
    await writer.capture(w);
  }
  await writer.finish();
  const film = await openReview(new Blob([await readFile(file)]));
  for (const i of [3,0,2,1,3]) {
    const detail = await (await film.frame(i)).detail(id);
    assert.deepEqual(detail.development.path, frames[i]);
  }
  const clone = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => clone.dispose());
  assert.equal(await digest(w),await digest(clone));
  for (let i=0;i<25;i++) { w.step(); clone.step(); }
  assert.equal(await digest(w),await digest(clone));
});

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
