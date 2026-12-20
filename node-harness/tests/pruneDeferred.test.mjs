import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { pruneDeferred } from '../../sim-server/public/full-sim/js/classes/pruneDeferred.mjs';
import { mapColumns } from '../../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { captureDormant } from '../../sim-server/public/full-sim/js/classes/dormantCore.mjs';
import { NodeType, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { collectProofs } from '../../sim-server/public/full-sim/js/engine/materialIdentity.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const run = (seed, work) => withRandomSource(mulberry32(seed), work);
const policy = (b) => b.brain.brainNode.neuronData;
const pending = (inputs, outputs = []) => ({
  width: 1,
  inputs: new Map(inputs.map((name) => [name, [0.02, 0.125]])),
  outputs: new Map(outputs.map((name) => [name, [0, 0, 0, 0.125]])),
});

// A real paid, three-slot branch with its last two cells still in the
// maturation queue. Only the diagnostic inherited coefficient is supplied.
function queued(rules) {
  config.EVOLUTION_RULES = rules;
  const b = run(3, () => new Founder(654321, 300, 215));
  const g = b.growthGenome;
  Object.assign(g, {
    growthStages: [],
    growthChancePerTick: 1,
    minEnergyRatioToGrow: 0,
    growthCooldownTicks: 1,
    nodesPerGrowthWeights: [{ count: 3, weight: 1 }],
    distanceRangeWeights: [{ key: 'near', min: 4, max: 9, weight: 1 }],
  });
  Object.assign(g.growthPlan, {
    symmetryMode: 'none',
    appendageBias: 1,
    branchDepthCap: 3,
    bend: 0.1,
    extension: 1.05,
    taper: 0.85,
    continuation: 1,
  });
  g.growthProgram[0].site.fidelity = 1;
  g.growthProgram[0].patternPeriod = 1;
  assert.ok(grow(b, 3280));
  const tip = b.maturation.pending.at(-1).point;
  assert.ok(tip.materialProof);
  const key = 'organ/' + tip.policyOrigin + '/' + tip.nodeType + '/Local light';
  policy(b).pendingGrowth = pending([key]);
  policy(b).pendingProofs = collectProofs([tip]);
  assert.equal(b.growthProgramState.siteUses.get(g.growthProgram[0].site.id), 1);
  return { b, key };
}

test('a paid visit survives obstruction, resume and maturity. An expired queue closes it exactly once', () =>
  withDevelopmentFamily(() => {
    const block = { reefs: { visible: () => [{ x: 300, y: 215, radius: 1000 }] } };
    for (const rules of [38, 40]) {
      const { b, key } = queued(rules);
      for (let i = 0; i < 400 && b.maturation && !b.maturation.waiting; i++)
        b._attemptGrowthStep(1 / 60, block);
      assert.ok(b.maturation?.waiting && policy(b).pendingGrowth.inputs.has(key));
      const saved = encodeBody(b);
      function finish(body, obstruction) {
        run(71, () => {
          for (let i = 0; i < 400 && body.maturation; i++) body._attemptGrowthStep(1 / 60, obstruction);
        });
        assert.equal(body.maturation, null);
        return body;
      }
      const live = finish(b, null);
      const nd = policy(live),
        j = nd.policyLayout.inputs.indexOf(key);
      assert.ok(j >= 0);
      assert.equal(nd.weightsIH[0][j], 0.125);
      assert.equal(nd.deferredChanges, 1);
      assert.equal(nd.pendingGrowth, undefined);
      assert.deepEqual(encodeBody(finish(decodeBody(saved, {}), null)), encodeBody(live));
      const stopped = policy(finish(decodeBody(saved, {}), block));
      assert.equal(stopped.deferredChanges, undefined);
      assert.equal(!!stopped.pendingGrowth, rules === 38);
      assert.equal(!!stopped.pendingProofs, rules === 38);
    }
  }));

const id = (use) => 'dev/site-7-0/' + use + '/0/0/tip/1/11_locus/7/0.5/11_locus/7/1.3';
const sensor = (use) => 'organ/' + id(use) + '/5/Local light';
const pair = (use) => [0, 1].map((i) => id(use) + '/5/SWIMMER/' + i);
const body = () => ({
  growthProgramState: { siteUses: new Map([['site-7-0', 1]]) },
  massPoints: [{ policyOrigin: id(0), nodeType: 5 }],
});

test('a spent visit retires mismatched pose and image rows before another birth can relay them', () => {
  const b = body(); // Visit zero actually built a swimmer instead of the donor's eye.
  const eye = use => mapColumns([{ policyOrigin: id(use), nodeType: NodeType.EYE,
    eyeTargetType: EyeTargetType.PARTICLE }]);
  const rows = [...eye(0), ...eye(1)];
  assert.equal(rows.length, 8);
  const nd = {
    controllerOrigin: 'locus/7/1', biasesH: [0], policyLayout: { inputs: [], outputs: [] },
    pendingGrowth: { ...pending(rows), canRelay: true },
  };
  const dormant = { dormantCore: { width: 1, inputs: new Map(rows.map(k => [k, [0.02]])), outputs: new Map() } };
  b.maturation = { pending: [{}] };
  pruneDeferred(b, nd);
  pruneDeferred(b, dormant);
  assert.deepEqual(captureDormant(nd).inputs, rows);
  assert.deepEqual([...dormant.dormantCore.inputs.keys()], rows);
  b.maturation = null;
  pruneDeferred(b, nd);
  pruneDeferred(b, dormant);
  assert.deepEqual(captureDormant(nd).inputs, eye(1));
  assert.deepEqual([...dormant.dormantCore.inputs.keys()], eye(1));
  b.growthProgramState.siteUses.set('site-7-0', 2);
  pruneDeferred(b, nd);
  pruneDeferred(b, dormant);
  assert.equal(nd.pendingGrowth, undefined);
  assert.equal(captureDormant(nd), undefined);
  assert.equal(dormant.dormantCore, undefined);
});

test('only outer visits expire. A mixed edge can still arrive on a living anchor', () => {
  const b = body();
  const future = 'dev/site-7-1/0/0/0/tip/1/' + id(0).length + '_' + id(0) + '.5/11_locus/7/1.3';
  const edge = id(0) + '/5:' + future + '/3';
  const motors = ['mean', 'scale'].map((suffix) => 'muscle/' + edge + '/' + suffix);
  const eye = 'seen/' + future + '/6/0';
  const local = future + '/unit/1';
  const nd = {
    pendingGrowth: pending([sensor(0), eye, 'strain/' + edge], motors),
    pendingLocal: new Map([
      [id(0) + '/unit/1', {}],
      [local, {}],
    ]),
  };
  pruneDeferred(b, nd);
  assert.deepEqual([...nd.pendingLocal.keys()], [local]);
  assert.deepEqual([...nd.pendingGrowth.inputs.keys()], [eye, 'strain/' + edge]);
  assert.deepEqual([...nd.pendingGrowth.outputs.keys()], motors);
  b.massPoints.length = 0;
  pruneDeferred(b, nd);
  assert.deepEqual([...nd.pendingGrowth.inputs.keys()], [eye]);
  assert.equal(nd.pendingGrowth.outputs.size, 0);
  b.growthProgramState.siteUses.set('site-7-1', 1);
  pruneDeferred(b, nd);
  assert.deepEqual(nd, {});
});

test('ordinary, pair and projected links drop only as a whole and retain their exact support', () => {
  const nd = { pendingGrowth: pending([sensor(0), sensor(1), sensor(2)], [...pair(0), ...pair(2)]) };
  const p = nd.pendingGrowth,
    live = 'organ/locus/7/0/5/Local light';
  p.temporal = {
    inputs: [sensor(0), live, sensor(1), sensor(2)],
    outputs: [...pair(0), ...pair(2)],
    groups: [
      [-1, 0, 1],
      [5, 0, 2, 3],
      [-1, 1, 2],
      [0, 1, 2, 3],
    ],
    links: [0, 2, 1, 2, 0, 2, 2, 2, 0.25, 2, 4, 1, 2, 5, 2, 2, 6, -0.5, 2, 7, 0.75],
  };
  const b = body();
  const unmodified = p.temporal.groups[3];
  pruneDeferred(b, nd);
  assert.deepEqual(unmodified, [0, 1, 2, 3]);
  assert.deepEqual(p.temporal, {
    inputs: [live, sensor(1), sensor(2)],
    outputs: pair(2),
    groups: [
      [-1, 0, 1],
      [0, 0, 1, 2],
    ],
    links: [0, 1, 0.25, 0, 3, -0.5, 0, 4, 0.75],
  });
  const direct = structuredClone(nd);
  direct.pendingGrowth.temporal.links.push(0, 2, 0.875);
  const once = structuredClone(nd);
  pruneDeferred(b, nd);
  assert.deepEqual(nd, once);
  b.growthProgramState.siteUses.set('site-7-0', 2);
  pruneDeferred(b, nd);
  assert.equal(p.temporal, undefined);
  pruneDeferred(b, direct);
  assert.deepEqual(direct.pendingGrowth.temporal, {
    inputs: [sensor(2)],
    outputs: pair(2),
    links: [0, 0, 0.875],
  });
  assert.deepEqual([...p.inputs.keys()], [sensor(2)]);
});

test('retry and WAIT never consume an address. A permanent halt retires all remaining sites', () =>
  withDevelopmentFamily(() => {
    const { b } = queued(40);
    const g = b.growthGenome,
      site = g.growthProgram[0].site.id;
    g.growthProgram.splice(1, 1, { op: 'WAIT', ticks: 1 }, { op: 'HALT' });
    const next = sensor(1).replace('site-7-0', site);
    const nd = policy(b);
    nd.pendingGrowth.inputs.set(next, [0, 0.1]);
    run(12, () => {
      for (let i = 0; i < 400 && b.maturation; i++) b._attemptGrowthStep(1 / 60, null);
      assert.equal(b.maturation, null);
      b.growthProgramState.ip = 0;
      b._attemptGrowthStep(1 / 60, { reefs: { visible: () => [{ x: 300, y: 215, radius: 1000 }] } });
      assert.equal(b.growthProgramState.ip, 1);
      assert.ok(nd.pendingGrowth.inputs.has(next));
      b._attemptGrowthStep(1 / 60, null);
      b._attemptGrowthStep(1 / 60, null);
      assert.equal(b.growthProgramState.siteUses.get(site), 1);
      assert.ok(nd.pendingGrowth.inputs.has(next));
      b._attemptGrowthStep(1 / 60, null);
      assert.ok(b.growthProgramState.halted);
      assert.equal(nd.pendingGrowth, undefined);
    });
  }));
