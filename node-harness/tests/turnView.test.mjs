import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { hasVariedTurns } from '../../sim-server/public/observatory/turnView.mjs';
import { inspectJoints } from '../../sim-server/public/observatory/jointAngle.mjs';
import { jointPanel } from '../../sim-server/public/observatory/hingeTrace.mjs';
import { inspectSites } from '../../sim-server/public/observatory/growthSites.mjs';
import {
  packView,
  unpackView,
  unpackRecording,
  activityBytes,
} from '../../sim-server/public/observatory/viewPacket.mjs';

const site = 'site-12-1';
const unit = Math.PI / 180;
const rest = (n) => ({ cos: -Math.cos(unit * n), sin: -Math.sin(unit * n) });
function sample(body = {}) {
  const points = (body.massPoints ??= Array.from({ length: 4 }, () => ({})));
  const [a, c, p, q] = points;
  a.policyOrigin = 'locus/12/0';
  c.policyOrigin = 'locus/12/1';
  body.blueprintPoints ??= [a, c].map((r) => ({ policyLocus: r.policyOrigin }));
  for (const [i, point] of [a, c, p, q].entries()) {
    point.pos ??= { x: i, y: 0 };
    point.nodeType ??= 3;
  }
  for (const [i, tip] of [p, q].entries()) {
    tip.policyOrigin = 'dev/' + site + '/2/' + i + '/0/tip/1/12_locus/12/0.3/12_locus/12/1.3';
    tip.branchDepth = i + 1;
  }
  body.growthGenome = {
    growthPlan: { bend: -13 * unit },
    growthProgram: [{ op: 'GROW', site: { id: site, turnDrift: 6 * unit, turnGradient: -4 * unit } }],
  };
  body.growthProgramState = { siteUses: new Map([[site, 3]]) };
  body.bends = [
    { a, c, b: p, ...rest(-9), k: 50 },
    { a: c, c: p, b: q, ...rest(-11), k: 50 },
  ];
  return body;
}

test('only two mature primary tips with distinct measured rest turns qualify', () => {
  const b = sample(),
    joint = b.bends[1];
  assert.ok(hasVariedTurns(b));
  b.maturation = { active: { point: joint.b, elapsed: 1, seconds: 2 } };
  assert.equal(hasVariedTurns(b), false);
  assert.equal(inspectJoints(b)[1].stage, 0.5);
  delete b.maturation;
  joint.b.pos.y = 42;
  Object.assign(joint, rest(-9 + 1e-9));
  assert.equal(hasVariedTurns(b), false);
  Object.assign(joint, rest(-11));
  const origin = joint.b.policyOrigin;
  for (const other of [
    origin.replace('/0/tip/', '/1/tip/'),
    origin.replace('/tip/', '/brace/'),
    origin.replace('/2/1/', '/3/1/'),
    'locus/12/2',
    'dev/site-14-0/0/0/0/brace/1/' + origin,
  ]) {
    joint.b.policyOrigin = other;
    assert.equal(hasVariedTurns(b), false);
    assert.equal(inspectJoints(b)[1].turn, undefined);
  }
  joint.b.policyOrigin = origin;
  b.bends.pop();
  assert.equal(hasVariedTurns(b), false);
});

test('explain reuse and depth only when the recorded angle agrees, including saturation', () => {
  const b = sample();
  const sites = inspectSites(b),
    rows = inspectJoints(b);
  assert.deepEqual(
    rows.map((r) => r.turn.depth),
    [1, 2],
  );
  const html = jointPanel(rows, rows[1].key, sites);
  assert.match(html, /Site 1 · Build 3 · Depth 2/);
  assert.match(html, /Rest -11°/);
  assert.match(html, /Body <b>-13°.*Reuse <b>\+4°.*Depth <b>-2°/);
  assert.equal(html.match(/class="turnBreakdown"/g).length, 1);
  const old = rows.map(({ turn, ...r }) => r);
  const plain = jointPanel(old, old[1].key, sites);
  assert.match(plain, /Site 1 · Build 3/);
  assert.doesNotMatch(plain, /Depth|turnBreakdown/);
  assert.doesNotMatch(jointPanel(old, old[1].key), /Site 1/);
  b.growthGenome.growthPlan.bend = 89 * unit;
  assert.equal(inspectJoints(b)[1].turn, undefined);
  Object.assign(b.bends[1], rest(90));
  assert.match(jointPanel(inspectJoints(b), rows[1].key, sites), /Limited to 90°/);
});

test('one optional bit survives both recording and live transfer and clears on reuse', async (t) => {
  const w = await createBasin({ seed: 7319, gpu: false, rules: 53 });
  t.after(() => w.dispose());
  const b = sample(w.population.findLast((b) => b.massPoints.length >= 4));
  const send = () => packView(w, b.id).packet;
  const packet = send(),
    live = unpackView(packet),
    recorded = unpackRecording(structuredClone(packet));
  const n = w.population.length;
  assert.equal(packet.counts.activities - activityBytes(n, 52), Math.ceil(n / 8));
  for (const world of [w, live, recorded]) {
    const hit = observeLife(world, 'variedTurns');
    assert.equal(hit.count, 1);
    assert.equal(hit.body.id, b.id);
  }
  assert.ok(live.hasTurnData && recorded.hasTurnData);
  assert.equal(live.development.joints[1].turn.depth, 2);
  Object.assign(b.bends[1], rest(-9));
  unpackView(send(), live);
  assert.equal(observeLife(live, 'variedTurns').count, 0);
  assert.equal(observeLife(recorded, 'variedTurns').count, 1);
  const old = await createBasin({ seed: 7319, gpu: false, rules: 52 });
  t.after(() => old.dispose());
  const legacy = packView(old).packet;
  legacy.meta.rules = 53;
  const earlier = unpackView(legacy);
  assert.equal(earlier.hasTurnData, false);
  assert.equal(earlier.hasBraceData, true);
});
