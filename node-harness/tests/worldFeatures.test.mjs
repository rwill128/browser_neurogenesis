import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseOptions } from '../../scripts/run-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { browserLaunch, writeBrowserLaunch } from '../../sim-server/public/observatory/browserLaunch.mjs';
import { featureRecord, launchFeatures, sameFeatures } from '../../sim-server/public/observatory/worldFeatures.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording, validateReviewGeometry } from '../../sim-server/public/observatory/viewPacket.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const defaults = {dyes:false, fieldOrgans:false, planKinds:['segmented','radial','bilateral']};
const args = ['--out','ignored','--ticks','1'];
const run = {seed:1467904446, habitat:'archipelago', scale:1, gpu:false, controller:'genetic'};

test('browser and background launches share defaults, canonical mixes and independent floor controls', () => {
  assert.deepEqual(featureRecord(parseOptions(args)), defaults);
  const params = new URLSearchParams('dyes=1&plans=free,segmented&floor=0&size=8');
  const settings = browserLaunch(params);
  assert.deepEqual(featureRecord(settings), {fieldOrgans:false, dyes:true, planKinds:['segmented','free']});
  assert.equal(settings.planFloorEnabled, false);
  const cli = parseOptions([...args,'--plans','free,segmented','--no-floor','--dyes']);
  assert.deepEqual(featureRecord(cli),featureRecord(settings));
  assert.equal(cli.planFloorEnabled,false);
  writeBrowserLaunch(params,settings);
  assert.deepEqual(browserLaunch(params),settings);
  writeBrowserLaunch(params,browserLaunch(new URLSearchParams()));
  assert.equal(params.toString(),'size=8');
  for (const bad of ['', 'abc', 'segmented,segmented','free,','radial,other']) {
    assert.throws(()=>launchFeatures(false,bad));
    assert.deepEqual(featureRecord(browserLaunch(new URLSearchParams({plans:bad}))),defaults);
  }
  for (const extra of [['--field-organs'],['--dyes'],['--plans','radial']])
    assert.throws(()=>parseOptions([...args,'--resume','existing.ngz',...extra]), /resume/);
});

test('saving, continuing, and playing back a worm-only world preserve the feature choices', async t => {
  const dir = await mkdtemp(join(tmpdir(),'feature-review-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path = join(dir,'worm.ngv');
  const w = await createBasin({...run,...launchFeatures(false,'segmented')});
  t.after(()=>w.dispose());
  for (let i=0;i<16;i++) w.step();
  const resumed = await loadFrames(checkpointFrames(w));
  t.after(()=>resumed.dispose());
  assert.equal(resumed.dyes,false);
  assert.equal(resumed.fluid.dyes,false);
  assert.deepEqual(resumed.planKinds,['segmented']);
  assert.ok(sameFeatures(w,resumed));
  resumed.step();
  const {packet} = packView(resumed);
  assert.equal(packet.counts.dyeLoad,undefined);
  for (const read of [unpackDisplay,unpackRecording]) {
    const view = read(packet);
    assert.deepEqual(view.planKinds,['segmented']);
    assert.equal(view.hasChemistry,false);
    assert.equal(view.hasAffinity,false);
    assert.equal(view.planFloor.counts.segmented,resumed.population.length);
    assert.equal(view.fieldOrgans,false);
    for (const bad of [{fieldOrgans:0},{dyes:1},{planKinds:['radial']},{planKinds:[]}])
      assert.throws(()=>read({...packet,meta:{...packet.meta,...bad}}));
  }
  const writer = await openReviewWriter(path);
  try {
    await writer.capture(resumed);
    await writer.finish();
  } finally {
    await writer.abort();
  }
  const review = await openReview(new Blob([await readFile(path)]));
  const {view} = await review.frame(0);
  assert.ok(sameFeatures(w,view));
  assert.equal(view.dyes,false);
});

test('legacy settings and full mixes stay unrestricted, including after replacing a restricted world',async t=>{
  const full = await createBasin({...run,rules:221});
  t.after(()=>full.dispose());
  const {packet} = packView(full);
  assert.ok(!('dyes' in packet.meta) && !('planKinds' in packet.meta));
  const restricted = await createBasin({...run,...defaults});
  t.after(()=>restricted.dispose());
  const view = unpackDisplay(packView(restricted).packet);
  assert.equal(view.dyes,false);
  unpackDisplay(packet,view);
  assert.ok(view.fieldOrgans && view.dyes && view.planKinds.includes('free'));
  const resumed = await loadFrames(checkpointFrames(full));
  t.after(()=>resumed.dispose());
  assert.ok(resumed.fieldOrgans && resumed.dyes && resumed.planKinds.includes('free'));
  assert.deepEqual(featureRecord(resumed),{});
  assert.ok(!sameFeatures(resumed,restricted));
  assert.deepEqual(launchFeatures(undefined,undefined,220),{});
  await assert.rejects(createBasin({...run,rules:220,dyes:false}),/Invalid dye/);
});

test('field organs are opt-in on new worlds and survive saves and display playback', async t=>{
  const fresh = await createBasin(run);
  t.after(()=>fresh.dispose());
  assert.equal(fresh.fieldOrgans,false);
  assert.equal(fresh.fluid.config.FIELD_ORGANS_ENABLED,false);
  assert.equal(packView(fresh).packet.meta.fieldOrgans,false);
  const cli = parseOptions([...args,'--field-organs']);
  assert.equal(cli.fieldOrgans,true);
  const world = await createBasin({...run,...launchFeatures(false,'radial',undefined,true)});
  t.after(()=>world.dispose());
  world.step();
  const {packet} = packView(world);
  assert.equal(unpackDisplay(packet).fieldOrgans,true);
  validateReviewGeometry(packet);
  assert.throws(()=>validateReviewGeometry({...packet,meta:{...packet.meta,fieldOrgans:false}}));
  const restored = await loadFrames(checkpointFrames(world));
  t.after(()=>restored.dispose());
  assert.equal(restored.fieldOrgans,true);
  assert.equal(restored.fluid.config.FIELD_ORGANS_ENABLED,true);
  assert.ok(!sameFeatures(restored,{...packet.meta,fieldOrgans:false}));
  await assert.rejects(createBasin({...run,rules:221,fieldOrgans:false}),/attractor/);
});
