import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter, reviewDescription } from '../../scripts/review-writer.mjs';
import { hasMountedRoots, mountedStroke } from '../../sim-server/public/full-sim/js/engine/mountStroke.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { mountedKey, mountedTarget } from '../../sim-server/public/observatory/mountFinder.mjs';
import { selectSite, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  applyViewDetail, packView, unpackView, unpackDisplay, unpackRecording,
} from '../../sim-server/public/observatory/viewPacket.mjs';

const key = 'mountedStroke';
const find = (w, current, also) => observeLife(w, key, null, current, true, also);
async function basin(t, rules = 164) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, habitat: 'archipelago', controller: 'adaptive', gpu: false });
  t.after(() => w.dispose());
  return w;
}

// Give two real founders the same row preference. Their existing frames
// differ in handedness and the number of connected shafts.
function enable(b, order = 1, reflect = true) {
  const site = b.growthGenome.growthProgram[0].site;
  Object.assign(site.stroke, { enabled: true, order, reflect, onset: 400, duration: 50 });
  site.mount = { row: 2, angle: 0.1 };
  return site;
}

test('an enabled stroke can match outside its age window before any build', async t => {
  const w = await basin(t), [b, other] = w.population;
  const rows = filterGroups.find(([name]) => name === 'Development')[1];
  assert.match(rows.find(([name]) => name === key)[1], /enabled stroke/);
  assert.equal(find(w).count, 0);
  const s = enable(b);
  enable(other, 5, false);
  const expected = 'growth-' + s.id;
  for (const age of [0, 399, 400, 449, 450, 501]) {
    b.absoluteAgeTicks = age;
    assert.equal(mountedKey(w, b), expected);
  }
  b.absoluteAgeTicks = 0;
  w.population.reverse();
  const {packet, transfer} = packView(w, b.id);
  assert.deepEqual(packet.mountedSites, [w.population.indexOf(other), 'site-1-0', w.population.indexOf(b), s.id]);
  const frame = structuredClone(packet, {transfer});
  for (const v of [w, unpackView(frame), unpackDisplay(frame), unpackRecording(frame)]) {
    assert.equal(find(v).count, 2);
    assert.equal(find(v, b.id).body.id, other.id);
    assert.equal(find(v, other.id).body.id, b.id);
    assert.equal(find(v, null, 'mirroredArms').body.id, b.id);
    assert.equal(observeLife(v, 'radialArms', null, null, false, key).body.id, other.id);
    assert.equal(find(v, null, 'stroke').count, 0);
    assert.equal(mountedTarget(v, b.id, expected), v.living.get(b.id));
    if (!v.buffers) continue;
    const sites = v.development.sites;
    assert.equal(selectSite(sites, expected).key, expected);
    const panel = sitePanel(sites, expected, v.living.get(b.id));
    assert.match(panel, /Stroke waits until age 400/);
    assert.match(panel, /Possible growth from cells/);
    assert.match(panel, /0 builds/);
  }
});

test('finder uses the full solver test and refuses stale pins even when another site matches', async t => {
  const w = await basin(t), [b] = w.population;
  const s = enable(b), first = mountedKey(w,b);
  const {axis,anchor,source} = mountedStroke(b, s.stroke, s.mount)[0];
  function check(ok) {
    assert.equal(hasMountedRoots(b, s.stroke, s.mount), !!mountedStroke(b, s.stroke, s.mount));
    assert.equal(!!mountedTarget(w, b.id, first), ok);
    assert.equal(!!find(w).count, ok);
    assert.equal(!!packView(w).packet.mountedSites.length, ok);
  }
  for (const [obj, prop, value] of [
    [s.stroke, 'enabled', false], [s.stroke, 'reflect', false], [s.stroke, 'order', 2],
    [s.stroke, 'width', 3], [s.mount, 'row', 6], [s.mount, 'angle', NaN],
    [source, 'closingSite', 'site-0-1'], [source, 'detached', true],
    [anchor, 'pos', axis.pos], [anchor, 'detached', true],
  ]) {
    const saved = obj[prop];
    obj[prop] = value;
    check(false);
    obj[prop] = saved;
    check(true);
  }
  const copy = structuredClone(s);
  copy.id = 'site-0-2';
  copy.mount.row = 1;
  b.growthGenome.growthProgram.push({op:'GROW', site:copy});
  const old = unpackDisplay(packView(w).packet);
  assert.equal(mountedKey(w,b), first);
  source.detached = true;
  const updated = unpackDisplay(packView(w).packet,old);
  for (const v of [w, updated]) {
    assert.equal(find(v).count, 1);
    assert.equal(mountedTarget(v,b.id,first), undefined);
    assert.equal(mountedTarget(v,b.id,'growth-' + copy.id), v.living.get(b.id));
    assert.equal(mountedTarget(v,99999,first), undefined);
  }
});

