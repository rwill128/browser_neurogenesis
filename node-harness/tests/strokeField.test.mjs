import test from 'node:test';
import assert from 'node:assert/strict';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import {
  expression,
  cleanSite,
  mutateSites,
} from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { planGrowCopy } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import {
  activeStroke,
  varyStroke,
  validStroke,
} from '../../sim-server/public/full-sim/js/engine/growthStroke.mjs';
import {
  strokeSlot,
  strokeAddress,
  strokeDensity,
  traceStrokes,
  proposeStrokes,
} from '../../sim-server/public/full-sim/js/engine/strokeField.mjs';

const base = {
  enabled: true,
  reflect: true,
  order: 1,
  angle: 0.1,
  spread: 0.79,
  turn: 0.17,
  segments: 3,
  variant: 0,
  offset: 0,
  pitch: 8.8,
  width: 0.34,
  taper: 0.97,
  onset: 17,
  duration: 3,
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
const fixture = (f) =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 79;
    return withRandomSource(mulberry32(520), f);
  });
function carrier(stroke = base) {
  const b = withRandomSource(mulberry32(107), () => new Founder(9, 300, 215));
  const g = b.growthGenome,
    op = g.growthProgram[0];
  g.growthProgram = [op];
  g.growthStages = [];
  op.site.stroke = { ...stroke };
  op.site.fidelity = 1;
  g.newNodeTypeWeights = [{ nodeType: NodeType.NEURON, weight: 1 }];
  g.growthChancePerTick = 1;
  b.growthProgramState = null;
  b._ensureGrowthProgramState(1);
  b.absoluteAgeTicks = 17;
  return b;
}
function grow(stroke, capacity = 24, reefs) {
  const b = carrier(stroke),
    n = b.massPoints.length,
    link = b.springs.length;
  const g = b.growthGenome,
    locus = g.growthProgram[0].site;
  const profile = b._resolveGrowthProfileForAge(g, b.absoluteAgeTicks);
  const development = expression(b, locus);
  const proposal = proposeStrokes(
    b,
    stroke,
    profile,
    development,
    { ...config, GROWTH_MAX_POINTS_PER_CREATURE: Math.min(24, n + capacity) },
    reefs,
  );
  const cells = b.massPoints.slice(n),
    links = b.springs.slice(link);
  assert.equal(proposal.nodesAdded, cells.length);
  close(proposal.totalEdgeLength, links.length * stroke.pitch);
  for (const s of links) close(Math.hypot(s.p1.pos.x - s.p2.pos.x, s.p1.pos.y - s.p2.pos.y), s.restLength);
  assert.equal(new Set(cells.map((c) => c.policyOrigin)).size, cells.length);
  return { cells, links };
}

test('an inherited turn changes each reflected copy, while an offset targets just one copy', () =>
  fixture(() => {
    const b = carrier(),
      g = { ...base, order: 3, spread: 0.32 },
      lines = traceStrokes(b, g);
    assert.equal(lines.length, 6);
    const bent = traceStrokes(b, { ...g, turn: -0.4 });
    const split = traceStrokes(b, { ...g, variant: 3, offset: 0.16 });
    for (let i = 0; i < 6; i++) {
      const p = lines[i].path;
      assert.deepEqual(bent[i].path.slice(0, 2), p.slice(0, 2));
      assert.notDeepEqual(bent[i].path[2], p[2]);
      assert.equal(lines[i].hand, i % 2 ? -1 : 1);
      const vector = (u, v) => [v.x - u.x, v.y - u.y];
      const [x, y] = vector(p[0], p[1]),
        [a, c] = vector(p[1], p[2]);
      close(Math.atan2(x * c - y * a, x * a + y * c), lines[i].hand * g.turn);
      if (i === 3) assert.notDeepEqual(split[i].path, p);
      else assert.deepEqual(split[i].path, p);
    }
    for (const q of b.massPoints) [q.pos.x, q.pos.y] = [500 - q.pos.y, 40 + q.pos.x];
    const moved = traceStrokes(b, g);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j <= base.segments; j++) {
        const p = lines[i].path[j],
          q = moved[i].path[j];
        close(500 - p.y, q.x);
        close(40 + p.x, q.y);
      }
  }));

test('a taper field combines nearby strokes, counts a repeated bend once and can fill physical triangles', () =>
  fixture(() => {
    const path = [
      { x: 0, y: 0, width: 2 },
      { x: 10, y: 0, width: 1 },
    ];
    close(strokeDensity([{ path }], 5, 0), 1);
    close(strokeDensity([{ path: [...path, path[0]] }], 5, 0), 1);
    const weak = strokeDensity([{ path }], 5, 1.8);
    assert.ok(weak < 9 / 16 && weak * 2 > 9 / 16);
    close(strokeDensity([{ path }, { path }], 5, 1.8), 2 * weak);
    assert.equal(strokeDensity([{ path }], 10, 2), 0);
    const narrow = grow(base),
      broad = grow({ ...base, width: 1.16 });
    assert.equal(narrow.cells.length, 6);
    assert.ok(broad.cells.length > narrow.cells.length);
    assert.equal(broad.links.length, 6 + 2 * (broad.cells.length - 6));
    assert.deepEqual(
      narrow.cells.map((p) => p.policyOrigin),
      broad.cells.slice(0, 6).map((p) => p.policyOrigin),
    );
    for (let i = 0; i < 6; i += 2) {
      const [a, b] = narrow.cells.slice(i, i + 2);
      assert.equal(a.nodeType, NodeType.NEURON);
      assert.deepEqual(a.neuronData, b.neuronData);
      assert.notEqual(a.neuronData, b.neuronData);
      assert.deepEqual([a.eyeTargetType, a.canBeGrabber], [b.eyeTargetType, b.canBeGrabber]);
    }
  }));

