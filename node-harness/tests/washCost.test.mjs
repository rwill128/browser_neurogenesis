import test from 'node:test';
import assert from 'node:assert/strict';
import {fitWashCost,paymentWindow,washFit} from '../washCost.mjs';

const contacts=[
  {tick:8,exact:true,peak:2,cap:.1,dye:.2,cost:.1},
  {tick:9,peak:1,cap:1,dye:.5,cost:.6},
  {tick:10,peak:6,cap:4,dye:.8,cost:2}
];
const replay=gate=>({from:7,to:10,measure:{target:{id:1,locus:'b'},cleaner:{id:0,locus:'a'},
  response:{gate,contacts:structuredClone(contacts)}}});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-12);
test('a saturated stroke caps payment and later encounters cannot enter a pre-bite fit',()=>{
  const reference=replay('baseline'),gate=replay('bare');
  const chosen=paymentWindow(gate,9);
  assert.equal(chosen.length,2);
  const model=washFit(reference,gate,9,false);
  near(model.fixed,.5);near(model.fitted,.6);near(model.maximum,1.1);
  const actual=washFit(reference,gate,9,true);
  near(actual.fixed,.6);near(actual.observed,.7);
  assert.equal(fitWashCost(contacts,0).fixed,0);
  assert.throws(()=>fitWashCost(chosen,1.5),/capacity/);
  assert.throws(()=>fitWashCost([{peak:NaN,cap:1}],1),/nonnegative/);
  assert.throws(()=>paymentWindow(reference,7),/window/);
  gate.measure.target.locus='another';
  assert.throws(()=>washFit(reference,gate,9,true),/Different opening/);
});
test('refitting uses realized payments alone and retains the closest run on discontinuities',async()=>{
  const {refineWashCost}=await import('../washCost.mjs');
  const fit={fixed:.4,reference:.8,target:.2,through:9,realized:true};
  const mock=cost=>async({fixed})=>{
    const r=replay({fixed});
    r.measure.response.contacts=[{...contacts[0],cost:cost(fixed)}];
    return r;
  };
  const linear=await refineWashCost(fit,3,mock(x=>x*.8));
  near(linear.fixed,.25);
  near(linear.error,0);
  assert.equal(linear.trials.length,2);
  const jump=await refineWashCost(fit,4,mock(x=>x<.3?.15:.7));
  assert.equal(jump.trials.length,5);
  near(jump.actual,.15);
  assert.equal(jump.record.measure.response.gate.fixed,jump.fixed);
  await assert.rejects(refineWashCost(fit,1,mock(()=>NaN)),/payment/);
  await assert.rejects(refineWashCost({...fit,realized:false},3,mock(()=>0)),/observed/);
});

test('a slowly draining coating near saturation does not trap the fit at peak strength',async()=>{
  const {refineWashCost}=await import('../washCost.mjs');
  const fit={fixed:.995,reference:.5,target:.498,through:9,realized:true};
  const result=await refineWashCost(fit,3,async({fixed})=>{
    const r=replay({fixed});
    r.measure.response.contacts=[{...contacts[0],cost:Math.min(.61*fixed,.48+.02*fixed)}];
    return r;
  });
  near(result.fixed,.9);
  near(result.error,0);
});