test('missing, earlier and malformed joint rosters cannot leave stale or invented pins', async t => {
  const w = await basin(t), [b] = w.population;
  const {id} = enable(b);
  const {packet} = packView(w,b.id);
  const prior = { ...packet, mountedSites: undefined };
  const display = unpackDisplay(packet);
  const proxy = display.living.get(b.id);
  const before = unpackDisplay(prior,display);
  assert.equal(before.hasMountedSites,false);
  assert.equal(before.living.get(b.id),proxy);
  assert.equal(proxy.mountedSite,null);
  assert.equal(find(before).count,0);
  assert.equal(before.development.sites[0].mountRoots.length,2);
  assert.equal(find(unpackDisplay(packet,before)).count,1);
  for (const mountedSites of [
    null, {}, [], [0], [0,1], [0,'x'], [0,'site-0-1'], [0,id,0,id], [1,id,0,id],
    [-1,id], [0.5,id], [w.population.length,id], ['0',id], [2,id],
  ]) assert.throws(() => unpackRecording({...packet,mountedSites}), /growth joint/);
  const data = structuredClone(packet.detail);
  data.development.sites[0].stroke.enabled = false;
  assert.throws(() => applyViewDetail(display,data), /growth joint/);
});

test('preference-free R163 worlds omit the finder and reject an injected roster', async t => {
  const w = await basin(t,163);
  const {packet} = packView(w);
  assert.equal('mountedSites' in packet,false);
  assert.equal(unpackDisplay(packet).hasMountedSites,false);
  assert.throws(() => unpackRecording({...packet,mountedSites:[]}), /growth joint/);
});

test('review seeks keep the finder lazy and load the actual joint diagram on selection', async t => {
  const w = await basin(t), b = w.population[0];
  const dir = await mkdtemp(join(tmpdir(), 'ng-joints-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const file = join(dir,'joints.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  await writer.capture(w);
  w.step();
  const s = enable(b);
  await writer.capture(w);
  w.step();
  s.stroke.enabled = false;
  await writer.capture(w);
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(file)]));
  for (const i of [1,2,0,1]) {
    const {view,detail} = await movie.frame(i);
    assert.equal(view.hasMountedSites,true);
    assert.equal(find(view).count,Number(i===1));
    assert.ok(view.population.every(p => !p.shape));
    const pin = mountedKey(view,view.living.get(b.id));
    assert.equal(!!pin,i===1);
    applyViewDetail(view,await detail(b.id));
    if (pin) assert.equal(selectSite(view.development.sites,pin).key,'growth-'+s.id);
  }
});

test('oversized review omits the whole optional finder before existing records', () => {
  const prior = {meta:{rules:164},tipSupports:[[0,2,'site-0-0']],tipReaches:[[6]]};
  const packet = {...prior, mountedSites:[0,'site-0-0']};
  const limit = Buffer.byteLength(JSON.stringify(prior));
  assert.deepEqual(reviewDescription(packet,limit),{
    ...reviewDescription(prior,limit), mountedSitesSkipped:'description size limit',
  });
  assert.deepEqual(JSON.parse(reviewDescription(packet).description),packet);
});
