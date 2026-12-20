import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTACT, FLOW, MEMBRANE, createTemporal, driveTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { historyGroups, receiptCorrection } from '../../sim-server/public/observatory/historyCues.mjs';

const jet=[0,1,2,3].map(i=>'locus/4/3/7/JET/'+i);
const grip=[0,1].map(i=>'locus/4/5/3/GRABBER_TOGGLE/'+i);
const outputs=[...jet,...grip];
const sites=['dev/site-6/locus/4/0/1/Uptake','locus/4/1/0/Uptake','locus/4/2/1/Uptake'];
const inputs=names=>['body/1',...names.map(key=>'organ/'+key)];
const gene={mask:CONTACT,halfLife:3,rate:.1};
const groups=(temporal,policyLayout)=>historyGroups({temporal,policyLayout});

test('two mouths share a correction, leaving fang intake and unrelated motor rows alone',()=>{
  const layout={inputs:inputs(sites),outputs};
  const s=createTemporal(layout,gene,{recordReceipt:true});
  s.senses.set([.5,-.25,-.125],6);
  s.received=Float64Array.of(1,-.5,.5, -.5,.375,.25, 0,0,0);
  s.weights.set([0,-2,.25, .5,1.5,-.25, 0,-1,0]);
  const channels=groups(s,layout), saved=structuredClone(s);
  assert.deepEqual(receiptCorrection(s,channels.get('mouth')),Float64Array.of(.46875,-.5625,0));
  assert.deepEqual(receiptCorrection(s,channels.get('fang')),Float64Array.of(-.375,.28125,-.25));
  assert.deepEqual(s,saved);
});

test('known-zero receipt, no change, and unavailable history have distinct meanings',()=>{
  const layout={inputs:inputs(sites),outputs};
  const s=createTemporal(layout,gene,{recordReceipt:true});
  const mouth=groups(s,layout).get('mouth');
  assert.equal(s.received,null);
  s.weights.set([1,2,-1]);
  assert.equal(receiptCorrection(s,mouth),null); // quiet
  s.senses.set([.5,-.25,.5],6);
  assert.equal(receiptCorrection(s,mouth),null); // two contributions cancel
  s.weights[2]=0;
  assert.deepEqual(receiptCorrection(s,mouth),Float64Array.of(-.5,0,0));
  s.received=s.weights.slice();
  s.weights[1]=-2; // only the fang changed
  assert.equal(receiptCorrection(s,mouth),null);
  delete s.received;
  assert.throws(()=>receiptCorrection(s,mouth));
});

test('a quiet first column cannot hide a later learned or forgotten direct link',()=>{
  const layout={inputs:inputs(sites),outputs};
  const s=createTemporal(layout,gene,{recordReceipt:true});
  const mouth=groups(s,layout).get('mouth');
  s.senses[8]=-.5; // only the second mouth has a nonzero reading
  s.weights[5]=.75;
  assert.equal(s.received,null);
  assert.deepEqual(receiptCorrection(s,mouth),Float64Array.of(0,.375,0));
  s.received=s.weights.slice();
  s.weights.fill(0);
  assert.deepEqual(receiptCorrection(s,mouth),Float64Array.of(0,-.375,0));
});

test('a shared mouth × mouth product is restored once, even when both factors are omitted',()=>{
  const layout={inputs:inputs(sites),outputs};
  const s=createTemporal(layout,{...gene,mix:0},{recordReceipt:true});
  const mouth=groups(s,layout).get('mouth');
  const pair=s.products.findIndex(([,a,b])=>mouth.includes(a-1) && mouth.includes(b-1));
  assert.ok(pair>=0);
  // Pure pairs follow all three direct motor rows. Only the direction
  // coefficient differs from its receipt.
  const i=3*3+s.products.length+pair;
  s.weights[i]=1.5;
  s.received=new Float64Array(s.weights.length);
  s.received[i]=-.5;
  driveTemporal(s,[0,0,0,0],new Float64Array(outputs.length));
  driveTemporal(s,[0,.25,.5,.75],new Float64Array(outputs.length));
  const product=s.senses[6]*s.senses[8];
  assert.ok(product>0);
  assert.deepEqual(receiptCorrection(s,mouth),Float64Array.of(0,-2*product,0));
});

