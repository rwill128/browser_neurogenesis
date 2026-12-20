import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { auditBodyMap } from '../../scripts/audit-body-map.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { inspectBodyMap, bodyMapPanel, decodeMap } from '../../sim-server/public/observatory/bodyMapView.mjs';

const basin = (rules=113) => createBasin({ seed:15, rules, scale:1, gpu:false, habitat:'basin' });
const read = (label, value) => label + ' ' + value;
const panel = (b,d) => bodyMapPanel(b,d,read,113);

test('the map uses the last sensory sample across motion, worker transfer and backward seeks', async t => {
  const w = await basin();
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(),'body-map-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const path = join(dir,'body.ngv');
  const writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  w.step();
  await writer.capture(w);
  await writer.finish();
  const b = w.living.get(0), d = inspectView(w,b.id).development;
  const nd = b.brain.brainNode.neuronData;
  assert.deepEqual(d.bodyMap,nd.pendingState.slice(nd.motionStart-nd.bodyMapWidth,nd.motionStart));
  const map = decodeMap(b,d.bodyMap,d.vision,113);
  assert.ok(map.eye && map.mouth);
  const expected = panel(b,d);
  assert.match(expected,/Eye \d+ to target/);
  assert.match(expected,/Mouth \d+ to target/);
  assert.doesNotMatch(expected,/NaN|Infinity|undefined/);
  const p = b.massPoints[0].pos, x = p.x;
  try {
    p.x += 51;
    assert.equal(panel(b,inspectView(w,b.id).development),expected);
  } finally { p.x=x; }
  const {packet,transfer} = packView(w,b.id);
  const live = unpackDisplay(structuredClone(packet,{transfer}));
  assert.equal(panel(live.living.get(b.id),live.development),expected);
  const file = await openReview(new Blob([await readFile(path)]));
  for (const i of [1,0,1]) {
    const { view,detail } = await file.frame(i);
    applyViewDetail(view,await detail(b.id));
    assert.equal(panel(view.living.get(b.id),view.development),i?expected:'');
  }
});

test('legacy, malformed and unsampled maps stay out of the inspector', async () => {
  const old = await basin(112);
  try {
    old.step();
    assert.equal(inspectView(old,0).development.bodyMap,undefined);
  } finally { old.dispose(); }
  const w = await basin();
  try {
    w.step();
    const b = w.living.get(0), d = inspectView(w,b.id).development;
    assert.ok(panel(b,d));
    assert.equal(bodyMapPanel(b,d,read,112),'');
    for (const bodyMap of [undefined,[],d.bodyMap.slice(1),[...d.bodyMap,0],
      ...[Infinity,NaN,1.2,'0'].map(n => [n,...d.bodyMap.slice(1)])])
      assert.equal(panel(b,{...d,bodyMap}),'');
    const vision = structuredClone(d.vision);
    vision.eyes[0].range *= .5;
    assert.equal(panel(b,{...d,vision}),'');
    b.brain.brainNode.neuronData.rawOutputs = undefined;
    assert.equal(inspectBodyMap(b,113),undefined);
  } finally { w.dispose(); }
});

test('omitting position or sight for a command preview preserves a complete live world', async () => {
  const w = await basin();
  let result;
  try {
    result = await auditBodyMap(w,50);
    assert.equal('observeFood' in w.state.spatialGrid,false);
    for (const r of [result.pose,result.image]) {
      assert.ok(r.decisions >= r.changed && r.changed > 0);
      assert.ok(r.peak.shift > 0 && Number.isFinite(r.peak.withoutAngle));
      assert.ok(r.peak.without >= 0 && !('reversed' in r.peak));
    }
  } finally { w.dispose(); }
  const plain = await basin();
  try {
    assert.equal(await digest(plain),result.initial);
    while (plain.tick < 50) plain.step();
    assert.equal(await digest(plain),result.end);
  } finally { plain.dispose(); }
});

test('restoring earlier direct memory links keeps the real controller, its history and every other animal intact', async () => {
  let result;
  const w = await basin(114);
  try {
    await assert.rejects(auditBodyMap(w,1,{watch:-1}),/living animal/);
    result = await auditBodyMap(w,40,{earlierLinks:true,watch:2});
    assert.equal(result.mode,'earlier-direct-links');
    assert.equal('observeFood' in w.state.spatialGrid,false);
    assert.ok(result.image.substantial && result.pose.substantial);
    assert.equal(result.events.length,40);
    assert.ok(result.events.every(e=>e.id===2 && e.family==='image'));
    // First training window has no acquired difference. A fresh
    // random draw for the comparison would already change these commands.
    assert.ok(result.events.slice(0,10).every(e=>e.shift===0));
    assert.ok(result.events[10].shift>.1);
  } finally { w.dispose(); }
  const plain = await basin(114);
  try {
    assert.equal(await digest(plain),result.initial);
    while (plain.tick < 40) plain.step();
    assert.equal(await digest(plain),result.end);
  } finally { plain.dispose(); }
  const old = await basin(113);
  try {
    await assert.rejects(auditBodyMap(old,1,{earlierLinks:true}),/position history/);
    assert.equal('observeFood' in old.state.spatialGrid,false);
  } finally { old.dispose(); }
});
