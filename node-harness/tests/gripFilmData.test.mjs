import assert from 'node:assert/strict';
import test from 'node:test';
import {gripFilmData} from '../gripFilmData.mjs';

function scene(){
  const row={a:2,b:1,i:0,j:0,flow:.25,scrubA:.5,scrubB:0};
  const frame=(tick,links,received)=>({tick,exchange:{a:1,b:2,links,sent:0,received}});
  const clip={seed:4,scale:8,rules:158,originTick:9,follow:1,partner:2,ticksPerFrame:1,
    fps:12,frames:3,samples:[frame(9,[],0),frame(10,[{...row}],.25),frame(11,[],.25)]};
  const trial={seed:4,scale:8,rules:158,from:9,mode:'normal',results:[{a:{id:1},b:{id:2}}],
    measure:{frames:[{tick:10},{tick:11}],sites:[{body:2,radius:1},{body:1,radius:1}],
      links:[{tick:10,i:0,j:1,row,radiusP:2,radiusQ:1}],strikes:[
        {attacker:2,target:1,tick:10,thorn:false,removed:3,credited:2.25},
        {attacker:1,target:2,tick:11,thorn:true,removed:1,credited:0}]}};
  clip.samples[0].exchange.strikes=[];
  clip.samples[1].exchange.strikes=[{...trial.measure.strikes[0]}];
  clip.samples[2].exchange.strikes=[{...trial.measure.strikes[1]}];
  return [clip,trial];
}

test('the film uses current cell area, separate bite credit, and wounds on release',()=>{
  const {frames,events}=gripFilmData(...scene());
  assert.equal(frames[1].total[0].fromGrip,.25);
  assert.equal(frames[1].total[0].cleaning,4);
  assert.equal(frames[1].total[0].bitten,3);
  assert.equal(frames[1].total[1].fromFang,2.25);
  assert.equal(frames[1].total[1].thorn,0);
  assert.equal(frames[2].grips,0);
  assert.equal(frames[2].total[1].thorn,1);
  assert.equal(frames[2].delta[0].fromFang,0);
  assert.equal(frames[2].total[0].bitten,3);
  assert.equal(events.find(e=>e.name==='Release').frame,2);
});
test('a skipped step, altered flow, wrong rule or missing receipts cannot caption another recording',()=>{
  for(const change of [(c,t)=>t.measure.frames[0].tick++,(c,t)=>t.measure.links[0].row.flow++,
      c=>c.ticksPerFrame++,(c,t)=>t.rules--,(c,t)=>delete t.measure.strikes,
      c=>c.samples[1].exchange.strikes[0].credited++,
      c=>c.gripControl='apart',(c,t)=>t.mode='grip-only']){
    const input=scene();
    change(...input);
    assert.throws(()=>gripFilmData(...input));
  }
});

test('a cleaning or exchange control can only caption a matching trial with that channel silent',()=>{
  for (const mode of ['closed','unclean']) {
    const [c,t]=scene();
    c.gripControl=t.mode=mode;
    assert.throws(()=>gripFilmData(c,t));
    for(const link of [c.samples[1].exchange.links[0],t.measure.links[0].row]){
      if(mode==='closed')link.flow=0;
      else link.scrubA=0;
    }
    if(mode==='closed')for(const s of c.samples)s.exchange.received=0;
    assert.equal(gripFilmData(c,t).mode,mode);
  }
});
