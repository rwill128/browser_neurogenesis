import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import {
  inspectSites,
  pinnedSite,
  siteMarks,
  sitePanel,
  sitePlot,
} from '../../sim-server/public/observatory/growthSites.mjs';
import {
  bodyComparison,
  developmentPanel,
  inspectDevelopment,
} from '../../sim-server/public/observatory/development.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const grow = (id, attempts) => ({ op: 'GROW', site: { id }, attempts });
function animal() {
  return {
    id: 83,
    growthGenome: { growthProgram: [grow('site-12-1', 50), { op: 'WAIT' }, grow('site-12-10', 70)] },
    growthProgramState: {
      ip: 0,
      growRemaining: 32,
      siteUses: new Map([
        ['site-12-1', 2],
        ['site-12-10', 1],
      ]),
    },
    massPoints: [
      'locus/12/0',
      'dev/site-12-10/0/0/0/tip/1/24_dev/site-12-1/0',
      'dev/site-12-1/1/0/0/brace/1',
      'local/8',
    ].map((policyOrigin, i) => ({ policyOrigin, pos: { x: i, y: 3 }, radius: 2 })),
  };
}

test('a pin follows only living cells produced at this site, without matching nested supports or similar IDs', () => {
  const b = animal();
  const [first, last] = inspectSites(b);
  assert.deepEqual(first, {
    key: 'growth-site-12-1',
    number: 1,
    limit: 50,
    left: 32,
    built: 2,
    pattern: [[1, 0, 0, 2, undefined]],
    cells: [2],
    growing: false,
  });
  assert.equal(last.limit, 0);
  assert.deepEqual(last.cells, [1]);
  const marks = [];
  const draw = (pos) => marks.push(pos.x);
  siteMarks({}, b, first.key, draw);
  b.massPoints.shift();
  assert.deepEqual(pinnedSite({}, b, first.key).cells, [1]);
  siteMarks({}, b, first.key, draw);
  siteMarks({ buffers: [], selectedId: 90, development: { sites: [first] } }, b, first.key, draw);
  b.massPoints.splice(1, 1);
  siteMarks({}, b, first.key, draw);
  assert.deepEqual(marks, [2, 2]);
  assert.deepEqual(pinnedSite({}, b, first.key).cells, []);
  assert.equal(pinnedSite({}, b, 'response-0'), null);
  assert.equal(pinnedSite({}, null, first.key), null);
  assert.equal(pinnedSite({ buffers: [], selectedId: b.id }, b, first.key), null);
});

test('a growing cell is distinct from attempts remaining and a paid build can outlive every traced cell', () => {
  const b = animal();
  const fields = { span: {}, strong: {}, small: {}, i: { style: {} } };
  const root = { querySelector: (key) => fields[key] };
  const plot = sitePlot(root),
    key = inspectSites(b)[0].key;
  plot({}, b, key);
  assert.equal(fields.strong.textContent, '32 of 50 left');
  assert.equal(fields.i.style.width, '64%');
  assert.equal(fields.small.textContent, '2 builds · 1 traced cell');
  b.growthProgramState.ip++;
  b.growthProgramState.growRemaining = 0;
  b.maturation = { active: { point: b.massPoints[2] } };
  plot({}, b, key);
  assert.equal(fields.strong.textContent, 'Maturing');
  assert.equal(fields.i.style.width, '0%');
  b.maturation = null;
  b.massPoints.splice(2, 1);
  plot({}, b, key);
  assert.equal(fields.small.textContent, '2 builds · 0 traced cells');
  assert.match(sitePanel(inspectSites(b), key), /Repeats/);
  plot({}, b, null);
  assert.equal(root.hidden, true);
  b.growthGenome.growthProgram = [grow('site-12-1" onclick="alert(1)', 90)];
  assert.equal(sitePanel(inspectSites(b), null), '');
});

