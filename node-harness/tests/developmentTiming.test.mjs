import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { inheritedSites } from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import {
  attempts,
  duplicateGrow,
  editProgram,
  varyAttempts,
  validGrowthTiming,
} from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const run = (seed, f) => withRandomSource(mulberry32(seed), f);
function fixture(work) {
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 34;
    const b = run(13, () => new Founder(65, 300, 215));
    b.creatureEnergy = b.currentMaxEnergy;
    b.growthGenome.growthProgram[1] = { op: 'HALT' };
    work(b, b.growthGenome.growthProgram);
  });
}
const step = (b, reefs = null) => b._attemptGrowthStep(1 / 60, reefs ? { reefs } : null);
function forceChance(b) {
  for (const g of [b.growthGenome, ...b.growthGenome.growthStages.map((x) => x.profile)]) {
    g.growthChancePerTick = 1;
    g.minEnergyRatioToGrow = 0;
  }
}
test('only a GROW visit can spend an attempt, including unsuccessful energy and chance checks', () =>
  fixture((b, p) => {
    p[0].attempts = 3;
    b.growthCooldownRemaining = 2;
    assert.ok(!step(b) && !step(b));
    assert.equal(b.growthProgramState, null);
    b.creatureEnergy = 0;
    assert.equal(step(b), false);
    const s = b.growthProgramState;
    assert.equal(s.growRemaining, 2);
    assert.equal(s.ip, 0);
    b.creatureEnergy = b.currentMaxEnergy;
    withRandomSource(
      () => 0.999,
      () => {
        step(b);
        step(b);
      },
    );
    assert.deepEqual(
      [s.ip, s.growRemaining, s.opCounts.GROW, b.growthSuppressedByEnergy, b.growthSuppressedByChanceRoll],
      [1, 0, 3, 1, 2],
    );
    step(b);
    assert(s.halted);
    assert.equal(b.totalGrowthEnergySpent, 0);
    assert.equal(s.siteUses, undefined);
  }));
test('reef veto, insufficient payment and a timeout leave no new material or free site use', () => {
  for (const reef of [true, false])
    fixture((b, p) => {
      forceChance(b);
      p[0].attempts = 4;
      if (!reef) b.creatureEnergy = 1e-10;
      const saved = [b.massPoints.length, b.springs.length, b.creatureEnergy];
      const barrier = reef ? { visible: () => [{ x: 300, y: 215, radius: 1000 }] } : null;
      run(433, () => {
        for (let i = 0; i < 5; i++) assert.equal(step(b, barrier), false);
      });
      assert.deepEqual([b.massPoints.length, b.springs.length, b.creatureEnergy], saved);
      assert.ok(b.growthProgramState.halted);
      assert.equal(b.growthProgramState.siteUses.size, 0);
      assert.equal(b.growthSuppressedByPlacement + b.growthSuppressedByEnergy, 4);
      assert.ok(reef ? b.growthSuppressedByPlacement === 4 : b.growthSuppressedByEnergy > 0);
      assert.equal(b.growthEventsCompleted, 0);
      assert.equal(b.totalGrowthEnergySpent, 0);
    });
});
test('first paid bud completes the visit once, also on the timeout boundary, across a save', () => {
  for (const limit of [2, 128])
    fixture((b, p) => {
      p[0].attempts = limit;
      withRandomSource(
        () => 0.999,
        () => step(b),
      );
      forceChance(b);
      const saved = decodeBody(encodeBody(b), {});
      assert.equal(saved.growthProgramState.growRemaining, limit - 1);
      for (const u of [b, saved]) {
        const start = u.creatureEnergy;
        assert(run(433, () => step(u)));
        assert.equal(u.growthProgramState.ip, 1);
        assert.equal(u.growthProgramState.growRemaining, 0);
        assert.equal(u.growthProgramState.siteUses.get(p[0].site.id), 1);
        assert(u.totalGrowthEnergySpent > 0);
        assert.equal(start - u.totalGrowthEnergySpent, u.creatureEnergy);
        assert.ok(u.maturation);
        run(432, () => {
          for (let i = 0; i < 420 && !u.growthProgramState.halted; i++) step(u);
        });
        assert(u.growthProgramState.halted);
        assert.equal(u.growthEventsCompleted, 1);
      }
      assert.deepEqual(encodeBody(saved), encodeBody(b));
    });
});
test('an intentional copy names only the duplicate at admission without claiming the original’s learned weights', () =>
  fixture((parent, p) => {
    p[0].attempts = 130;
    const original = p[0],
      prior = structuredClone(original);
    const child = run(44, () => new SoftBody(-1, 300, 215, parent));
    const program = child.growthGenome.growthProgram;
    assert.deepEqual(program[0], prior);
    assert.notEqual(program[0].site, original.site);
    const copy = duplicateGrow(program, () => 0);
    editProgram(program, 0, copy);
    setOrganLoci(child);
    assert.equal(copy.site.id, null);
    assert.equal(copy.attempts, 130);
    assert.equal(program[1].site.id, original.site.id);
    const key = (site) => 'dev/' + site + '/0/0/0/tip/-1/1_' + child.blueprintPoints[0].policyLocus + '.2';
    const eligible = inheritedSites(child);
    assert(eligible(key(original.site.id)));
    child.id = 77;
    withRandomSource(
      () => assert.fail('no new random draws on admission'),
      () => setOrganLoci(child, true),
    );
    assert.equal(copy.site.id, 'site-77-0');
    assert(!eligible(key(copy.site.id)));
    assert.equal(program[1].site.id, original.site.id);
    copy.site.fidelity = 0.1;
    assert.deepEqual(original, prior);
    assert.deepEqual(program[1], prior);
    assert.equal(child.growthProgramState, null);
  }));