test('signed projections use four full readouts, retaining the live remainder of a mixed feature',()=>{
  const layout={outputs,inputs:inputs([
    'dev/site-6/locus/4/0/1/Food trace','dev/site-6/locus/4/0/1/Trace change',
    'locus/4/3/7/Membrane response','locus/4/3/7/Forward flow',
    'locus/4/3/7/Lateral flow','locus/4/9/7/Membrane response',
  ])};
  const recipe={...gene,mask:MEMBRANE|FLOW,mix:9};
  const source=createTemporal(layout,recipe);
  for (let i=0;i<source.weights.length;i++) source.weights[i]=((i*17)%29-14)/8;
  const s=createTemporal(layout,recipe,{source,previous:layout,transfer:.25,recordReceipt:true});
  for (let i=0;i<s.weights.length;i++) s.weights[i]+=((i*13)%19-9)/16;
  const trace=groups(s,layout).get('trace');
  assert.deepEqual(trace,[0,1]);
  const n=s.slots.length;
  const state=[0,.25,-.2,.6,-.7,.4,.3];
  driveTemporal(s,state.map(()=>0),new Float64Array(outputs.length));
  const before=s.senses.slice();
  // Independent forward passes begin before adaptation, with an explicit
  // removal of both trace readings after normalization and before projection.
  function read(weights,omit) {
    const trial={...s,products:s.products,senses:before.slice(),weights};
    const out=new Float64Array(outputs.length);
    driveTemporal(trial,state,out,()=>{
      if (omit) trial.senses.fill(0,2*n,2*n+2);
    });
    return {out,productNorm:Math.hypot(...trial.senses.slice(3*n))};
  }
  const live=read(s.weights,false), reduced=read(s.weights,true);
  assert.ok(Math.abs(live.productNorm-1)<1e-14);
  assert.ok(reduced.productNorm>.5 && reduced.productNorm<.9);
  driveTemporal(s,state,new Float64Array(outputs.length));
  for (const receipt of [s.received,null]) {
    s.received=receipt;
    const weights=receipt??new Float64Array(s.weights.length);
    const full=read(weights,false), omitted=read(weights,true);
    const saved=structuredClone(s);
    const delta=receiptCorrection(s,trace);
    assert.ok(delta instanceof Float64Array && delta.length===outputs.length/2);
    for (let i=0;i<outputs.length;i+=2) {
      const expected=reduced.out[i]+full.out[i]-omitted.out[i]-live.out[i];
      assert.ok(Math.abs(delta[i/2]-expected)<1e-14);
    }
    assert.deepEqual(structuredClone(s),saved);
  }
});

test('a live remap follows surviving motor and receptor names, never a recycled ordinal',()=>{
  const previous={inputs:inputs(sites),outputs};
  const source=createTemporal(previous,gene,{recordReceipt:true});
  source.received=Float64Array.of(1,0,1, .5,0,.25, -.75,0,-1);
  source.senses.set([.5,-.25,.125],6);
  const layout={inputs:inputs([sites[1],sites[0],'locus/5/2/1/Uptake']),outputs:[...grip,...jet]};
  const s=createTemporal(layout,gene,{previous,source,living:true,keepWindow:true});
  const mouth=groups(s,layout).get('mouth');
  assert.deepEqual(mouth,[1,2]);
  s.senses[8]=.25; // the new mouth is active but has no receipt
  assert.deepEqual(receiptCorrection(s,mouth),Float64Array.of(-.375,.5,.25));
  s.weights[2]=.5;
  assert.deepEqual(receiptCorrection(s,mouth),Float64Array.of(-.5,.5,.25));
});
