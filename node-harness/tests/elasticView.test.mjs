import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { inspectJoints } from '../../sim-server/public/observatory/jointAngle.mjs';
import {
  jointPanel,
  hingePlot,
  pinnedBend,
  restMark,
} from '../../sim-server/public/observatory/hingeTrace.mjs';
import { followJoint } from '../../sim-server/public/observatory/jointFilm.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

function sample() {
  const massPoints = [
    [-1, 0],
    [0, 0],
    [0, -2],
    [2, 1],
  ].map(([x, y], i) => ({
    pos: { x, y },
    policyOrigin: i < 3 ? 'locus/7/' + i : 'dev/site-7-1/0/0/0/tip',
  }));
  const blueprintPoints = massPoints.slice(0, 3).map((p) => ({ policyLocus: p.policyOrigin }));
  const [a, c, b, tip] = massPoints;
  const bends = [
    { a, c, b, cos: 0, sin: -1, k: 12 },
    { a, c, b: tip, cos: -1, sin: 0, k: 82 },
  ];
  const maturation = { active: { point: tip, elapsed: 0.5, seconds: 2 } };
  return { id: 15, massPoints, blueprintPoints, bends, maturation };
}

test('the rest marker rotates in the material frame and keeps the current arm length', () => {
  const body = sample();
  const [frame, grown] = inspectJoints(body);
  assert.equal(frame.grown, false);
  assert.equal(grown.grown, true);
  assert.equal(grown.stage, 0.25);
  assert.equal(frame.signed, -90);
  assert.equal(frame.rest, 90);
  const html = jointPanel([frame, grown], grown.key);
  assert.match(html, /25% grown/);
  assert.match(html, /Rest \+90°.*Now -90°/);
  assert.ok(html.includes('data-hinge="' + grown.key + '" aria-pressed="true"'));
  function check(x, y) {
    const mark = restMark(pinnedBend({}, body, frame.key));
    assert.ok(Math.abs(mark.x - x) < 1e-12 && Math.abs(mark.y - y) < 1e-12);
  }
  check(0, 2);
  for (const p of body.massPoints) p.pos = { x: 12 - p.pos.y, y: 4 + p.pos.x };
  check(10, 4);
  body.massPoints[2].pos.x += 1;
  check(9, 4);
  assert.equal(restMark({ angle: 2 }), null);
  const nodes = {};
  const plot = hingePlot({
    querySelector(k) {
      return (nodes[k] ??= {
        setAttribute(k, v) {
          this[k] = v;
        },
      });
    },
  });
  plot({ tick: 5 }, body, frame.key);
  assert.equal(nodes['.rest'].d, 'M1 13.50H179');
  assert.match(nodes.small.textContent, /Rest \+90°/);
});

test('a recording stays with one joint across reorder and never jumps after loss', () => {
  const b = sample(),
    follow = followJoint(2);
  const initial = follow({}, b);
  assert.throws(() => followJoint(3)({}, b), /absent/);
  b.massPoints.reverse();
  b.bends.reverse();
  const rows = inspectJoints(b);
  const world = { buffers: [], selectedId: b.id, development: { joints: rows } };
  const again = follow(world, b);
  assert.equal(again.pin, initial.pin);
  assert.notEqual(again.right, initial.right);
  assert.equal(pinnedBend(world, b, again.pin).b, b.massPoints[0]);
  assert.equal(pinnedBend({ ...world, selectedId: 2 }, b, again.pin), null);
  assert.throws(() => follow({ ...world, selectedId: 2 }, b), /Missing joint detail/);
  const gone = rows.shift();
  assert.equal(follow(world, b).lost, true);
  rows.push(gone);
  assert.equal(follow(world, b).lost, true);
  assert.equal(follow(world, null).alive, false);
});

test('elastic joint finder sends one bit and only the selected body carries angles', async (t) => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 41 });
  t.after(() => w.dispose());
  for (let i = 0; i < 600; i++) w.step();
  const hit = observeLife(w, 'elastic');
  assert.ok(hit.count > 1 && hit.count < w.population.length);
  const b = hit.body,
    before = encodeBody(b);
  const { packet, transfer } = packView(w, b.id);
  const n = w.population.length;
  assert.equal(packet.counts.activities, n + 7 * Math.ceil(n / 8));
  const remote = unpackView(structuredClone(packet, { transfer }));
  assert.deepEqual(remote.development.joints, inspectJoints(b));
  assert.equal(observeLife(remote, 'elastic').count, hit.count);
  for (const body of w.population) {
    const view = remote.living.get(body.id);
    assert.equal(view.elastic, !!body.bends?.length);
    assert.equal(view.bends, undefined);
  }
  const key = remote.development.joints[0].key;
  assert.ok(pinnedBend(remote, remote.living.get(b.id), key));
  assert.deepEqual(encodeBody(b), before);
  for (const body of w.population) body.bends = null;
  unpackView(packView(w, null, remote.buffers).packet, remote);
  assert.equal(observeLife(remote, 'elastic').count, 0);
  assert.equal(remote.development, null);
});
