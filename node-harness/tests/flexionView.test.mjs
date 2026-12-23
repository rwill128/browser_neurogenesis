import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { FLEXION_RULES as rules, activeFlexion, inspectFlexion } from '../../sim-server/public/full-sim/js/engine/flexion.mjs';
import { MAX_SECTIONS } from '../../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { checkFlexionDetail, flexionMeter, refreshFlexion } from '../../sim-server/public/observatory/flexionView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, applyViewDetail, packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('the finder measures paid effort independently of a motor signal or a passive bend', () => {
  assert.ok(filterGroups.find(([group]) => group === 'Body plan')[1]
    .some(([key,name]) => key === 'activeSpine' && name === 'Active spine muscles'));
  const flexor = { section:2, drive:1, effort:0, bend:.42 };
  const population = [{ id:11, activityFlags:0, bends:[{ flexor }] }];
  const match = version => observeLife({ rules:version, population }, 'activeSpine').count;
  assert.equal(match(rules), 0);
  flexor.effort = -.01;
  assert.equal(match(rules), 0);
  flexor.effort = -.011;
  assert.equal(match(rules), 1);
  assert.equal(match(rules-1), 0);
  for (const n of [0,1,8,19,176]) for (const history of [true,false])
    assert.equal(activityBytes(n,rules,history)-activityBytes(n,rules-1,history), Math.ceil(n/8));
});

test('gauges follow reversals, power loss and missing hinges without refreshing other panels', () => {
  const row = { section:2, drive:-1, effort:.4, bend:-Math.PI/12 };
  const html = flexionMeter(row);
  assert.match(html, /--drive:0\.0%;--start:50\.0%;--pull:20\.0%;--bend:25\.0%/);
  const meter = section => ({ dataset:{ flexion:section }, style:{}, setAttribute(name,s) { this[name] = s; } });
  const meters = [meter(2),meter(4)];
  const panel = { dataset:{ owner:'3', tick:'0' }, querySelectorAll:() => meters };
  const current = { tick:1, selectedId:8, development:{ flexion:[row] } };
  refreshFlexion(panel, current);
  assert.equal(meters[0].title, undefined);
  current.selectedId = 3;
  refreshFlexion(panel, current);
  assert.match(meters[0].title, /Rhythm -100.0% · Pull 40.0% · Bend -15.0°/);
  assert.ok(meters[1].hidden);
  current.tick++;
  current.development.flexion = [
    { ...row, effort:-.8, bend:.1 }, { ...row, section:3 }, { ...row, section:4, effort:0, bend:Math.PI/2 },
  ];
  refreshFlexion(panel, current);
  assert.match(meters[0].style.cssText, /--start:10\.0%;--pull:40\.0%/);
  assert.equal(meters[1].hidden, false);
  assert.match(meters[1].style.cssText, /--pull:0\.0%;--bend:100\.0%/);
  assert.match(meters[1]['aria-label'], /Pull 0.0% · Bend 90.0°/);
});

test('reject mismatched activity or malformed joint samples before painting a recording', () => {
  const row = { section:2, drive:-1, effort:-.04, bend:.2 };
  const read = rows => checkFlexionDetail({ rules, hasFlexion:true }, { activeSpine:true }, rows);
  read([row, { ...row, section:MAX_SECTIONS-1 }]);
  for (const bad of [undefined, null, [], [row,row], [null], [row,{ ...row, section:1 }],
    ...[{ section:MAX_SECTIONS },{ drive:1.1 },{ effort:0 },{ bend:4 },{ drive:'1' },{ bend:NaN }]
      .map(change => [{ ...row, ...change }])]) assert.throws(() => read(bad), /spine muscle/);
});

test('real muscles agree across the live finder, selected diagrams, reused buffers and recording seeks', async t => {
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById:id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const options = { gpu:false, seed:1321, habitat:'tidelands', scale:4, controller:'adaptive' };
  const world = await createBasin({ ...options, rules });
  t.after(() => world.dispose());
  const dir = await mkdtemp(join(tmpdir(),'ng-flexion-'));
  const path = join(dir,'muscles.ngv');
  const writer = await openReviewWriter(path);
  t.after(async () => {
    await writer.abort();
    await rm(dir, { recursive:true, force:true });
  });
  assert.equal(observeLife(world,'activeSpine').count, 0);
  await writer.capture(world);
  for (let i = 0; i < 12; i++) world.step();
  const active = world.population.filter(activeFlexion);
  const b = active.find(b => {
    const rows = inspectFlexion(b);
    return rows.some(f => f.effort > .05) && rows.some(f => f.effort < -.05);
  });
  assert.ok(b);
  const expected = inspectFlexion(b);
  const live = unpackView(packView(world,b.id).packet);
  await writer.capture(world);
  await writer.finish();
  const recording = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await recording.frame(1);
  for (const w of [world,live,view]) {
    assert.equal(observeLife(w,'activeSpine').count, active.length);
    assert.equal(observeLife(w,'activeSpine',null,null,false,'pairedLimbs').count,
      observeLife(world,'pairedLimbs',null,null,false,'activeSpine').count);
  }
  assert.ok(view.population.every(b => !b.shape));
  applyViewDetail(view,await detail(b.id));
  for (const w of [world,live,view]) {
    if (w !== world) {
      assert.ok(w.hasFlexion && w.hasChemistry && w.hasSeenMeal);
      assert.deepEqual(w.development.flexion,expected);
    }
    details(w,w.living.get(b.id));
    assert.equal(pane.innerHTML.match(/data-flexion=/g)?.length, expected.length);
    assert.match(pane.innerHTML, /Muscle pull/);
  }
  const first = await recording.frame(0);
  assert.equal(observeLife(first.view,'activeSpine').count, 0);
  assert.ok((await first.detail(b.id)).development.flexion.every(f => f.effort === 0));
  for (const j of b.bends) if (j.flexor) j.flexor.effort = 0;
  unpackView(packView(world,b.id,live.buffers).packet, live);
  assert.equal(observeLife(live,'activeSpine').count, active.length-1);
  assert.ok(live.development.flexion.some(f => f.bend !== 0 && f.effort === 0));
  assert.equal(observeLife(view,'activeSpine').count, active.length);
  const old = await createBasin({ ...options, rules:rules-1 });
  t.after(() => old.dispose());
  const historical = unpackView(packView(old,old.population[0].id).packet);
  assert.equal(historical.hasFlexion, false);
  assert.equal(historical.development.flexion, undefined);
  assert.equal(observeLife(historical,'activeSpine').count, 0);
});