test('live, paused and recycled packets agree on retrying bodies without sending their genetic programs', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 34 });
  t.after(() => w.dispose());
  const b = w.population[9];
  b.growthGenome.growthProgram[0].attempts = 78;
  for (let i = 0; i < 40 && !b.growthProgramState?.growRemaining; i++) w.step();
  assert.ok(b.growthProgramState?.growRemaining > 0);
  const before = encodeBody(b),
    n = w.population.length;
  const send = (old) => {
    const { packet, transfer } = packView(w, b.id, old?.buffers);
    assert.equal(packet.counts.activities, n + 4 * Math.ceil(n / 8));
    assert.deepEqual(packet.detail.development.sites, inspectSites(b));
    return unpackView(structuredClone(packet, { transfer }), old);
  };
  let v = send();
  assert.equal(observeLife(v, 'visit').body.id, b.id);
  assert.equal(observeLife(v, 'visit').count, observeLife(w, 'visit').count);
  assert.ok(v.population.every((x) => !x.growthGenome && !x.growthProgramState));
  const seen = v.living.get(b.id);
  const info = inspectDevelopment(b),
    key = info.sites[0].key;
  assert.deepEqual(v.development.sites, info.sites);
  assert.deepEqual(pinnedSite(v, seen, key), info.sites[0]);
  assert.match(
    developmentPanel(seen, v.development, (k, x) => k + ' ' + x, key),
    /Growth attempts [1-9]/,
  );
  assert.match(
    developmentPanel(seen, v.development, () => '', key),
    /aria-pressed="true"/,
  );
  assert.doesNotMatch(
    developmentPanel(seen, v.development, () => '', key, false),
    /data-site/,
  );
  assert.deepEqual(encodeBody(b), before);
  const d = structuredClone(v.development);
  d.sites[0].cells = [1];
  assert.match(bodyComparison(seen, d, nodeNames, true, key), /stroke="#ffd378"/);
  assert.doesNotMatch(bodyComparison(seen, d, nodeNames, true, null), /stroke="#ffd378"/);
  b.growthProgramState.growRemaining = 0;
  v = send(v);
  assert.equal(seen, v.living.get(b.id));
  assert.equal(seen.midVisit, false);
  assert.equal(observeLife(v, 'visit').count, 0);
});

test('phase colors follow the paid build, including mirrors, gaps and shed tissue', () => {
  const b = animal();
  b.growthGenome.growthProgram[0].patternPeriod = 3;
  b.growthProgramState.siteUses.set('site-12-1', 4);
  b.massPoints = [
    [3, 1, 0, 6],
    [1, 0, 1, 4],
    [1, 0, 0, 4],
    [0, 0, 0, 7],
    [3, 0, 0, 7],
  ].map(([use, slot, mirror, nodeType], i) => ({
    policyOrigin: 'dev/site-12-1/' + [use, slot, mirror, 'tip', 1].join('/'),
    nodeType,
    pos: { x: i, y: 0 },
    radius: 2,
  }));
  const [row] = inspectSites(b);
  const html = sitePanel([row], row.key);
  assert.match(html, /4 builds · 3-build cycle/);
  assert.match(html, /Build 1 · A.*Jet.*Build 2 · B.*Emitter.*Emitter \(mirror\).*Build 4 · A.*Jet.*Eye/s);
  assert.doesNotMatch(html, /Build 3/);
  const colors = [];
  siteMarks({}, b, row.key, (pos, _, color) => {
    colors[pos.x] = color;
  });
  assert.equal(colors[1], colors[2]);
  assert.equal(colors[0], colors[3]);
  assert.equal(colors[0], colors[4]);
  assert.notEqual(colors[0], colors[1]);
  const fourth = row.key + '/4';
  assert.deepEqual(pinnedSite({}, b, fourth).cells, [4, 0]);
  for (const invalid of ['/0', '/04', '/5', '/2.5', '/1/2', '/foo']) {
    assert.equal(pinnedSite({}, b, row.key + invalid), null);
  }
  b.massPoints.splice(1, 1);
  assert.deepEqual(pinnedSite({}, b, fourth).cells, [3, 0]);
  const selected = sitePanel(inspectSites(b), fourth);
  assert.match(selected, /All builds/);
  assert.match(selected, /data-site="growth-site-12-1\/4" aria-pressed="true"/);
  b.massPoints.length = 0;
  assert.deepEqual(pinnedSite({}, b, fourth).cells, []);
  assert.match(sitePanel(inspectSites(b), fourth), /Build 4 · A.*No traced cells/s);
  const empty = sitePanel(inspectSites(b), row.key);
  assert.match(empty, /4 builds.*No living cells/s);
  assert.doesNotMatch(empty, /Emitter|Jet|Eye/);
});

