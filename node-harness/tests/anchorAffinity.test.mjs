import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import {
  cleanSite, expression, markSites, mutateSites,
} from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import {
  duplicateGrow, validGrowthTiming,
} from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const gene = { id: 'site-2-1', seed: 823, fidelity: 0, anchorAffinity: 1 };
const core = { policyOrigin: 'locus/1/1' };
const cell = (stem) => ({ policyOrigin: 'dev/' + stem + '/tip/1/links', branchDepth: 2 });
const run = (seed, f) => withRandomSource(mulberry32(seed), f);

test('only the preceding paid use can bias one proposal, even after loss or a compact address', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 67;
    const high = cell('site-2-1/4/2/0'), low = cell('site-2-1/4/0/0');
    high.policyOrigin = 'dev/site-2-1/4/2/0/tip/1/~1-90721aff093de740';
    const noise = [cell('site-2-1/4/3/1'), cell('site-2-10/4/4/0'), cell('site-2-1/3/5/0')];
    const build = (...points) => ({
      massPoints: [core, ...noise, ...points],
      growthProgramState: { siteUses: new Map([[gene.id, 5]]) },
    });
    const select = (body, limit = 3, allele = gene) =>
      withRandomSource(() => assert.fail('placement RNG advanced'), () =>
        expression(body, allele).revisit(core, limit));
    assert.equal(select(build()), core);
    assert.equal(select(build(low, high)), high);
    assert.equal(select(build(high, low)), high);
    assert.equal(select(build(low, high, { ...high })), core);
    assert.equal(select(build(high), 2), core);
    assert.equal(select(build(high), Infinity), high);
    assert.equal(select(build(low, { ...high, detached: true })), low);
    assert.equal(select(build(high), 3, { ...gene, anchorAffinity: 0 }), core);
    const subject = build(high);
    assert.equal(select(subject), high);
    assert.equal(select(subject), core);
    assert.equal(subject.growthProgramState.siteUses.get(gene.id), 5);
    assert.equal(select(subject), high);
    let weak = 0, strong = 0;
    for (let seed = 0; seed < 256; seed++) {
      const prefer = (anchorAffinity) => select(build(high), 3, { ...gene, seed, anchorAffinity }) === high;
      const a = prefer(0.2), b = prefer(0.8);
      assert.equal(a, prefer(0.2));
      assert.ok(!a || b);
      weak += a;
      strong += b;
    }
    assert.ok(weak > 0 && weak < strong && strong < 256);
  }));

test('mutation, loss and duplication keep the parental site and other birth draws intact', () =>
  withDevelopmentFamily(() => {
    const source = [{ op: 'GROW', site: { ...gene, anchorAffinity: 0.5 } }];
    source.push(duplicateGrow(source, () => 0));
    for (const method of ['fertilize', 'reproduce']) {
      const recent = organismDraws(57)[method], now = recent(3, 21);
      const old = organismDraws(57)[method](3, 21);
      const a = structuredClone(source), b = structuredClone(source);
      config.EVOLUTION_RULES = 66;
      assert.equal(cleanSite(gene).anchorAffinity, undefined);
      mutateSites(a, 1, 0.2, old);
      config.EVOLUTION_RULES = 67;
      mutateSites(b, 1, 0.2, now);
      assert.notEqual(b[0].site.anchorAffinity, b[1].site.anchorAffinity);
      for (const [i, op] of b.entries()) {
        assert.notEqual(op.site.anchorAffinity, 0.5);
        assert.deepEqual({ ...op.site, anchorAffinity: 0.5 }, a[i].site);
      }
      for (let i = 0; i < 8; i++) {
        assert.equal(old(), now());
        for (const key of ['growthTurns', 'growthShape', 'motorReadouts', 'coreInputs'])
          assert.equal(old[key](), now[key]());
      }
      assert.equal(recent(3, 21).growthAnchor(), organismDraws(57)[method](3, 21).growthAnchor());
      const body = { id: 11, growthGenome: { growthProgram: b } };
      markSites(body, () => assert.fail());
      assert.notEqual(b[0].site.id, b[1].site.id);
      assert.equal(validGrowthTiming(body, 67), true);
      assert.equal(validGrowthTiming(body, 66), false);
      for (const bad of [Infinity, NaN, null, -0.1, 1.1, '1']) {
        b[0].site.anchorAffinity = bad;
        assert.equal(validGrowthTiming(body, 67), false);
      }
      b[0].site.anchorAffinity = 1;
      b[0].op = 'WAIT';
      assert.equal(validGrowthTiming(body, 67), false);
    }
    const program = [{ op: 'GROW', site: { ...gene, anchorAffinity: 0.1 } }];
    const draw = () => 0;
    draw.growthAnchor = () => 0;
    mutateSites(program, 1, 0.25, draw);
    assert.equal(program[0].site.anchorAffinity, undefined);
    draw.growthAnchor = () => 0.75;
    mutateSites(program, 1, 0.25, draw);
    assert.equal(program[0].site.anchorAffinity, 0.125);
    assert.equal(source[0].site.anchorAffinity, 0.5);
  }));

