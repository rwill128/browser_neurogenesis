import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {decodePullPlate} from '../../sim-server/public/observatory/pullPlate.mjs';
import {pullCaption} from '../../sim-server/public/observatory/pullReplay.mjs';
import {makePullPlate} from '../../scripts/make-pull-plate.mjs';

const raw=JSON.parse(await readFile(new URL('../../sim-server/public/observatory/pullPlate.json',import.meta.url)));
const plate=decodePullPlate(raw);
const at=(name,tick)=>plate.arms[name][tick-plate.first];

test('three recordings share anatomy and show paid washes separately from injury',()=>{
  assert.equal(plate.last,18902);
  assert.equal(plate.cells.length,36);
  const anchor=at('normal',18483).xy[19];
  for(const arm of Object.values(plate.arms)){
    assert.equal(arm.length,420);
    for(const [i,f] of arm.entries()){
      assert.equal(f.tick,18483+i);
      assert.deepEqual(f.xy[19],anchor);
      if(i<17)assert.ok(f.wash&&f.grip&&f.gripSite===6);
      if(i===17)assert.ok(!f.wash&&f.grip);
      if(f.loss)assert.equal(f.lastHit,0);
    }
  }
  assert.equal(at('normal',18558).grip,false);
  assert.equal(at('normal',18821).gripSite,4);
  assert.equal(at('normal',18821).wash,true);
  for(const [key,first,hits,sum] of [['normal',18744,1,'29.58'],['pair',undefined,0,'0.00'],['once',18856,17,'52.19']]){
    const arm=plate.arms[key];
    assert.equal(arm.find(f=>f.loss)?.tick,first);
    assert.equal(arm.at(-1).count,hits);
    assert.equal(arm.at(-1).total.toFixed(2),sum);
  }
});

test('skip one pull and withhold throughout retain distinct force and wound clocks',()=>{
  assert.deepEqual(Object.values(plate.arms).map(a=>a.filter(f=>f.pulled).length),[420,0,419]);
  assert.equal(at('once',18856).lastHit,0);
  assert.equal(at('normal',18856).lastHit,112);
  assert.equal(at('once',18744).lastHit,null);
  assert.equal(at('pair',18744).lastHit,null);
  assert.equal(at('normal',18744).grip,false);
  const gap=({xy})=>Math.hypot(xy[1][0]-xy[30][0],xy[1][1]-xy[30][1]);
  assert(gap(at('pair',18744))<gap(at('normal',18744)));
  assert.match(pullCaption(plate,'pair',18744),/closer/);
  assert.match(pullCaption(plate,'once',18902),/17 hits/);
});

test('missing positions, incorrect force writes and impossible targets cannot be replayed',()=>{
  for(const change of [d=>d.normal.track=d.normal.track.slice(4),d=>d.cells[30].role=2,
    d=>d.once.events.pop(),d=>d.pair.track=d.normal.track,d=>d.pair.events[0][0]=30]){
    const d=structuredClone(raw);
    change(d);
    assert.throws(()=>decodePullPlate(d),/Invalid attraction/);
  }
});

const dir=process.env.PULL_REPLAY;
test('recorded trajectories regenerate the checked-in comparison',{skip:!dir},async()=>{
  const data=await makePullPlate(join(dir,'start-18482/tick-18482.ngz'),join(dir,'poses'));
  assert.deepEqual(data,raw);
});
