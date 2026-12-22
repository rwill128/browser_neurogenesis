import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter, reviewDescription } from '../../scripts/review-writer.mjs';
import { RETURN_RULES } from '../../sim-server/public/full-sim/js/engine/growthReturn.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { readGrowthRoute } from '../../sim-server/public/observatory/growthRoute.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  applyViewDetail, packView, unpackView, unpackDisplay, unpackRecording,
} from '../../sim-server/public/observatory/viewPacket.mjs';

const key = 'growthReturn';
const find = (w, current, also) => observeLife(w, key, null, current, true, also);
async function basin(t, rules = RETURN_RULES) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, habitat: 'archipelago', controller: 'adaptive', gpu: false });
  t.after(() => w.dispose());
  return w;
}

function plan(body) {
  const a = structuredClone(body.growthGenome.growthProgram[0]);
  const b = structuredClone(a);
  b.attempts = 4;
  b.site.id = 'site-' + body.id + '-1';
  b.site.resumeAt = a.site.id;
  body.growthGenome.growthProgram = [a, b];
  return body.growthGenome.growthProgram;
}

test('only a final GROW with a resolved destination matches, even before either site has built', async t => {
  const w = await basin(t), [a,b] = w.population;
  const rows = filterGroups.find(([name]) => name === 'Development')[1];
  assert.match(rows.find(([name]) => name === key)[1], /earlier site/);
  assert.equal(find(w).count,0);
  const p = plan(a);
  plan(b).unshift({op:'GOTO', line:2});
  assert.equal(find(w).count,2);
  assert.equal(find(w,a.id).body,b);
  assert.equal(find(w,b.id).body,a);
  assert.equal(find(w,null,'revisit').count,0);
  const [first,last] = p;
  for (const program of [
    [first], [last], [last,first], [first,last,{op:'GOTO',line:0}],
    [first,first,last], [first,{op:'WAIT',ticks:4},last],
    [first,{...last,site:{...last.site,resumeAt:last.site.id}}],
  ]) {
    a.growthGenome.growthProgram = program;
    assert.equal(find(w).count,1);
    assert.deepEqual(packView(w).packet.growthReturns,[1]);
  }
  // A preceding halt can keep a valid instruction from ever executing.
  a.growthGenome.growthProgram = [{op:'HALT'},first,last];
  w.population.reverse();
  const {packet,transfer} = packView(w,a.id);
  assert.deepEqual(packet.growthReturns,[w.population.indexOf(b),w.population.indexOf(a)]);
  const frame = structuredClone(packet,{transfer});
  for (const v of [unpackView(frame),unpackDisplay(frame),unpackRecording(frame)]) {
    assert.equal(v.hasGrowthReturns,true);
    assert.equal(find(v).count,2);
    assert.equal(find(v,null,'mirroredArms').body.id,a.id);
    assert.equal(observeLife(v,'radialArms',null,null,false,key).body.id,b.id);
    const seq = readGrowthRoute(v.development.route,v.development.sites);
    assert.equal(seq.back,1);
    assert.equal(seq.reached.has(2),false);
  }
});

test('a saved final visit remains findable through review seeks without opening recorded meshes', async t => {
  const w = await basin(t), b = w.living.get(3);
  plan(b);
  Object.assign(b._ensureGrowthProgramState(2),{ip:1,growRemaining:2});
  const restored = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => restored.dispose());
  assert.equal(find(restored).body.id,b.id);
  const dir = await mkdtemp(join(tmpdir(),'ng-growth-return-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const path = join(dir,'return.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(restored);
  restored.step();
  await writer.capture(restored);
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1,0,1]) {
    const {view,detail} = await movie.frame(i);
    assert.equal(find(view).body.id,b.id);
    assert.ok(view.population.every(p => !p.shape));
    applyViewDetail(view,await detail(b.id));
    const {route,sites} = view.development;
    assert.equal(readGrowthRoute(route,sites).back,0);
    if (!i) assert.equal(sites[1].left,2);
  }
});

test('selection checks the sparse return roster, and omitted rosters clear reused body flags', async t => {
  const w = await basin(t), [a,b] = w.population;
  const empty = packView(w,a.id).packet;
  assert.deepEqual(empty.growthReturns,[]);
  plan(a);
  const {packet} = packView(w,a.id);
  const view = unpackDisplay(packet), proxy = view.living.get(a.id);
  const prior = {...packet,growthReturns:undefined};
  for (const frame of [prior,packet,empty,packet,prior]) {
    unpackDisplay(frame,view);
    assert.equal(proxy,view.living.get(a.id));
    assert.equal(proxy.growthReturn,frame===packet);
    assert.equal(view.hasGrowthReturns,frame!==prior);
    assert.equal(find(view).count,Number(frame===packet));
    if (frame===prior) assert.equal(view.development.sites.at(-1).resumeAt,'site-0-0');
  }
  for (const growthReturns of [
    null, {}, [], [1], [0,0], [-1], [1,0], ['0'], [0.5], [w.population.length],
    Array(w.population.length+1).fill(0),
  ]) assert.throws(() => unpackRecording({...packet,growthReturns}), /growth return/);
  const selected = unpackDisplay(packet);
  assert.throws(() => applyViewDetail(selected,empty.detail), /growth return/);
  const wrong = unpackDisplay({...packet,detail:null,growthReturns:[w.population.indexOf(b)]});
  assert.throws(() => applyViewDetail(wrong,packet.detail), /growth return/);
});

test('older rules and oversized reviews never advertise missing observations', async t => {
  const w = await basin(t,RETURN_RULES-1);
  const {packet} = packView(w);
  assert.equal('growthReturns' in packet,false);
  assert.equal(unpackRecording(packet).hasGrowthReturns,false);
  assert.throws(() => unpackRecording({...packet,growthReturns:[]}),/growth return/);
  plan(w.population[0]);
  assert.equal(find(w).count,0);
  const base = {meta:{rules:RETURN_RULES},mountedSites:[0,'site-0-0']};
  const extra = {...base,growthReturns:[0]};
  const limit = Buffer.byteLength(JSON.stringify(base));
  assert.deepEqual(reviewDescription(extra,limit),{
    ...reviewDescription(base,limit),growthReturnsSkipped:'description size limit',
  });
  assert.deepEqual(JSON.parse(reviewDescription(extra).description),extra);
});
