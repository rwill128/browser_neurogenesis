import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { DYE_CHEMISTRY_RULES as rules, inspectChemistry } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { eyeRow } from '../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { canvasStain, chemistryPanel, showBoundDye, showDyeEffects, stainHeight, stainInk } from '../../sim-server/public/observatory/chemistryView.mjs';
import { DYE_LAYER } from '../../sim-server/public/observatory/dyeField.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('stains show the target-specific dose, only in close views with a measured load', () => {
  const w = {rules}, b = {dyeFlags:1};
  assert(showBoundDye(w,b,2,0));
  assert(showBoundDye(w,b,2,DYE_LAYER));
  assert(!showBoundDye(w,b,.09,0));
  assert(!showBoundDye(w,b,20,1));
  assert(!showBoundDye({rules:rules-1},b,4,0));
  const recording = {rules,buffers:[]};
  assert(!showBoundDye(recording,b,4,0));
  recording.hasDyeLoad=true;
  assert(showBoundDye(recording,b,4,0));
  assert(!showBoundDye(recording,{dyeFlags:2},4,0));
  const ink = nodeType => stainInk({nodeType,dyeLoad:.4});
  assert.equal(ink(N.JET), ink(N.SWIMMER));
  assert.equal(ink(N.EYE), undefined);
  assert.equal(new Set([N.JET,N.PREDATOR,N.EATER,N.PHOTOSYNTHETIC].map(ink)).size,4);
  assert.equal(stainInk({nodeType:N.EATER,dyeLoad:.07999}),undefined);
  assert.equal(stainInk({nodeType:N.EATER,dyeLoad:1,detached:true}),undefined);
});

test('a half-inhibited fang has a half-height stain even with low reserves, and a wash clears it', () => {
  const p={nodeType:N.PREDATOR,pos:{x:4,y:7},radius:2,localPower:.1,dyeLoad:.4};
  let arc,lip;
  const ctx={globalAlpha:.47,beginPath(){},fill(){},stroke(){},moveTo(){},
    lineTo(x,y){lip=y},arc(...args){arc=args}};
  canvasStain(ctx,p,1);
  assert.equal(arc,undefined);
  canvasStain(ctx,p,12);
  assert.deepEqual(arc,[4,7,1.5,0,Math.PI]);
  assert.equal(lip,7);
  assert.equal(ctx.globalAlpha,.47);
  p.dyeLoad=.8;
  assert.equal(stainHeight(p),1);
  canvasStain(ctx,p,12);
  assert.equal(arc[4]-arc[3],Math.PI*2);
  p.dyeLoad=0;
  arc=null;
  canvasStain(ctx,p,12);
  assert.equal(arc,null);
});

function specimen() {
  const massPoints = [N.PREDATOR, N.EATER, N.EYE, N.NEURON].map((nodeType, i) => ({
    pos: { x: 20*i, y: 0 }, radius: 5, nodeType
  }));
  massPoints[0].dyeLoad = .4;
  massPoints[1].dyeLoad = .04;
  massPoints[2].dyeSignal = .05;
  const muscles = [{ p1: massPoints[0], p2: massPoints[1], dyeLoad: .08 }];
  return { id: 3, massPoints, muscles, springs: muscles, modulation: { gene: { enabled: true, reliance: 1 } },
    chemistry: { Cyan: .25, Amber: .01, Violet: .18, Red: 0 },
    dyeReceptors: [{ enabled: true, hue: 1/3, drive: -.25, steer: .5,
      learned: [0, -.9, .25, .5, .4, 0], inherited: [0, -.7, .25, .5, .4, 0] }] };
}

test('Dye response shows local loss, inherited resistance and changes in sensor weights separately', () => {
  const body = specimen();
  const state = inspectChemistry(body);
  const html = chemistryPanel(body, state);
  assert.match(html, /Fang 1[\s\S]*?Cyan[\s\S]*?50%/);
  assert.match(html, /Mouth 2[\s\S]*?Amber[\s\S]*?5%/);
  assert.match(html, /Muscle 1–2[\s\S]*?Violet[\s\S]*?10%/);
  assert.match(html, /Inherited resistance[\s\S]*?Cyan[\s\S]*?25%/);
  assert.match(html, /Eye 3 · tuned to 120.0°[\s\S]*?Green[\s\S]*?5%[\s\S]*?-0.25[\s\S]*?\+90.0°/);
  assert.match(html, /Change since birth[\s\S]*?>0.200<[\s\S]*?>0.000</);
  body.massPoints[3].detached = true;
  assert.doesNotMatch(chemistryPanel(body, inspectChemistry(body)), /Change since birth/);
  for (const bad of [undefined, { ...state, muscles: [null] }, { ...state, resistance: {} },
    { ...state, sensors: [{ ...state.sensors[0], hue: '123' }] },
    { ...state, cells: [{ ...state.cells[0], color: 'Amber' }] }]) {
    assert.equal(chemistryPanel(body, bad), '');
  }
});