// Isolate one-cell builds on a stationary scaffold. No module can extend
// its own tip here. Only separate, paid, fully matured builds are counted.
function fixture() {
  config.EVOLUTION_RULES = 67;
  const b = run(2, () => new Founder(65, 300, 215));
  const g = b.growthGenome, op = g.growthProgram.find((o) => o.site);
  g.growthProgram = [op];
  Object.assign(op.site, { fidelity: 1, anchorAffinity: 1 });
  g.growthStages = [];
  g.growthChancePerTick = 1;
  g.nodesPerGrowthWeights = [{ count: 1, weight: 1 }];
  Object.assign(g.growthPlan, {
    appendageBias: 1, bend: 0.04, continuation: 0, branchDepthCap: 5, symmetryMode: 'none',
  });
  return b;
}
function build(b, seed) {
  const random = mulberry32(seed), prior = b.totalGrowthEnergySpent;
  const n = b.massPoints.length;
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  let calls = 0;
  const paid = withRandomSource(() => { calls++; return random(); }, () => b._attemptGrowthStep(1 / 60, null));
  assert.ok(paid && b.maturation);
  assert.equal(b.massPoints.length, n + 1);
  assert.equal(b.maturation.pending.length, 0);
  const cost = b.maturation.perCell;
  assert.ok(cost > 0);
  assert.equal(b.totalGrowthEnergySpent, prior + cost);
  for (let i = 0; b.maturation && i < 300; i++) advanceMaturation(b, 1 / 60, config);
  assert.equal(b.maturation, null);
  return { calls, point: b.massPoints[n], anchor: b.springs.at(-1).p1 };
}
test('paid extensions follow the living material, with the same draws through an unobstructed build', () =>
  withDevelopmentFamily(() => {
    const b = fixture();
    const first = build(b, 3279);
    const original = decodeBody(encodeBody(b), {});
    delete original.growthGenome.growthProgram[0].site.anchorAffinity;
    const c = build(original, 1001), a = build(b, 1001);
    assert.equal(c.calls, a.calls);
    assert.equal(c.point.branchDepth, 1);
    assert.equal(a.point.branchDepth, 2);
    assert.equal(a.anchor, first.point);
    for (const seed of [1002, 1003]) {
      const last = b.massPoints.at(-1);
      const next = build(b, seed);
      assert.equal(next.anchor, last);
      assert.equal(next.point.branchDepth, last.branchDepth + 1);
    }
    assert.ok(b.massPoints.at(-1).materialProof);
    const restored = decodeBody(encodeBody(b), {});
    for (const body of [b, restored]) {
      const before = body.massPoints.at(-1);
      assert.equal(build(body, 1004).anchor, before);
    }
    assert.deepEqual(encodeBody(b), encodeBody(restored));
    const child = run(41, () => new SoftBody(-1, 300, 215, b));
    const op = child.growthGenome.growthProgram[0];
    assert.deepEqual(op.site, b.growthGenome.growthProgram[0].site);
    assert.notEqual(op.site, b.growthGenome.growthProgram[0].site);
    assert.ok(!child.growthProgramState?.siteUses?.size);
  }));
test('a reef or unavailable energy cannot be bypassed by a preferred support', () =>
  withDevelopmentFamily(() => {
    const b = fixture();
    build(b, 3279);
    const n = b.massPoints.length, spent = b.totalGrowthEnergySpent;
    const site = b.growthGenome.growthProgram[0].site;
    const reefs = { visible: () => [{ x: 300, y: 215, radius: 1000 }] };
    for (const obstacle of [true, false]) {
      b.growthCooldownRemaining = 0;
      b.growthGenome.minEnergyRatioToGrow = 0;
      b.creatureEnergy = obstacle ? b.currentMaxEnergy : 1e-6;
      assert.equal(run(1001, () => b._attemptGrowthStep(1 / 60, obstacle ? { reefs } : null)), false);
      assert.equal(b.totalGrowthEnergySpent, spent);
      assert.equal(b.massPoints.length, n);
      assert.equal(b.growthProgramState.siteUses.get(site.id), 1);
    }
    assert.ok(b.growthSuppressedByPlacement > 0 && b.growthSuppressedByEnergy > 0);
  }));

test('founders, offspring, drift and restored embryos follow the program parent, including pollen', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 67, gpu: false });
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  const values = new Map();
  const allele = (b) => b.growthGenome.growthProgram[0].site.anchorAffinity;
  for (const b of w.population) {
    const value = allele(b);
    assert.ok(value >= 0 && value <= 1);
    values.set(b.id, value);
  }
  assert.ok(new Set(values.values()).size > 30);
  const parent = (b) => b.pollenParentId == null || b.alleleSource?.frame === b.pollenParentId
    ? b.parentBodyId : b.pollenParentId;
  function inspect(world) {
    let grains = 0, seeds = 0, paternal = 0;
    for (const b of world.population) assert.equal(allele(b), values.get(b.id));
    for (const m of world.dispersal.motes) {
      if (m.kind === 'pollen') {
        grains++;
        assert.equal(allele(m.donor.genome), values.get(m.donor.record.id));
      } else {
        seeds++;
        const b = decodeBody(seedFrame(m, encodeBody), {});
        assert.equal(allele(b), values.get(parent(b)));
        if (parent(b) === b.pollenParentId) paternal++;
        assert.ok(!b.growthProgramState?.siteUses?.size);
      }
    }
    assert.ok(grains && seeds && paternal);
  }
  for (let i = 0; i < 420; i++) {
    w.step();
    for (const b of w.population) if (!values.has(b.id)) {
      assert.equal(allele(b), values.get(parent(b)));
      values.set(b.id, allele(b));
    }
  }
  assert.ok(w.births > 0);
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  inspect(w);
  inspect(copy);
  async function advance(world) {
    for (let i = 0; i < 100; i++) world.step();
    const h = createHash('sha256');
    for await (const block of checkpointFrames(world)) h.update(block);
    return h.digest('hex');
  }
  assert.equal(await advance(w), await advance(copy));
  const grain = copy.dispersal.motes.find((m) => m.kind === 'pollen');
  grain.donor.genome.growthGenome.growthProgram[0].site.anchorAffinity = 1.001;
  await assert.rejects(loadFrames(checkpointFrames(copy), undefined, { gpu: false }), /checkpoint/);
});
