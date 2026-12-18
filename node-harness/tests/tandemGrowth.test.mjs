import test from 'node:test';
import assert from 'node:assert/strict';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { inheritedSites } from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import { editProgram, planGrowCopy } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const run = (seed, work) => withRandomSource(mulberry32(seed), work);
const founder = () => run(13, () => new Founder(65, 300, 215));

test('tandem placement follows the chosen source, keeping jump destinations and independent alleles', () => {
  const source = {
    op: 'GROW',
    attempts: 42,
    patternPeriod: 2,
    site: { id: 'site-4-2', seed: 0, fidelity: 1 },
  };
  const jump = { op: 'IF_REG_GOTO', reg: 1, gte: 2, line: 3 };
  const back = { op: 'GOTO', line: 2 };
  const p = [{ op: 'GROW', site: { id: 'site-4-0' } }, jump, source, back];
  const { index, instruction } = planGrowCopy(p, 0, true, () => 0.9);
  assert.equal(index, 3);
  assert.deepEqual(instruction, { ...source, site: { ...source.site, id: null } });
  editProgram(p, index, instruction);
  assert.equal(p[jump.line], back);
  assert.equal(p[back.line], source);
  instruction.site.seed = 1;
  assert.equal(source.site.seed, 0);
  editProgram(p, index);
  assert.equal(p[jump.line], back);
  assert.equal(p[back.line], source);
});

test('terminal sources and dispersed copies retain every uniform position, including before the source', () => {
  const source = { op: 'GROW', site: { id: 'site-2-0' } };
  assert.equal(
    planGrowCopy([{ op: 'GROW' }], 0, true, () => assert.fail()),
    null,
  );
  for (let i = 0; i <= 2; i++) {
    assert.equal(planGrowCopy([{ op: 'WAIT', ticks: 1 }, source], i, true, () => 0).index, i);
    assert.equal(planGrowCopy([source, { op: 'GOTO', line: 0 }], i, false, () => 0).index, i);
  }
});

test('real mutation retains dispersed copies and splits the old copy draw without changing the RNG stream', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 45;
    const b = founder();
    Object.assign(b.growthGenome.growthProgram[0], { attempts: 24, patternPeriod: 2 });
    const prior = structuredClone(b.growthGenome.growthProgram);
    config.GLOBAL_MUTATION_RATE_MODIFIER = 0.8;
    function variant(seed, rules) {
      config.EVOLUTION_RULES = rules;
      const rng = mulberry32(seed);
      const { genome } = withRandomSource(rng, () => b._mutateGrowthGenomeFromParent(b.growthGenome));
      const index = genome.growthProgram.findIndex((op) => op.site?.id === null);
      return { index, rng: rng.getState(), program: genome.growthProgram };
    }
    // Real draws from the two halves of the copy interval and both ends of the old slot range.
    for (const [seed, before, after] of [
      [487, 2, 1],
      [1536, 0, 1],
      [525, 2, 2],
      [986, 0, 0],
    ]) {
      const a = variant(seed, 45),
        b = variant(seed, 46);
      assert.equal(a.index, before);
      assert.equal(b.index, after);
      assert.equal(a.rng, b.rng);
      assert.equal(b.program[b.index].site.seed, prior[0].site.seed);
      assert.equal(
        b.program.find((x) => x.op === 'GOTO').line,
        b.program.findIndex((x) => x.site?.id === prior[0].site.id),
      );
      assert.equal(b.program[b.index].site.copiedFrom, prior[0].site.id);
      assert.ok(!('copiedFrom' in a.program[a.index].site));
      delete b.program[b.index].site.copiedFrom;
      if (before === after) assert.deepEqual(b, a);
    }
    assert.deepEqual(b.growthGenome.growthProgram, prior);
    config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
    assert.deepEqual(variant(487, 45), variant(487, 46));
    assert.equal(variant(487, 46).index, -1);
  }));

test('a dormant tandem embryo keeps the original address and pays the copy independently after replay', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 46;
    const parent = founder(),
      id = parent.growthGenome.growthProgram[0].site.id;
    const child = run(44, () => new SoftBody(-1, 300, 215, parent));
    const p = child.growthGenome.growthProgram;
    Object.assign(p[0], { attempts: 24, patternPeriod: 2 });
    const { index, instruction } = planGrowCopy(p, 0, true, () => 0);
    instruction.site.copiedFrom = id;
    editProgram(p, index, instruction);
    setOrganLoci(child);
    assert.equal(instruction.site.id, null);
    const inherited = inheritedSites(child);
    const key = (site) => 'dev/' + site + '/0/0/0/tip/-1/1_' + child.blueprintPoints[0].policyLocus + '.2';
    const mote = restSeed({}, child),
      woken = decodeBody(seedFrame(mote, encodeBody), {});
    const bodies = [mote.embryo, woken];
    for (const b of bodies) {
      b.id = 77;
      withRandomSource(
        () => assert.fail('no new draw on admission'),
        () => setOrganLoci(b, true),
      );
      const g = b.growthGenome,
        [original, copy] = g.growthProgram;
      assert.equal(original.site.id, id);
      assert.equal(copy.site.id, 'site-77-1');
      assert.equal(copy.site.copiedFrom, id);
      assert.ok(inherited(key(id)) && !inherited(key(copy.site.id)));
      assert.equal(copy.attempts, 24);
      assert.equal(copy.patternPeriod, 2);
      // A stationary, fed fixture makes both payments observable without helping placement.
      Object.assign(g, {
        growthStages: [],
        growthChancePerTick: 1,
        minEnergyRatioToGrow: 0,
        growthCooldownTicks: 1,
        nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
      });
      b.creatureEnergy = b.currentMaxEnergy;
      run(131, () => {
        for (let i = 0; i < 100 && b.growthEventsCompleted < 2; i++) b._attemptGrowthStep(1 / 60, null);
      });
      assert.deepEqual(
        [...b.growthProgramState.siteUses],
        [
          [id, 1],
          [copy.site.id, 1],
        ],
      );
      assert.ok(b.totalGrowthEnergySpent > 0 && b.creatureEnergy < b.currentMaxEnergy);
      for (const site of [id, copy.site.id])
        assert.ok(b.massPoints.some((point) => point.policyOrigin?.startsWith('dev/' + site + '/')));
    }
    assert.deepEqual(encodeBody(bodies[0]), encodeBody(bodies[1]));
    assert.equal(parent.growthGenome.growthProgram.length, 2);
  }));