test('close views mark the selected body at the finder thresholds and reject stale details', () => {
  const body = specimen();
  function marks(world, zoom = 2, layer = 0, pin = null) {
    const output = [];
    const push = key => (...args) => output.push([key, ...args]);
    showDyeEffects(world, body, zoom, layer, pin, push('arc'), push('line'), push('dot'));
    return output;
  }
  const frame = { rules, buffers: {}, selectedId: body.id, development: { chemistry: inspectChemistry(body) } };
  const visible = marks({ rules });
  assert.deepEqual(visible.map(r => r[0]), ['arc','line','dot']);
  assert.deepEqual(visible[0][1], body.massPoints[0].pos);
  assert.equal(visible[0][4], .5);
  assert.deepEqual(visible[1].slice(1, 5), [5, 0, 15, 0]);
  assert.deepEqual(marks(frame, 2, DYE_LAYER), visible);
  assert.deepEqual(marks({ ...frame, selectedId: 1 }), []);
  assert.deepEqual(marks({ rules: rules - 1 }), []);
  assert.deepEqual(marks(frame, 1), []);
  assert.deepEqual(marks(frame, 2, 1), []);
  assert.deepEqual(marks(frame, 2, 0, 'growth-1'), []);
});

test('worker and recorded views keep two chemistry flags per organism and fetch individual details on selection', async t => {
  const options = { gpu: false, seed: 1321, controller: 'adaptive', rules };
  const world = await createBasin(options);
  t.after(() => world.dispose());
  const animal = world.population.find(b => {
    const s = inspectChemistry(b);
    return s.cells.length && s.sensors.length;
  });
  assert.ok(animal);
  const [sensor] = inspectChemistry(animal).sensors;
  const eye = animal.massPoints[sensor.index];
  assert.ok(eyeRow(animal.dyeReceptors, eye).enabled);
  eye.dyeSignal = .05;
  animal.massPoints[inspectChemistry(animal).cells[0].index].dyeLoad = .08;
  const expected = inspectChemistry(animal);
  const n = world.population.length;
  for (const history of [true, false])
    assert.equal(activityBytes(n, rules, history) - activityBytes(n, rules - 1, history), 2 * Math.ceil(n / 8));
  const live = unpackDisplay(packView(world, animal.id).packet);
  const dir = await mkdtemp(join(tmpdir(), 'ng-dye-view-'));
  const path = join(dir, 'dye.ngv');
  const writer = await openReviewWriter(path);
  t.after(async () => {
    await writer.abort();
    await rm(dir, { recursive: true, force: true });
  });
  await writer.capture(world);
  await writer.finish();
  const recording = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await recording.frame(0);
  for (const sample of [world, live, view]) {
    assert.equal(observeLife(sample, 'dyeLoss').count, 1);
    assert.equal(observeLife(sample, 'dyeSignal').count, 1);
    assert.equal(observeLife(sample, 'dyeLoss', null, null, false, 'dyeSignal').count, 1);
  }
  assert.ok(view.population.every(b => b.shape === null));
  applyViewDetail(view, await detail(animal.id));
  for (const sample of [live, view]) {
    assert.ok(sample.hasChemistry && sample.hasSeenMeal);
    assert.deepEqual(sample.development.chemistry, expected);
    assert.match(chemistryPanel(sample.living.get(animal.id), sample.development.chemistry), /Dye response/);
  }
  const checkpoint = Object.create(world, { step: { value: undefined } });
  unpackDisplay(packView(checkpoint, null, live.buffers).packet, live);
  assert.ok(live.hasChemistry && !live.hasSeenMeal);
  assert.equal(observeLife(live, 'dyeSignal').count, 1);
  const legacy = await createBasin({ ...options, rules: rules - 1 });
  t.after(() => legacy.dispose());
  unpackDisplay(packView(legacy, animal.id, live.buffers).packet, live);
  assert.ok(!live.hasChemistry && live.hasMixedEyes && live.hasSeenMeal);
  assert.equal(live.development.chemistry, undefined);
  assert.equal(observeLife(live, 'dyeSignal').count, 0);
  assert.equal(observeLife(live, 'dyeLoss').count, 0);
});