test('a cyclic plan, a paid build and a return to the same phase are distinct in recycled packets', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 37 });
  t.after(() => w.dispose());
  const b = w.population[33];
  const op = b.growthGenome.growthProgram[0];
  op.patternPeriod = 2;
  const uses = new Map();
  b.growthProgramState = { siteUses: uses };
  let view;
  for (const n of [0, 1, 2, 3, 0]) {
    uses.set(op.site.id, n);
    const { packet, transfer } = packView(w, b.id, view?.buffers);
    const size = w.population.length;
    assert.equal(packet.counts.activities, size + 6 * Math.ceil(size / 8));
    view = unpackView(structuredClone(packet, { transfer }), view);
    assert.deepEqual(view.development.sites, inspectSites(b));
    assert.ok(view.population.every((b) => !b.growthGenome && !b.growthProgramState));
    for (const world of [w, view]) {
      assert.equal(observeLife(world, 'cycle').count, Number(n > 0));
      assert.equal(observeLife(world, 'revisit').count, Number(n > 2));
    }
  }
});

test('comparing sites shows only surviving cells and labels copies by address after reordering', () => {
  const b = animal();
  const p = b.growthGenome.growthProgram;
  p[0].site.copiedFrom = p[2].site.id;
  b.massPoints[1].nodeType = 7;
  b.massPoints[2].nodeType = 1;
  b.springs = [{ p1: b.massPoints[1], p2: b.massPoints[2] }];
  const pin = 'growth-compare';
  const draw = () => {
    const marks = [];
    siteMarks({}, b, pin, (pos, _, color) => marks.push([pos.x, color]));
    return marks;
  };
  const rows = inspectSites(b);
  const html = sitePanel(rows, pin, b);
  assert.match(html, /Site 1 · Copy of site 2.*Mouth.*Site 2.*Jet/s);
  assert.match(html, /Direct connections.*Site 1 · Mouth.*↔.*Site 2 · Jet/s);
  assert.match(html, /data-site="growth-compare" aria-pressed="true"/);
  assert.deepEqual(draw(), [
    [2, '#ffd378'],
    [1, '#64e3ff'],
  ]);
  const fields = { span: {}, strong: {}, small: {}, i: { parentElement: {}, style: {} } };
  const plot = sitePlot({ querySelector: (k) => fields[k] });
  plot({}, b, pin);
  assert.equal(fields.strong.textContent, '2 cells');
  assert.equal(fields.small.textContent, 'Site 1 · Mouth\nSite 2 · Jet');
  assert.equal(fields.i.parentElement.hidden, true);
  plot({}, b, rows[0].key);
  assert.equal(fields.i.parentElement.hidden, false);
  p.reverse();
  assert.match(sitePanel(inspectSites(b), pin, b), /Site 2 · Copy of site 1/);
  b.massPoints.splice(2, 1);
  assert.deepEqual(draw(), [[1, '#ffd378']]);
  assert.match(sitePanel(inspectSites(b), pin, b), /No traced cells left/);
  assert.doesNotMatch(sitePanel(inspectSites(b), pin, b), /Direct connections/);
  p.shift();
  assert.equal(pinnedSite({}, b, pin), null);
  assert.doesNotMatch(sitePanel(inspectSites(b), pin, b), /Copy of site|Compare sites/);
});

test('the multiple site filter requires distinct surviving paid sites in raw and recycled views', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 46 });
  t.after(() => w.dispose());
  const b = w.population[0],
    specimen = animal();
  b.growthGenome = specimen.growthGenome;
  b.growthProgramState = specimen.growthProgramState;
  b.massPoints[1].policyOrigin = specimen.massPoints[1].policyOrigin;
  b.massPoints[2].policyOrigin = specimen.massPoints[2].policyOrigin;
  let view;
  const check = (n) => {
    const { packet, transfer } = packView(w, b.id, view?.buffers);
    const size = w.population.length;
    assert.equal(packet.counts.activities, size + 9 * Math.ceil(size / 8));
    view = unpackView(structuredClone(packet, { transfer }), view);
    for (const world of [w, view]) assert.equal(observeLife(world, 'multisite').count, n);
  };
  check(1);
  b.growthProgramState.siteUses.set('site-12-1', 0);
  check(0);
  b.growthProgramState.siteUses.set('site-12-1', 2);
  check(1);
  b.massPoints[2].policyOrigin = 'local/9';
  check(0);
});