test('absolute branches follow old loci after inserts and deletions, including jumps over the copy', () => {
  const p = [
    { op: 'GROW' },
    { op: 'IF_REG_GOTO', line: 0 },
    { op: 'IF_ENERGY_GOTO', line: 3 },
    { op: 'GOTO', line: 2 },
  ];
  const original = structuredClone(p);
  editProgram(p, 0, { op: 'WAIT', ticks: 2 });
  assert.deepEqual(
    p.slice(2).map((x) => x.line),
    [1, 4, 3],
  );
  editProgram(p, 0);
  assert.deepEqual(p, original);
  editProgram(p, 3);
  assert.equal(p[2].line, 2);
  editProgram(p, 0);
  assert.equal(p[0].line, 0);
});
test('a timeout continues through WAIT, register logic, conditional jump and HALT without an extra attempt', () =>
  fixture((b, p) => {
    p[0].attempts = 2;
    p.splice(
      1,
      1,
      { op: 'WAIT', ticks: 2 },
      { op: 'INC', reg: 0 },
      { op: 'IF_REG_GOTO', reg: 0, gte: 1, line: 5 },
      { op: 'GOTO', line: 0 },
      { op: 'HALT' },
    );
    b.creatureEnergy = 0;
    for (let i = 0; i < 7; i++) step(b);
    assert.equal(b.growthProgramState.ip, 5);
    step(b);
    assert(b.growthProgramState.halted);
    assert.deepEqual(b.growthProgramState.opCounts, { GROW: 2, WAIT: 1, INC: 1, IF_REG_GOTO: 1, HALT: 1 });
  }));
test('single calls, terminal saturation and legacy worlds keep prior semantics', () =>
  fixture((b, p) => {
    p[0].attempts = 512;
    config.EVOLUTION_RULES = 33;
    assert.equal(b._sanitizeGrowthGenome(b.growthGenome).growthProgram[0].attempts, undefined);
    b.creatureEnergy = 0;
    step(b);
    step(b);
    assert.equal(b.growthProgramState.opCounts.GROW, 1);
    assert(!Object.hasOwn(b.growthProgramState, 'growRemaining'));
    config.EVOLUTION_RULES = 34;
    b.growthProgramState = null;
    p.length = 1;
    for (let i = 0; i < 515; i++) step(b);
    assert.equal(b.growthProgramState.opCounts.GROW, 515);
    assert.equal(b.growthProgramState.ip, 0);
  }));
