import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { noteTouch, TOUCH_RULES } from '../../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import { setMotorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { pinnedMotor } from '../../sim-server/public/observatory/motorView.mjs';
import { followTouch, touchOverlay } from '../../sim-server/public/observatory/touchFilm.mjs';

function scene(type = NodeType.SWIMMER) {
  const point = {nodeType:type, touchBias:-.55, policyOrigin:'locus/688/0'};
  const body = {motionGene:{touch:.75, lag:.5}, massPoints:[{}, point]};
  const world = {rules:TOUCH_RULES, controller:'adaptive', tick:10, step(){}, living:new Map([[4418, body]])};
  return {world, body, point};
}

test('one-based touch selection follows the physical motor across slot changes and never picks a substitute', () => {
  const {world, body, point} = scene();
  noteTouch(point, 9, .2, .5, -.6, 0); // Warm-up predates this clip.
  const read = followTouch(world, 4418, 2);
  assert.equal(read().recent, undefined);
  assert.equal(read().cell, 2);
  body.massPoints.shift();
  assert.equal(read().cell, 1);
  assert.equal(pinnedMotor(world, body, read().pin), point);
  body.massPoints[0] = {...point};
  assert.deepEqual(read(), {role:'Swimmer', alive:true, lost:true});
  body.massPoints[0] = point;
  assert.equal(read().pin, undefined);
  world.living.delete(4418);
  assert.equal(read().alive, false);
});

test('dated contact effort is detached from both newer samples and the water push this tick', () => {
  const {world, point} = scene(NodeType.JET);
  world.controller = 'genetic';
  const read = followTouch(world, 4418, 2);
  noteTouch(point, 10, .2, .5, -.6, 0);
  setMotorFlow(point);
  const first = read();
  assert.equal(first.role, 'Jet');
  assert.equal(first.sample.reference, Math.tanh(.7));
  assert.equal(first.sample.command, 0);
  world.tick++;
  setMotorFlow(point, -.2, .3);
  point.currentExertionLevel = .4;
  const next = read();
  assert.equal(next.sample, undefined);
  assert.equal(next.command, .4);
  assert.deepEqual(next.recent, first.sample);
  world.tick++;
  noteTouch(point, 12, 1, .5, -.6, Math.tanh(.4));
  setMotorFlow(point);
  assert.equal(read().sample.tick, 12);
  assert.equal(next.recent.tick, 10);
  assert.deepEqual(first.flow, {x:0,y:0});
  assert.deepEqual(next.flow, {x:-.2,y:.3});
  point.detached = true;
  assert.equal(read().lost, true);
});

test('touch films reject remote, incompatible or ambiguous targets', () => {
  const {world, body, point} = scene();
  for (const patch of [{buffers:{}}, {rules:TOUCH_RULES-1}, {controller:'neural'}, {step:undefined}])
    assert.throws(() => followTouch({...world, ...patch}, 4418, 2), /local/);
  for (const cell of [0, 1, 1.5, 3]) assert.throws(() => followTouch(world, 4418, cell), /living/);
  assert.throws(() => followTouch(world, 5, 2), /living/);
  body.massPoints.push({...point});
  assert.throws(followTouch(world, 4418, 2), /Ambiguous/);
});

test('the bars keep the last contact date while the arrow reports the current measured flow', t => {
  const {world, point} = scene();
  const read = followTouch(world, 4418, 2);
  const labels = [];
  const ctx = new Proxy({fillText(label){ labels.push(label); }}, {get:(obj,k)=>obj[k] ?? (()=>{})});
  const canvas = {getContext:()=>ctx};
  globalThis.document = {createElement:()=>canvas};
  t.after(()=>delete globalThis.document);
  const paint = touchOverlay({width:1200, height:880}, 4418);
  paint(read(), world.tick);
  assert.ok(labels.includes('Unmeasured'));
  noteTouch(point, 10, .2, .5, -.6, 0);
  setMotorFlow(point);
  paint(read(), world.tick);
  assert.ok(labels.includes('0%') && labels.includes('60%') && labels.includes('None'));
  world.tick += 2;
  setMotorFlow(point, .04, .08);
  labels.length = 0;
  assert.equal(paint(read(), world.tick), canvas);
  for (const label of ['Contact sample at 10', 'Tick 12', '2 ticks ago', 'Gold arrow']) assert.ok(labels.includes(label));
});