test('neither a partial axis tier nor the first flank wins the last cell by iteration order', () =>
  fixture(() => {
    assert.equal(grow(base, 1).cells.length, 0);
    assert.equal(grow(base, 5).cells.length, 4);
    assert.equal(grow({ ...base, width: 1.16 }, 7).cells.length, 6);
    const [line] = traceStrokes(carrier(), base);
    const rock = { ...line.path[1], radius: 1 };
    const partial = grow(base, 24, { visible: () => [rock] });
    assert.equal(partial.cells.length, 3);
    assert.ok(partial.cells.every((p) => p.policyOrigin.includes('/1/tip/')));
    assert.equal(grow(base, 24, { visible: () => [{ ...rock, radius: 70 }] }).cells.length, 0);
    const eight = grow({ ...base, order: 8, reflect: false, segments: 1 });
    assert.equal(eight.cells.length, 8);
  }));

test('an early visit waits without a draw, then pays an attempt even if its budget fails', () =>
  fixture(() => {
    const b = carrier(),
      g = b.growthGenome,
      op = g.growthProgram[0];
    g.growthProgram.push({ op: 'HALT' });
    op.attempts = 2;
    assert.equal(activeStroke(op.site, 16), null);
    assert.equal(activeStroke(op.site, 17), op.site.stroke);
    assert.equal(activeStroke(op.site, 19), op.site.stroke);
    assert.equal(activeStroke(op.site, 20), null);
    b.absoluteAgeTicks = 16;
    withRandomSource(
      () => assert.fail('onset wait drew randomness'),
      () => {
        assert.equal(b._attemptGrowthStep(1 / 60, null), false);
      },
    );
    assert.equal(b.growthProgramState.executed, 0);
    assert.equal(b.growthProgramState.ip, 0);
    const original = b.massPoints.slice(),
      links = b.springs.slice();
    b.absoluteAgeTicks++;
    b.creatureEnergy = 1;
    b.currentMaxEnergy = 1;
    assert.equal(b._attemptGrowthStep(1 / 60, null), false);
    assert.equal(b.creatureEnergy, 1);
    assert.equal(b.totalGrowthEnergySpent, 0);
    assert.equal(b.growthProgramState.growRemaining, 1);
    assert.ok(!b.growthProgramState.siteUses?.size);
    assert.deepEqual(b.massPoints, original);
    assert.deepEqual(b.springs, links);
    assert.equal(b.growthSuppressedByEnergy, 1);
    op.site.stroke.enabled = false;
    b.absoluteAgeTicks = 2;
    assert.equal(b._executeGrowthProgramStep(g, 1).allowGrowth, true);
    assert.equal(activeStroke(op.site, 17), null);
  }));

test('silent stroke alleles duplicate independently and can reappear without consuming unrelated draws', () =>
  fixture(() => {
    const b = carrier({ ...base, enabled: false }),
      g = b.growthGenome,
      site = g.growthProgram[0].site;
    const copy = planGrowCopy(g.growthProgram, 0, false, () => 0).instruction;
    assert.deepEqual(copy.site.stroke, site.stroke);
    assert.notEqual(copy.site.stroke, site.stroke);
    let n = 0;
    assert.ok(varyStroke(copy.site, 1, 1, () => (n++ === 0 ? 0 : 0.99)));
    assert.ok(copy.site.stroke.enabled);
    assert.equal(site.stroke.enabled, false);
    assert.deepEqual({ ...site.stroke, enabled: true }, copy.site.stroke);
    assert.notEqual(cleanSite(site).stroke, site.stroke);
    const rand = mulberry32(42);
    for (let i = 0; i < 4000; i++) {
      varyStroke(copy.site, 1, 0.8, rand);
      assert.ok(validStroke(copy.site.stroke));
    }
    const sequence = organismDraws(42);
    for (const phase of ['reproduce', 'fertilize']) {
      function compare(rules) {
        config.EVOLUTION_RULES = rules;
        const draw = sequence[phase](2 ** 42 + 9, 2 ** 44 + 27);
        const program = structuredClone(g.growthProgram);
        mutateSites(program, 1, 1, draw);
        delete program[0].site.stroke;
        return [
          program,
          draw(),
          draw.growthShape(),
          draw.growthTurns(),
          draw.growthAnchor(),
          draw.coreInputs(),
        ];
      }
      assert.deepEqual(compare(78), compare(79));
    }
  }));

test('stroke addresses are stable across omissions and disjoint from ordinary placements', () => {
  const slots = new Set();
  for (let sector = 0; sector < 8; sector++)
    for (let row = 0; row < 6; row++)
      for (let lane = 0; lane < 3; lane++) {
        const slot = strokeSlot(sector, row, lane);
        slots.add(slot);
        assert.deepEqual(strokeAddress(slot), { sector, row, lane });
      }
  assert.equal(slots.size, 144);
  for (const k of [-1, 0, 1, 4, 7, 8.5, 152, NaN, Infinity]) assert.equal(strokeAddress(k), null);
  for (const change of [
    { order: 5 },
    { segments: 7 },
    { onset: 0 },
    { duration: 0 },
    { pitch: Infinity },
    { mirror: 1 },
    { variant: 8 },
    { offset: NaN },
    { enabled: 1 },
  ])
    assert.equal(validStroke({ ...base, ...change }), false);
});