test('mutations are bounded and reversible, with no changes or new draws at zero', () => {
  const p = [{ op: 'GROW' }, { op: 'HALT' }];
  assert.equal(
    varyAttempts(p, 0, 0.2, () => assert.fail()),
    false,
  );
  assert.equal(
    varyAttempts(p, 1, 0.2, () => 0.95),
    true,
  );
  assert.equal(p[0].attempts, 93);
  assert.equal(
    varyAttempts(p, 1, 0.2, () => 0),
    true,
  );
  assert.deepEqual(p, [{ op: 'GROW' }, { op: 'HALT' }]);
  assert.deepEqual([NaN, '512', Infinity, -1, 2.8, 9000].map(attempts), [1, 1, 1, 1, 2, 512]);
});
test('offspring can acquire a bounded window or a copied visit without changing the donor program', () =>
  fixture((b, p) => {
    p[1] = { op: 'GOTO', line: 0 };
    const baseline = structuredClone(p);
    config.GLOBAL_MUTATION_RATE_MODIFIER = 0.8;
    let gained = 0,
      copied = 0;
    run(1321, () => {
      for (let j = 0; j < 500 && !(gained && copied); j++) {
        const { genome, didMutate } = b._mutateGrowthGenomeFromParent(b.growthGenome);
        const visits = genome.growthProgram.filter((x) => x.op === 'GROW');
        if (visits.some((x) => x.attempts > 1)) {
          assert(didMutate);
          gained++;
        }
        const source = visits.find((x) => x.site?.id === p[0].site.id);
        const duplicate = visits.find((x) => x.site?.id === null && x.site.seed === p[0].site.seed);
        if (source && duplicate) {
          assert(didMutate);
          assert.notEqual(source.site, duplicate.site);
          copied++;
        }
      }
    });
    assert(gained && copied);
    assert.deepEqual(p, baseline);
  }));

test('only an active visit can resume with unspent attempts', () =>
  fixture((b, p) => {
    const s = b._ensureGrowthProgramState(p.length);
    const valid = (rules = 34) => validGrowthTiming(b, rules);
    assert.ok(valid(33));
    for (const n of [1, 0, 513, Infinity, 2.5, null, '3']) {
      p[0].attempts = n;
      assert.ok(!valid());
    }
    p[0].attempts = 512;
    assert.ok(valid() && !valid(33));
    p[1].attempts = 2;
    assert.ok(!valid());
    delete p[1].attempts;
    for (const n of [-1, null, 0.5, 512, NaN, '2']) {
      s.growRemaining = n;
      assert.ok(!valid());
    }
    s.growRemaining = 511;
    assert.ok(valid());
    for (const patch of [{ halted: true }, { waitRemaining: 1 }, { ip: 1 }, { ip: 0.5 }, { ip: -1 }]) {
      b.growthProgramState = { ...s, ...patch };
      assert.ok(!valid());
    }
    b.growthProgramState = s;
    p.length = 1;
    assert.ok(!valid());
    s.growRemaining = 0;
    assert.ok(valid());
    delete p[0].attempts;
    assert.ok(!valid(33));
  }));

test('a world saved partway through a growth visit resumes exactly and rejects impossible progress', async (t) => {
  const digest = async (w) => {
    const hash = createHash('sha256');
    for await (const part of checkpointFrames(w)) hash.update(part);
    return hash.digest('hex');
  };
  const w = await createBasin({ seed: 1321, gpu: false, rules: 34 });
  t.after(() => w.dispose());
  const b = w.population[0];
  b.growthGenome.growthProgram[0].attempts = 17;
  for (let i = 0; i < 60 && !b.growthProgramState?.growRemaining; i++) w.step();
  const state = b.growthProgramState;
  assert.ok(state?.growRemaining > 0 && state.growRemaining < 17);
  const saved = await new Response(saveStream(w)).blob();
  const left = state.growRemaining;
  state.growRemaining = 17;
  await assert.rejects(loadStream(saveStream(w)), /checkpoint/);
  state.growRemaining = left;
  for (let i = 0; i < 24; i++) w.step();
  const expected = await digest(w);
  const restored = await loadStream(saved.stream());
  t.after(() => restored.dispose());
  assert.equal(restored.living.get(b.id).growthProgramState.growRemaining, left);
  for (let i = 0; i < 24; i++) restored.step();
  assert.equal(await digest(restored), expected);
});
