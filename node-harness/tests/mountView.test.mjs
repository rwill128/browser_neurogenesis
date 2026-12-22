import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectSites, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { checkMountDetail } from '../../sim-server/public/observatory/mountView.mjs';
import { frameBits } from '../../sim-server/public/observatory/impactView.mjs';
import { RecordedBody } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { MOUNT_RULES } from '../../sim-server/public/full-sim/js/engine/mountGene.mjs';

const view = { rules: MOUNT_RULES };
const key = 'growth-site-9-1';
function fixture(row = 2) {
  const site = {
    id: 'site-9-1',
    mount: { row, angle: Math.PI / 6 },
    stroke: {
      enabled: true, reflect: true, onset: 12, duration: 50, order: 1, segments: 3,
      angle: 1, spread: .3, turn: .25, pitch: 5, width: .5, taper: .9, variant: 1, offset: .45,
    },
  };
  const blueprintPoints = [0, 17, 18, -33, -34].map((frameSite, i) => ({
    frameSite, policyLocus: 'locus/9/' + i,
  }));
  const massPoints = [[0, 0], [4, 3], [9, 3], [4, -3], [9, -3]].map(([x, y], i) => ({
    pos: { x, y }, radius: 1.25, nodeType: i, policyOrigin: blueprintPoints[i].policyLocus,
  }));
  const blueprintSprings = [[0, 1], [1, 2], [0, 3], [3, 4]].map(([p1Index, p2Index]) => ({ p1Index, p2Index }));
  const springs = blueprintSprings.map(s => ({ p1: massPoints[s.p1Index], p2: massPoints[s.p2Index] }));
  return {
    id: 9, absoluteAgeTicks: 30, massPoints, springs, blueprintPoints, blueprintSprings,
    growthGenome: { growthProgram: [{ op: 'GROW', site }] },
  };
}

function recording(b) {
  const points = new Float32Array(b.massPoints.flatMap(({ pos, radius, nodeType }, i) =>
    [pos.x, pos.y, radius, nodeType * 4 + frameBits(b.blueprintPoints[i].frameSite), 0, 0]));
  const links = new Uint32Array(b.springs.flatMap(({ p1, p2 }) =>
    [b.massPoints.indexOf(p1), b.massPoints.indexOf(p2)]));
  return Object.assign(new RecordedBody(b.id, { points, links }, 0, 0), {
    cellCount: b.massPoints.length, springCount: b.springs.length, absoluteAgeTicks: b.absoluteAgeTicks,
  });
}

test('selection alone previews a possible stroke on the actual shafts in live and recorded poses', () => {
  const b = fixture(), rows = inspectSites(b), film = recording(b);
  assert.deepEqual(rows[0].mountRoots, [[1, 2], [3, 4]]);
  const choice = sitePanel(rows, null, b);
  assert.match(choice, /Joint 2 · 30° · 2 roots present/);
  assert.doesNotMatch(choice, /<svg/);
  const panel = sitePanel(rows, key, b);
  assert.equal(sitePanel(structuredClone(rows), key, film), panel);
  assert.match(panel, /Stroke window open/);
  assert.match(panel, /Possible growth from cells 3, 5/);
  assert.match(panel, /Blocked tips cannot switch joints/);
  assert.equal([...panel.matchAll(/stroke-dasharray=/g)].length, 2);
  assert.doesNotMatch(panel, /NaN|Infinity|white dot|latent|Base /);
  checkMountDetail(view, b, rows);
  checkMountDetail(view, film, structuredClone(rows));
  const site = b.growthGenome.growthProgram[0].site;
  site.mount.angle = 0;
  assert.equal(rows[0].mount.angle, Math.PI / 6);
  assert.notEqual(sitePanel(inspectSites(b), key, b), panel);
  const newer = inspectSites(b);
  site.stroke.offset = 0;
  assert.notEqual(sitePanel(newer, key, b), sitePanel(inspectSites(b), key, b));
  b.massPoints[2].pos.y = 9;
  assert.notEqual(sitePanel(rows, key, b), panel);
});

test('first joint may share a hub, and reordering invalidates stale root references', () => {
  const b = fixture(1), rows = inspectSites(b);
  assert.deepEqual(rows[0].mountRoots, [[0, 1], [0, 3]]);
  checkMountDetail(view, b, rows);
  b.massPoints.reverse();
  assert.throws(() => checkMountDetail(view, b, rows), /growth joint/);
  assert.doesNotMatch(sitePanel(rows, key, b), /Possible growth from cells/);
  const changed = inspectSites(b);
  checkMountDetail(view, b, changed);
  assert.deepEqual(changed[0].mountRoots, [[4, 3], [4, 1]]);
});

test('an incomplete set falls back to the outline without implying any past growth', () => {
  const b = fixture();
  b.springs.shift();
  const rows = inspectSites(b);
  assert.equal(rows[0].mountRoots, null);
  checkMountDetail(view, b, rows);
  const panel = sitePanel(rows, key, b);
  assert.match(panel, /Joint 2 · 30° · latent/);
  assert.match(panel, /outer edge/);
  assert.match(panel, /0 builds/);
  assert.doesNotMatch(panel, /Possible growth from cells|stroke-dasharray/);
  const disabled = fixture();
  disabled.growthGenome.growthProgram[0].site.stroke.enabled = false;
  assert.match(sitePanel(inspectSites(disabled), key, disabled), /Stroke off · ordinary growth/);
});

test('validation ties mount detail to the frame, copy order, full live chain and version', () => {
  const b = fixture(), rows = inspectSites(b);
  for (const change of [
    r => { r.mount.angle = Infinity; }, r => { r.mount.row = 0; }, r => { r.mount.row = 1; },
    r => { r.mount.extra = 1; }, r => { r.stroke.turn = NaN; }, r => { r.stroke.order = 2; },
    r => { r.stroke.reflect = false; }, r => { r.mountRoots.reverse(); }, r => { r.mountRoots.pop(); },
    r => { r.mountRoots[1] = [0, 4]; }, r => { r.mountRoots[1] = [3, 99]; },
    r => { delete r.mountRoots; }, r => { delete r.mount; },
  ]) {
    const bad = structuredClone(rows);
    change(bad[0]);
    assert.throws(() => checkMountDetail(view, recording(b), bad), /growth joint/);
  }
  assert.throws(() => checkMountDetail(view, recording(b), [...rows, ...rows]), /growth joint/);
  assert.throws(() => checkMountDetail({ rules: MOUNT_RULES - 1 }, b, rows), /growth joint/);
  for (const change of [
    f => { f.massPoints[4].frameSite = -42; }, f => { f.massPoints[3].frameSite = 33; },
    f => { f.springs[1].detached = true; }, f => { f.springs.shift(); },
    f => { f.springs.push(f.springs[3]); }, f => { f.tipEdges = new Map([[3, {}]]); },
  ]) {
    const film = recording(b);
    change(film);
    assert.throws(() => checkMountDetail(view, film, rows), /growth joint/);
  }
});

test('finder scans and legacy site records carry no joint detail', () => {
  const b = fixture();
  const simple = inspectSites(b, false);
  assert.equal('mount' in simple[0], false);
  delete b.growthGenome.growthProgram[0].site.mount;
  const rows = inspectSites(b);
  assert.deepEqual(rows, simple);
  const film = recording(b);
  checkMountDetail({ rules: MOUNT_RULES - 1 }, film, rows);
  assert.equal(film.shape, null);
  assert.match(sitePanel(rows, key, b), /white dot/);
  assert.doesNotMatch(sitePanel(rows, key, b), /Joint 2|latent|Possible growth/);
});
