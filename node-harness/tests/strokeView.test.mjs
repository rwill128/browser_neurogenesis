import test from 'node:test';
import assert from 'node:assert/strict';
import { strokeCell, strokePanel, strokeTiming } from '../../sim-server/public/observatory/strokeView.mjs';
import { inspectSites, siteMarks, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { growthSample } from '../../sim-server/public/observatory/growthFilm.mjs';
import { inspectTurn, turnSource } from '../../sim-server/public/observatory/turnView.mjs';
import { developmentPanel } from '../../sim-server/public/observatory/development.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

const gene = {
  enabled: true, reflect: true, onset: 30, duration: 5, order: 2, segments: 3,
  angle: 0, spread: 0.75, turn: 0.4, pitch: 7, width: 0.5, taper: 0.8, variant: 1, offset: 0.2,
};
const id = 'site-2-1', key = 'growth-' + id;
const cell = (use, slot, flip, nodeType, kind = 'tip') => ({
  policyOrigin: 'dev/' + id + '/' + [use, slot, flip, kind, '1', 'support'].join('/'),
  pos: { x: slot, y: flip }, radius: 2, branchDepth: 1, nodeType,
});
function sample() {
  const site = { id, stroke: { ...gene }, anchorAffinity: 0.25, turnOffset: 0.2, braceSkew: 0.05 };
  return {
    id: 22, absoluteAgeTicks: 38, springs: [],
    growthGenome: { growthPlan: { bend: 0 }, growthProgram: [{ op: 'GROW', site, patternPeriod: 2 }] },
    growthProgramState: { siteUses: new Map([[id, 3]]) },
    massPoints: [
      cell(0, 8, 0, 7), cell(0, 8, 1, 6), cell(0, 31, 1, 3, 'brace'), cell(2, 1, 0, 6),
      { ...cell(1, 26, 0, 6), detached: true },
      { policyOrigin: 'local/foo/' + cell(0, 8, 0, 7).policyOrigin },
    ],
  };
}

test('the stroke age gate is half open, independent of paid phases and optional in legacy frames', () => {
  assert.equal(strokeTiming(gene, 29), 'Stroke waits until age 30');
  for (const age of [30, 34]) assert.equal(strokeTiming(gene, age), 'Stroke window open');
  assert.equal(strokeTiming(gene, 35), 'Stroke window closed · ordinary growth');
  for (const age of [1, 30, 35])
    assert.equal(strokeTiming({ ...gene, enabled: false }, age), 'Stroke off · ordinary growth');
  const b = sample();
  b.massPoints = [];
  b.growthProgramState.siteUses.clear();
  const op = b.growthGenome.growthProgram[0];
  delete op.patternPeriod;
  const rows = inspectSites(b);
  assert.match(sitePanel(rows, key, b), /Inherited stroke · ages 30–34/);
  assert.doesNotMatch(sitePanel(rows, null, b), /<svg/);
  op.site.stroke.angle = 1;
  assert.equal(rows[0].stroke.angle, 0);
  delete op.site.stroke;
  const prior = inspectSites(b);
  assert.equal('stroke' in prior[0], false);
  assert.equal('pattern' in prior[0], false);
  assert.equal(sitePanel(prior, key, b), '');
});

test('an expired site retains exact living builds, reflection, phase, lost cells and ordinary growth', () => {
  const b = sample();
  const rows = inspectSites(b);
  assert.deepEqual(rows[0].cells, [0, 1, 2, 3]);
  const view = sitePanel(rows, key + '/2', b);
  assert.match(view, /Build 1 · A<br>Stroke/);
  assert.match(view, /3 arms · 1 flank cell<\/small>/);
  assert.equal([...view.matchAll(/ arms?\b/g)].length, 1);
  assert.match(view, /Ray 1 reflected · step 1 · center/);
  assert.match(view, /Ray 2 reflected · step 2 · flank B/);
  assert.match(view, /Build 2 · B<\/b><span>No traced cells/);
  assert.match(view, /Build 3 · A<br>Ordinary/);
  assert.match(view, /Ordinary growth · prefer previous build/);
  assert.doesNotMatch(view, /Slot (9|32)|Unequal arms/);
  for (const w of [{}, { buffers: [], selectedId: b.id, development: { sites: structuredClone(rows) } }]) {
    const points = [];
    siteMarks(w, b, key + '/1', (p) => points.push(p));
    assert.deepEqual(points, b.massPoints.slice(0, 3).map((p) => p.pos));
    assert.deepEqual(growthSample(w, b, 1).cells, [{ slot: 2, mirror: false, role: 'Eye' }]);
  }
  b.growthProgramState.siteUses.set(id, 1);
  const shot = growthSample({}, b, 1);
  assert.equal(shot.phase, 0);
  assert.deepEqual(shot.cells[2].stroke, { ray: 2, step: 2, reflected: true, side: 'flank B' });
  assert.equal('slot' in shot.cells[2], false);
  assert.equal(strokeCell(7, 0), undefined);
  assert.equal(strokeCell(152, 0), undefined);
});

test('several rows and flanks on one surviving arm count once within that build only', () => {
  const b = sample();
  b.massPoints = [cell(0, 8, 1, 6), cell(0, 11, 1, 7), cell(0, 12, 1, 6, 'brace'),
    cell(0, 13, 1, 6, 'brace'), cell(2, 8, 1, 6), { ...cell(2, 8, 0, 6), detached: true }];
  const markup = sitePanel(inspectSites(b), key, b);
  assert.match(markup, /1 arm · 2 flank cells<\/small>/);
  assert.match(markup, /1 arm<\/small>/);
  assert.doesNotMatch(markup, /2 arms|0 flank/);
});

test('stroke turns and flanks do not inherit accidental ordinary explanations', () => {
  const b = sample();
  const [a, c] = b.massPoints;
  const p = cell(0, 9, 0, 6, 'brace');
  b.massPoints.push(p);
  b.springs = [
    { p1: a, p2: p, restLength: 7 }, { p1: c, p2: p, restLength: 8 }, { p1: a, p2: c, restLength: 6 },
  ];
  const rows = inspectSites(b);
  assert.deepEqual(rows[0].braces, []);
  const rest = 0.2 * 180 / Math.PI;
  assert.equal(inspectTurn(b, a, rest), undefined);
  assert.equal(inspectTurn(b, b.massPoints[3], rest).offset, 0.2);
  assert.match(turnSource({ grown: true, right: 1 }, rows).label, /Build 1 · Ray 1 reflected/);
});

test('fit the bounded inherited plan, applying mirror, turn, taper and only expressed copy offsets', () => {
  const plan = strokePanel(gene);
  assert.match(plan, /Plan only/);
  assert.equal([...plan.matchAll(/<polyline/g)].length, 4);
  for (const override of [{ offset: 0 }, { turn: 0 }, { taper: 1 }])
    assert.notEqual(strokePanel({ ...gene, ...override }), plan);
  assert.equal(strokePanel({ ...gene, variant: 7 }), strokePanel({ ...gene, offset: 0 }));
  for (const bounds of [
    { order: 4, segments: 6, turn: Math.PI / 2, width: 1.25, taper: 1.17 },
    { order: 8, reflect: false, width: 0.1, segments: 6, taper: 0.7 },
    { order: 1, reflect: false, segments: 1, angle: Math.PI },
  ]) {
    const svg = strokePanel({ ...gene, ...bounds });
    assert.doesNotMatch(svg, /NaN|Infinity/);
    assert.match(svg, /<svg/);
    for (const [, a, b, r] of svg.matchAll(/cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.-]+)"/g)) {
      assert.ok(+a - r > 0 && +a + +r < 142 && +b - r > 0 && +b + +r < 106);
    }
  }
  for (const bad of [{ order: 5 }, { pitch: Infinity }, { angle: NaN }, { turn: '0"/><script>' }]) {
    const g = { ...gene, ...bad };
    assert.equal(strokePanel(g), '');
    assert.equal(strokeTiming(g, 32), '');
  }
});

test('selected live and recorded development keep the plan without extra geometry buffers', async (t) => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 7319, rules: 79 });
  t.after(() => w.dispose());
  const b = w.population[0];
  const op = b.growthGenome.growthProgram.find((o) => o.op === 'GROW');
  op.site.stroke = { ...gene };
  const pin = 'growth-' + op.site.id;
  const packet = packView(w, b.id).packet;
  const recorded = unpackRecording(structuredClone(packet));
  for (const frame of [unpackView(packet), recorded]) {
    const data = frame.development;
    assert.deepEqual(data.sites.find((r) => r.key === pin).stroke, gene);
    const markup = developmentPanel(frame.living.get(b.id), data, (name) => name, pin);
    assert.match(markup, /Stroke waits until age 30/);
    assert.match(markup, /Inherited stroke/);
    if (data.sizes?.length) assert.match(markup, /Ordinary build sizes/);
  }
});
