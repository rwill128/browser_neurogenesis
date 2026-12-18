import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { armColors, bracePanel, hasUnequalBrace } from '../../sim-server/public/observatory/braceView.mjs';
import { inspectSites, siteMarks, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';

const point = (x, y, origin) => ({ pos: { x, y }, radius: 1, nodeType: 3, policyOrigin: origin });
function specimen() {
  const a = point(0, 0, 'locus/12/0'),
    b = point(6, 0, 'locus/12/1');
  const p = point(4, 4, 'dev/site-12-1/0/0/0/brace/1/12_locus/12/0.3/12_locus/12/1.3');
  return {
    id: 41,
    growthGenome: { growthProgram: [{ op: 'GROW', site: { id: 'site-12-1', braceSkew: -0.1 } }] },
    growthProgramState: { ip: 0, siteUses: new Map([['site-12-1', 2]]) },
    massPoints: [a, b, p],
    springs: [
      { p1: b, p2: a, restLength: 6 },
      { p1: b, p2: p, restLength: 5.4 },
      { p1: a, p2: p, restLength: 6.6 },
    ],
  };
}
test('material order agrees in both diagrams and the water even if the shorter arm stretches past the longer one', () => {
  const body = specimen();
  const get = () => inspectSites(body)[0];
  const row = get();
  assert.ok(hasUnequalBrace(body));
  assert.deepEqual(row.braces, [[2, 0, 1, 6.6, 5.4, 6]]);
  assert.match(sitePanel([row], row.key, body), /1 unequal brace/);
  body.massPoints[2].pos.x = 1;
  body.springs.reverse();
  assert.deepEqual(get(), row);
  const panel = bracePanel(row, body);
  assert.match(panel, /left arm gains 10.00%/);
  assert.match(panel, /6\.600.*5\.400/);
  assert.match(panel, /4\.123.*6\.403/);
  const lines = [];
  const trace = (pin) =>
    siteMarks(
      {},
      body,
      pin,
      () => {},
      (...args) => lines.push(args),
    );
  trace(row.key + '/2');
  assert.equal(lines.length, 0);
  trace(row.key + '/1');
  assert.deepEqual(
    lines.map((l) => l.at(-1)),
    armColors,
  );
  assert.ok(lines[0][0] > lines[0][2] && lines[1][0] < lines[1][2]);
  const broken = structuredClone(row);
  broken.braces[0][5] = 15;
  assert.match(bracePanel(broken, body), /No triangle fits/);
  assert.doesNotMatch(bracePanel(broken, body), /NaN/);
});
test('mirrors, unbuilt slots, nested origins, active growth, missing links and unsupported tips do not qualify', () => {
  for (const change of [
    (b) => (b.massPoints[2].policyOrigin = b.massPoints[2].policyOrigin.replace('/0/brace/', '/1/brace/')),
    (b) => (b.massPoints[2].policyOrigin = 'dev/site-12-10/0/0/0/brace/1/' + b.massPoints[2].policyOrigin),
    (b) => (b.massPoints[2].policyOrigin = b.massPoints[2].policyOrigin.replace('/brace/', '/tip/')),
    (b) => b.growthProgramState.siteUses.clear(),
    (b) => (b.maturation = { active: { point: b.massPoints[2] } }),
    (b) => b.massPoints.shift(),
    (b) => b.springs.shift(),
    (b) => b.springs.pop(),
    (b) => (b.springs[1].restLength = 6.6),
    (b) => delete b.growthGenome.growthProgram[0].site.braceSkew,
  ]) {
    const body = specimen();
    change(body);
    assert.equal(hasUnequalBrace(body), false);
    const row = inspectSites(body)[0];
    assert.equal(row.braces?.length ?? 0, 0);
    assert.doesNotMatch(sitePanel([row], row.key, body), /brace-pair/);
  }
});

test('finder matches physical observations after live transfer, recording and buffer reuse', async (t) => {
  const w = await createBasin({ seed: 7319, gpu: false, rules: 52 });
  t.after(() => w.dispose());
  const b = w.population.at(-1),
    fixture = specimen(),
    points = b.massPoints;
  const [a, c, p] = points;
  Object.assign(b, { growthGenome: fixture.growthGenome, growthProgramState: fixture.growthProgramState });
  p.policyOrigin = fixture.massPoints[2].policyOrigin;
  b.springs = [
    { p1: a, p2: c, restLength: 6 },
    { p1: a, p2: p, restLength: 6.6 },
    { p1: c, p2: p, restLength: 5.4 },
  ];
  const send = () => packView(w, b.id).packet;
  const packet = send(),
    live = unpackView(packet),
    recorded = unpackRecording(structuredClone(packet));
  for (const current of [w, live, recorded]) {
    const found = observeLife(current, 'unequalBrace');
    assert.equal(found.count, 1);
    assert.equal(found.body.id, b.id);
  }
  assert.equal(live.hasBraceData, true);
  assert.deepEqual(live.development.sites[0].braces, [[2, 0, 1, 6.6, 5.4, 6]]);
  b.springs[2].restLength = 6.6;
  unpackView(send(), live);
  assert.equal(observeLife(live, 'unequalBrace').count, 0);
  assert.equal(observeLife(recorded, 'unequalBrace').count, 1);
});
