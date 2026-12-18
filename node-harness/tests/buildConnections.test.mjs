import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { activityBytes, packView, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { inspectSites, siteMarks, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { buildConnections, hasJoinedBuilds, jointColor } from '../../sim-server/public/observatory/buildConnections.mjs';

test('a link joins consecutive surviving builds at one site in either direction, independently of affinity', () => {
  const [a, b, c, d] = ['3/0/0', '4/0/1', '5/1/0', '5/2/0'].map((stem, i) => ({
    policyOrigin: 'dev/site-9-1/' + stem + '/tip/1/~1-0123456789abcdef',
    nodeType: i, pos: { x: i * 10, y: 0 }, radius: 1,
  }));
  const other = { ...c, policyOrigin: 'dev/site-9-10/5/1/0/tip/1/' + c.policyOrigin };
  const body = {
    massPoints: [other, b, a, c, d],
    springs: [[a, c], [c, d], [b, other], [b, a]].map(([p1, p2]) => ({ p1, p2 })),
    growthEventsCompleted: 7,
    growthGenome: { growthProgram: [{ op: 'GROW', site: { id: 'site-9-1', anchorAffinity: 0 } }] },
    growthProgramState: { siteUses: new Map([['site-9-1', 6], ['site-9-10', 6]]) },
  };
  const [row] = inspectSites(body);
  assert.equal(hasJoinedBuilds(body), true);
  assert.deepEqual(buildConnections(row, body), [{ from: 4, p1: b, p2: a }]);
  assert.match(sitePanel([row], row.key, body), /0\.0%.*4 ↔ 5/s);
  const spans = [];
  const paint = key => siteMarks({}, body, key, () => {}, (...line) => spans.push(line));
  paint(row.key);
  assert.deepEqual(spans, [[8.75, 0, 1.25, 0, jointColor]]);
  paint(row.key + '/5');
  body.springs.pop();
  assert.equal(hasJoinedBuilds(body), false);
  assert.deepEqual(buildConnections(row, body), []);
  paint(row.key);
  assert.equal(spans.length, 1);
});

test('a finder bit follows links through live and recorded frames without expanding any earlier format', async t => {
  const w = await createBasin({ seed: 7319, rules: 67, gpu: false });
  t.after(() => w.dispose());
  const b = w.population.at(-1);
  const [op] = b.growthGenome.growthProgram;
  const { p1, p2 } = b.springs[0];
  b.growthProgramState = { siteUses: new Map([[op.site.id, 2]]) };
  b.growthEventsCompleted = 2;
  const name = use => 'dev/' + op.site.id + '/' + use + '/0/0/tip/1/support';
  p1.policyOrigin = name(0);
  p2.policyOrigin = name(1);
  const packet = packView(w, b.id).packet;
  const n = w.population.length;
  assert.equal(packet.counts.activities - activityBytes(n, 66), Math.ceil(n / 8));
  const live = unpackView(packet);
  const recorded = unpackRecording(structuredClone(packet));
  for (const obj of [w, live, recorded]) {
    const found = observeLife(obj, 'joinedBuilds');
    assert.equal(found.count, 1);
    assert.equal(found.body.id, b.id);
  }
  assert.ok(live.hasBuildLinks && recorded.hasBuildLinks);
  assert.equal(live.development.sites[0].affinity, op.site.anchorAffinity);
  p2.policyOrigin = name(0);
  unpackView(packView(w, b.id, live.buffers).packet, live);
  assert.equal(observeLife(live, 'joinedBuilds').count, 0);
  assert.equal(observeLife(recorded, 'joinedBuilds').count, 1);
  const old = await createBasin({ seed: 7319, rules: 66, gpu: false });
  t.after(() => old.dispose());
  const prior = packView(old).packet;
  prior.meta.rules = 67;
  assert.equal(unpackRecording(prior).hasBuildLinks, false);
});
