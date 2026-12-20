import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mapColumns } from '../../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { ORGAN_LABELS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { IMAGE, POSE, createTemporal, driveTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { inspectResponses, mapDecisions } from '../../sim-server/public/observatory/responses.mjs';
import { mapChoiceView } from '../../sim-server/public/observatory/mapChoiceView.mjs';

function sample(mask, mixed = false, type = N.JET) {
  const massPoints = [N.EYE, type, N.EYE].map((nodeType,i) =>
    ({ nodeType, policyOrigin:'locus/nested/'+i, eyeTargetType:0 }));
  const map = mapColumns(massPoints);
  const inputs = ['prefix', ...map, 'motion', ...massPoints.flatMap(p =>
    ORGAN_LABELS.map(k => 'organ/'+p.policyOrigin+'/'+p.nodeType+'/'+k))];
  const outputs = [0,1,2,3].map(i=>'locus/nested/1/'+type+(type===N.JET?'/JET/':'/SWIMMER/')+i);
  const policyLayout = { inputs, outputs }, gene = { mask, halfLife:5, rate:.05 };
  if (mixed) gene.mix = 77;
  const temporal = createTemporal(policyLayout,gene);
  const n = temporal.slots.length;
  const pendingState = inputs.map(()=>0);
  driveTemporal(temporal,pendingState,[0,0,0,0]);
  const biasesO = [.75,0,.23,0];
  const nd = { temporal, policyLayout, pendingState, biasesO, restingThrust:true,
    inputVectorSize:inputs.length, bodyMapWidth:map.length, motionStart:map.length+1,
    weightsHO:outputs.map(()=>[0]), hiddenState:[0], temporalUpdates:3 };
  const body = { massPoints, brain:{brainNode:{neuronData:nd},heading:2.1} };
  return { nd, body, n, cells:massPoints.map(p=>({type:p.nodeType})), draw() {
    const raw = nd.rawOutputs = [...biasesO];
    driveTemporal(temporal,pendingState,raw);
    nd.currentFrameActionDetails = [0,2].map(i=>({outputIndex:i,mean:raw[i],sampledAction:raw[i]+(i ? .1 : .05)}));
  }};
}

const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-12, a+' vs '+b);

test('the last eye and its own tissue keep separate labels through nested cell addresses', () => {
  for (const [bit,label,type] of [[IMAGE,'Target lateral position',N.JET],[POSE,'Cell lateral position',N.SWIMMER]]) {
    const {body,n,nd,draw} = sample(bit,false,type);
    const s = nd.temporal;
    nd.pendingState[s.slots[n-1]] = .4;
    s.weights[2*n-1] = 1.4;
    draw();
    const saved = structuredClone(body);
    const source = inspectResponses(body).rows[0].sample.source;
    assert.equal(source.cell,2);
    assert.equal(source.sense,label);
    const result = mapDecisions(body);
    const q = result[bit===IMAGE?'image':'pose'];
    assert.equal(Object.keys(result).length,1);
    assert.equal(q.cell,2);
    close(q.withoutAngle,.33 + (type===N.JET?Math.PI:0));
    close(q.actual,Math.tanh(.8));
    close(q.without,q.actual);
    assert.ok(q.shift>.8);
    assert.deepEqual(body,saved);
    nd.currentFrameActionDetails = [];
    assert.equal(mapDecisions(body),undefined);
  }
});

test('muting a family preserves other normalized signals and reevaluates mixed commands', () => {
  const {body,n,nd,draw} = sample(IMAGE|POSE,true);
  const s = nd.temporal;
  for (const [j,i] of s.slots.entries()) nd.pendingState[i]=j%2 ? .08 : -.23;
  for (let j=0;j<s.weights.length;j++) s.weights[j]=Math.sin(j*.51);
  draw();
  const baseline=structuredClone(body);
  const result=mapDecisions(body);
  for (const key of ['image','pose']) {
    const values = s.slots.map((i,j)=>nd.policyLayout.inputs[i].startsWith(key+'/') ? 0 : s.senses[2*n+j]);
    const mixed=s.products.map(([id,...selectors])=>{
      let a=0,b=0;
      for(const [i,k] of selectors.entries()) {
        const v=Math.sign(k)*values[Math.abs(k)-1];
        if (i%2===0) a+=v; else b+=v;
      }
      return a*b*(id<0?1:Math.sqrt(15/72));
    });
    const norm=Math.max(1,Math.hypot(...mixed));
    const sum = m => values.reduce((r,v,j)=>r+v*s.weights[n*m+j],0)+
      mixed.reduce((r,v,j)=>r+v/norm*s.weights[2*n+m*mixed.length+j],0);
    close(result[key].without,Math.max(0,Math.tanh(.8+sum(0))));
    close(result[key].withoutAngle,.33+Math.PI+sum(1));
  }
  assert.deepEqual(body,baseline);
});

test('paired thrust dials show only valid samples, with no fictional direction at rest', () => {
  const {body,n,nd,draw,cells} = sample(IMAGE);
  const s=nd.temporal;
  nd.pendingState[s.slots[0]]=1;
  s.weights[0]=-3;
  draw();
  const data = { mapChoice:mapDecisions(body), responses:inspectResponses(body) };
  const view = () => mapChoiceView(cells,data,114);
  assert.equal(mapChoiceView(cells,data,113),'');
  assert.match(view(),/Jet 2/);
  assert.match(view(),/Idle/);
  assert.match(view(),/On \/ off/);
  assert.doesNotMatch(view(),/° apart/);
  const q = data.mapChoice.image;
  for (const bad of [{angle:NaN},{cell:1},{without:2},{shift:1.6},{cell:-1}]) {
    data.mapChoice.image={...q,...bad};
    assert.doesNotMatch(view(),/Jet 2|NaN|Idle/);
  }
  s.weights.fill(0);
  draw();
  // Prescribe the angle after adaptation so the expected turn is exact.
  s.weights[n]=Math.PI/(2*s.senses[2*n]);
  const direction = nd.currentFrameActionDetails[1];
  direction.sampledAction += Math.PI/2;
  direction.mean += Math.PI/2;
  data.mapChoice=mapDecisions(body);
  assert.match(view(),/90° apart/);
  data.mapChoice=undefined;
  assert.match(view(),/No new command/);
});
