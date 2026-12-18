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
