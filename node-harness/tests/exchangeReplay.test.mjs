import test from 'node:test';
import assert from 'node:assert/strict';
import {exchangeFrame as frame} from '../../sim-server/public/observatory/exchangeScene.mjs';

test('A seed and two reversals on one uninterrupted grip',()=>{
  assert.equal(frame(17472).leaf,100);
  assert.equal(frame(17473).leaf,56.9526);
  for(const wash of [true,false]){
    const reversal=wash?17728:17742;
    for(let t=17369;t<=17844;t++){
      const r=frame(t,wash);
      assert.equal(Math.sign(r.flow),t<17473||t>=reversal?-1:1);
      assert.equal(r.reverse,reversal);
      assert.equal(Math.sign(r.eye-r.leaf),Math.sign(r.flow));
      assert.equal(r.washing,wash&&(t<17545||t>=17787));
      assert.equal(r.tick,t);
    }
  }
  const r=frame(17844);
  assert.equal(r.count,234);
  assert(Math.abs(r.sent-.0438901364)<1e-8);
  assert(Math.abs(r.received-2.2355119393)<1e-8);
});
test('Disabling pores never invents transfers from differences in cell reserves',()=>{
  for(const wash of [true,false])for(let t=17369;t<=17844;t++){
    const r=frame(t,wash,false);
    assert.equal(r.flow,0);
    assert.equal(r.reverse,null);
    if(!wash)assert.equal(Math.abs(r.eyeGain)+Math.abs(r.leafGain),0);
    for(const v of [r.eye,r.leaf])assert(v>=50&&v<=100);
  }
  assert.equal(frame(17844,true,false).count,234);
  assert.equal(frame(17844,false,false).count,0);
});
test('End-of-tick differences use the same animal in the grip-only world',()=>{
  const gains=(wash,pores)=>{
    const r=frame(17844,wash,pores);
    return [r.eyeGain,r.leafGain];
  };
  assert.deepEqual(gains(true,true),[1.8759,2.2532]);
  assert.deepEqual(gains(false,true),[2.1092,-2.1222]);
  assert.deepEqual(gains(true,false),[-.3026,4.4445]);
  assert.deepEqual(gains(false,false),[0,0]);
  assert(frame(17844,true,true).activity>frame(17844,false,true).activity);
  for(const tick of [17368,17473.5,17845,NaN])assert.throws(()=>frame(tick));
});
