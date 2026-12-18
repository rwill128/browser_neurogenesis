import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { cleanSite, mutateSites } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import {
  duplicateGrow,
  validGrowthTiming,
} from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { splitBrace } from '../../sim-server/public/full-sim/js/engine/growthShape.mjs';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const limits = { GROWTH_DISTANCE_MIN: 4, GROWTH_DISTANCE_MAX: 9 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' differs from ' + b);
test('unequal arms intersect at the proposed apex on either face, including a compressed base', () => {
  for (const d of [4.75, 6, 7])
    for (const length of [d, 7.25])
      for (const skew of [-0.125, 0.125]) {
        const height = Math.sqrt(length * length - (d * d) / 4);
        const a = splitBrace(d, length, height, skew, 1, limits);
        const b = splitBrace(d, length, height, skew, -1, limits);
        near(a.first, Math.hypot(d / 2 + a.shift, a.rise));
        near(a.second, Math.hypot(d / 2 - a.shift, a.rise));
        near(a.first + a.second, 2 * length);
        near(a.first, b.second);
        near(a.rise, b.rise);
        near(a.shift, -b.shift);
      }
  assert.equal(splitBrace(9, 9, 7, 0.01, 1, limits), null);
  assert.equal(splitBrace(4, 4, 3, 0.01, -1, limits), null);
});

function build(skew, mirror = false) {
  const seed = mirror ? 4 : 2;
  const body = withRandomSource(mulberry32(seed), () => new Founder(65, 300, 215));
  const g = body.growthGenome;
  for (const op of g.growthProgram) if (op.site) Object.assign(op.site, { fidelity: 1, braceSkew: skew });
  g.growthStages = [];
  g.growthChancePerTick = 1;
  g.nodesPerGrowthWeights = [{ count: mirror ? 2 : 1, weight: 1 }];
  Object.assign(g.growthPlan, {
    appendageBias: -1,
    symmetryMode: mirror ? 'bilateral' : 'none',
    symmetryCoupling: 1,
  });
  const p = grow(body, seed + 3277);
  assert.ok(p?.policyOrigin.includes('/0/brace/'));
  return body;
}
test('a paid build exchanges length between rods without renaming material or changing its price', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 52;
    const a = build(-0.125),
      b = build(0),
      c = build(0.125);
    const arms = (body) => body.maturation.active.rods.map((r) => r.end);
    assert.ok(arms(a)[0] < arms(a)[1]);
    assert.deepEqual(arms(c), arms(a).reverse());
    assert.equal(arms(b)[0], arms(b)[1]);
    for (const body of [a, c]) {
      assert.equal(body.totalGrowthEnergySpent, b.totalGrowthEnergySpent);
      assert.equal(body.maturation.active.point.policyOrigin, b.maturation.active.point.policyOrigin);
      assert.equal(body.maturation.active.point.nodeType, b.maturation.active.point.nodeType);
      const restored = decodeBody(encodeBody(body), {});
      const { rods } = restored.maturation.active;
      for (const current of [body, restored]) advanceMaturation(current, 2, config);
      assert.deepEqual(encodeBody(restored), encodeBody(body));
      assert.deepEqual(
        rods.map((r) => r.s.restLength),
        rods.map((r) => r.end),
      );
    }
    config.EVOLUTION_RULES = 51;
    assert.deepEqual(arms(build(0.125)), arms(b));
  }));

test('mirrors keep their own attachment distances and babies can inherit an unexpressed site', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 52;
    const b = build(0.125, true);
    const { links, point } = b.maturation.pending[0];
    assert.ok(point.policyOrigin.includes('/1/brace/'));
    for (const s of links) near(s.restLength, Math.hypot(s.p1.pos.x - point.pos.x, s.p1.pos.y - point.pos.y));
    const embryo = withRandomSource(mulberry32(25), () => new SoftBody(-1, 300, 215, b));
    const site = (body) => body.growthGenome.growthProgram.find((op) => op.site).site;
    const reloaded = decodeBody(encodeBody(embryo), {});
    assert.deepEqual(site(reloaded), site(b));
    assert.equal(site(reloaded).braceSkew, 0.125);
    site(embryo).braceSkew = -0.07;
    assert.equal(site(b).braceSkew, 0.125);
    assert.equal(reloaded.maturation == null, true);
  }));

