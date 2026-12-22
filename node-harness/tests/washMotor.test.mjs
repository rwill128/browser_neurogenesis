import test from 'node:test';
import assert from 'node:assert/strict';
import {measurePush} from '../../scripts/wash-motor.mjs';

const arm = () => ({
  from:10,to:15,mode:'natural',sites:[{}, {role:'Jet'}],
  grips:[{cost:1,attempt:0},{attempt:.2,cost:3},{attempt:.3,cost:0},{}],
  frames:[
    {tick:10,target:{cell:{},motor:{x:300,y:400}}},
    {tick:11,target:{cell:{},motor:{effort:1,x:0,y:0}}},
    {tick:12,target:{cell:{},motor:{effort:.6,x:3,y:4}}},
    {tick:13,target:{cell:{},motor:{effort:.6,x:-3,y:-4}}},
    {tick:14,target:{cell:null}},
    {tick:15,target:{cell:{},motor:{x:300,y:400}}}
  ]
});

test('count water pushes by the tracked tissue after restore until its loss and separate opposing impulses',()=>{
  const r = measurePush(arm());
  assert.deepEqual(r.first,{tick:12,x:3,y:4,effort:.6,impulse:5});
  assert.deepEqual([r.ticks,r.pushes,r.x,r.y,r.impulse,r.payments,r.cost],[3,2,0,0,10,2,4]);
});

test('no action is distinct from a missing measurement or a nonmotor target',()=>{
  const a=arm();
  a.frames.length=2;
  a.sites[1].role='Swimmer';
  assert.equal(measurePush(a).first,null);
  a.frames[1].target.motor=null;
  assert.throws(()=>measurePush(a),/Missing motor sample/);
  a.sites[1].role='Fang';
  assert.throws(()=>measurePush(a));
});
