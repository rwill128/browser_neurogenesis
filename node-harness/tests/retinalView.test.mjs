import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { RETINAL_RULES, writeRetinalChange } from '../../sim-server/public/full-sim/js/classes/retinalMotion.mjs';
import { retinalDetail, retinalPanel } from '../../sim-server/public/observatory/retinalView.mjs';

const panel = detail => retinalPanel(detail, (name,value) => name+' '+value);
function example() {
  const a = {nodeType:NodeType.EYE,eyeTargetType:EyeTargetType.PARTICLE,policyOrigin:'locus/9/1'};
  const b = {...a,eyeTargetType:EyeTargetType.FOREIGN_BODY_POINT,policyOrigin:'dev/site-23/2'};
  const key = p => 'slip/'+p.policyOrigin+'/'+p.nodeType+'/'+p.eyeTargetType;
  // The most active eye is determined by both components. Its slots need
  // not be next to one another or in the current mesh order.
  const inputs = [key(b)+'/clockwise','body/0',key(a)+'/approach',key(a)+'/clockwise',key(b)+'/approach'];
  const nd = {policyLayout:{inputs},pendingState:[-.4,1,.48,0,.3],rawOutputs:[1]};
  const body = {massPoints:[a,{nodeType:NodeType.NEURON},b],brain:{brainNode:{neuronData:nd}}};
  return {a,b,body,nd};
}

test('the inspector takes a detached, signed pair from the strongest living eye by material origin', () => {
  const {a,b,body,nd} = example();
  const result = retinalDetail(body,RETINAL_RULES);
  assert.deepEqual(result,{cell:3,approach:.3,clockwise:-.4});
  body.massPoints.reverse();
  assert.equal(retinalDetail(body,RETINAL_RULES).cell,1);
  b.eyeTargetType = EyeTargetType.PARTICLE;
  assert.deepEqual(retinalDetail(body,RETINAL_RULES),{cell:3,approach:.48,clockwise:0});
  a.detached = true;
  assert.equal(retinalDetail(body,RETINAL_RULES),undefined);
  nd.pendingState.fill(0);
  assert.deepEqual(result,{cell:3,approach:.3,clockwise:-.4});
  const html = panel(structuredClone(result));
  assert.match(html,/Cell 3/);
  assert.match(html,/role="img" aria-label="Eye 3\. Toward the eye \+0\.300\. Clockwise −0\.400/);
  assert.match(html,/M144 13H182\.700/);
  assert.match(html,/M144 13H92\.400/);
  assert.match(html,/switch targets/);
});

test('the two scales follow real retinal inputs and omit a scan with no preceding image', () => {
  const {body,nd} = example();
  nd.pendingState.fill(0);
  const current = [.8,.32,.004];
  writeRetinalChange(nd.pendingState,2,[.8,.33,0],current,0,52);
  const detail = retinalDetail(body,RETINAL_RULES);
  assert.ok(detail.approach > 0 && detail.clockwise > 0);
  assert.equal(detail.cell,1);
  writeRetinalChange(nd.pendingState,2,null,current,0,52);
  assert.equal(panel(retinalDetail(body,RETINAL_RULES)),'');
});

test('older, remapped, ambiguous and malformed readings cannot create a retinal signal', () => {
  const {body,nd} = example();
  assert.equal(retinalDetail(body,RETINAL_RULES-1),undefined);
  assert.equal(retinalDetail({massPoints:body.massPoints},RETINAL_RULES),undefined);
  nd.rawOutputs=null;
  assert.equal(retinalDetail(body,RETINAL_RULES),undefined);
  nd.rawOutputs=[1];
  nd.pendingState[2]=NaN;
  nd.policyLayout.inputs.push(nd.policyLayout.inputs[0]);
  assert.equal(retinalDetail(body,RETINAL_RULES),undefined);
  nd.pendingState.push(.1);
  assert.equal(retinalDetail(body,RETINAL_RULES),undefined);
  const valid = {cell:2,approach:.5,clockwise:0};
  for (const fields of [{cell:0},{cell:'<img>'},{cell:1.2},{approach:-1.1},{clockwise:Infinity},
    {approach:0},{approach:null},{clockwise:undefined},{clockwise:1}])
    assert.equal(panel({...valid,...fields}),'');
});