test('shape mutation has its own sequence per reproductive event and can distinguish duplicated sites', () =>
  withDevelopmentFamily(() => {
    const gene = { id: 'site-65-0', seed: 42, fidelity: 0.5 };
    const old = [{ op: 'GROW', site: { ...gene } }];
    old.push(duplicateGrow(old, () => 0));
    const next = structuredClone(old);
    const [a, b] = [0, 1].map(() => organismDraws(43).reproduce(65, 95));
    config.EVOLUTION_RULES = 51;
    mutateSites(old, 1, 0.25, a);
    config.EVOLUTION_RULES = 52;
    mutateSites(next, 1, 0.25, b);
    assert.notEqual(next[0].site.braceSkew, next[1].site.braceSkew);
    for (const [i, op] of next.entries()) {
      const { braceSkew, ...prior } = op.site;
      assert.ok(Math.abs(braceSkew) > 0 && Math.abs(braceSkew) <= 0.075);
      assert.deepEqual(prior, old[i].site);
    }
    for (let i = 0; i < 12; i++) assert.equal(a(), b());
    assert.deepEqual(cleanSite({ ...gene, braceSkew: NaN }), gene);
    assert.equal(cleanSite({ ...gene, braceSkew: -2 }).braceSkew, -0.3);
    const copy = duplicateGrow(next, () => 0);
    assert.equal(copy.site.braceSkew, next[0].site.braceSkew);
    const streams = organismDraws(43);
    const sample = (at, id, tick) => {
      const draw = at(id, tick);
      return Array.from({ length: 8 }, () => draw.growthShape());
    };
    const r = sample(streams.reproduce, 65, 95);
    assert.notDeepEqual(r, sample(streams.fertilize, 65, 95));
    assert.notDeepEqual(r, sample(streams.reproduce, 65 + 2 ** 32, 95));
    assert.notDeepEqual(r, sample(streams.reproduce, 65, 95 + 2 ** 32));
    assert.deepEqual(r, sample(streams.reproduce, 65, 95));
  }));

test('an evolving basin reproduces the entire next checkpoint across restore', async (t) => {
  const w = await createBasin({ seed: 7319, gpu: false, rules: 52 });
  t.after(() => w.dispose());
  for (let i = 0; i < 480; i++) w.step();
  assert.ok(w.population.some((b) => b.growthGenome.growthProgram.some((op) => op.site?.braceSkew)));
  const saved = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => saved.dispose());
  async function advance(world) {
    for (let i = 0; i < 130; i++) world.step();
    const hash = createHash('sha256');
    for await (const chunk of checkpointFrames(world)) hash.update(chunk);
    return hash.digest('hex');
  }
  assert.equal(await advance(w), await advance(saved));
});

test('saved growth programs reject foreign, out-of-range or misplaced shape genes', async (t) => {
  for (const op of ['GROW', 'GOTO'])
    for (const z of [0.3, -0.3, 0.31, -1, Infinity, NaN, '0', null]) {
      const body = { growthGenome: { growthProgram: [{ op, site: { braceSkew: z } }] } };
      assert.equal(validGrowthTiming(body, 51), false);
      assert.equal(validGrowthTiming(body, 52), op === 'GROW' && (z === 0.3 || z === -0.3));
    }
  const w = await createBasin({ seed: 7319, gpu: false, rules: 52 });
  t.after(() => w.dispose());
  const op = w.population[0].growthGenome.growthProgram.find((o) => o.site);
  op.site.braceSkew = 0.5;
  await assert.rejects(loadFrames(checkpointFrames(w), undefined, { gpu: false }), /checkpoint/);
});
