import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import {
  armOrigin,
  armGroup,
  differentRoles,
  armLegend,
  armRings,
} from '../../sim-server/public/observatory/armOrigins.mjs';

const origin = 2 ** 37 + 97;
function carrier(id, role = 1, region = 0) {
  const blueprintPoints = [0, 17, 18, -33, -34].map((frameSite, i) => ({
    policyLocus: 'locus/' + (i < 3 ? 2 : origin) + '/' + i,
    frameSite,
  }));
  return {
    id,
    blueprintPoints,
    observation: { regionId: region },
    massPoints: blueprintPoints.map(({ policyLocus }, i) => ({
      nodeType: [3, 5, 2, 5, role][i],
      policyOrigin: policyLocus,
    })),
  };
}
test('a copied position outlasts the original, ordinal changes and the loss of its counterpart', () => {
  const b = carrier(origin + 1);
  assert.equal(armOrigin(b, 44), origin);
  assert.deepEqual(differentRoles(b), [2, 2, 4, 1]);
  b.massPoints.shift();
  b.massPoints.reverse();
  const pair = differentRoles(b);
  assert.deepEqual(pair, [2, 2, 0, 1]);
  assert.match(armLegend(pair), /Original · Chloroplast 3.*Copy · Mouth 1/);
  assert.equal(
    armRings(
      pair,
      [
        [0, 2, 1],
        [0, 4, 1],
        [0, 6, 1],
      ],
      10,
    ).match(/<circle /g).length,
    2,
  );
  b.massPoints[2].detached = true;
  assert.equal(differentRoles(b), null);
  b.blueprintPoints.splice(0, 4);
  assert.equal(armOrigin(b, 44), origin);
  b.massPoints = [];
  assert.equal(armOrigin(b, 44), origin);
  assert.equal(differentRoles(b), null);
  b.blueprintPoints = [];
  assert.equal(armOrigin(b, 44), null);
});
test('no original placement, unrelated new locus or inconsistent secondary rays pass for a new arm', () => {
  const b = carrier(origin);
  const [a, c] = b.blueprintPoints.slice(-2);
  a.policyLocus = 'locus/43/3';
  c.policyLocus = 'locus/43/4';
  assert.equal(armOrigin(b, 44), null);
  b.blueprintPoints.push({ policyLocus: 'locus/' + origin + '/9' });
  assert.equal(armOrigin(b, 44), null);
  c.policyLocus = 'locus/44/4';
  assert.equal(armOrigin(b, 44), null);
  a.policyLocus = 'locus/44/3';
  assert.equal(armOrigin(b, 44), 44);
  a.policyLocus = c.policyLocus = 'locus/' + (origin + 1) + '/3';
  assert.equal(armOrigin(b, 44), null);
  a.policyLocus = 'embryo/5';
  assert.equal(armOrigin(b, 44), null);
});
test('region counts include living carriers and next visits every ID, even after the source is gone', () => {
  const a = carrier(origin, 2),
    b = carrier(origin + 1),
    c = carrier(origin + 2, 2, 1);
  const w = { rules: 88, founders: 44, population: [c, b, a] };
  assert.deepEqual(armGroup(w, b), { source: origin, count: 3, regions: 2, next: c.id, pair: [2, 2, 4, 1] });
  assert.equal(armGroup(w, c).next, a.id);
  w.population.pop();
  assert.equal(armGroup(w, c).next, b.id);
  assert.equal(armGroup(w, b).count, 2);
});
test('both modes survive a recording, filtered search, older packets and reused display objects', async (t) => {
  const w = await createBasin({ seed: 1321, rules: 88, gpu: false });
  t.after(() => w.dispose());
  const apply = (b, trial) => {
    b.id = trial.id;
    for (let i = 0; i < b.massPoints.length; i++) {
      const p = b.blueprintPoints[i],
        q = b.massPoints[i];
      delete p.frameSite;
      if (i >= 5) continue;
      Object.assign(p, trial.blueprintPoints[i]);
      q.policyOrigin = p.policyLocus;
      q.nodeType = trial.massPoints[i].nodeType;
    }
  };
  const bodies = w.population.filter((b) => b.massPoints.length >= 5);
  const [a, b, c] = bodies;
  apply(a, carrier(origin, 2));
  apply(b, carrier(origin + 1));
  apply(c, carrier(origin + 2, 2));
  a.planChange = { duplication: { mirrored: true, copies: 2, rows: 2 } };
  for (const p of c.blueprintPoints) if (p.frameSite < 0) p.frameSite *= -1;
  b.observation.regionId = 1;
  const { packet } = packView(w);
  const live = unpackView(packet),
    film = unpackRecording(structuredClone(packet));
  for (const world of [w, live, film]) {
    assert.equal(observeLife(world, 'duplicatedArm').body.id, origin);
    assert.equal(observeLife(world, 'armCarrier').count, 2);
    assert.equal(observeLife(world, 'armRoles').body.id, b.id);
    assert.equal(observeLife(world, 'armRoles', 1).count, 1);
    assert.equal(observeLife(world, 'armRoles', 0).count, 0);
  }
  assert.ok(film.population.every((b) => !b.shape));
  const old = { ...packet };
  delete old.armOrigins;
  unpackView(old, live);
  assert.equal(live.hasArmOrigins, false);
  assert.equal(observeLife(live, 'armCarrier').count, 0);
  assert.equal(observeLife(film, 'armCarrier').count, 2);
  assert.equal(observeLife(live, 'duplicatedArm').count, 1);
  for (const broken of [
    [0],
    [0, origin, 0, origin],
    [w.population.length, origin],
    [-1, origin],
    [0, 1],
    [0, origin + 100],
    [0, Infinity],
    {},
  ])
    assert.throws(() => unpackRecording({ ...packet, armOrigins: broken }), /Invalid copied arm origins/);
});
