import assert from 'node:assert/strict';
import test from 'node:test';
import { defensePanel, inspectDefense } from '../../sim-server/public/observatory/defenseView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { withholdBite } from '../../sim-server/public/full-sim/js/engine/kinRecognition.mjs';

const row=(key,value)=>key+' '+value+'\n';

test('Spare kin belongs to each feeding fang across worker transfer and recording',async t=>{
  const w=await createBasin({rules:192,seed:1321,scale:1,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  w.step();
  const b=w.living.get(7);
  const [,a,c]=b.massPoints;
  a.spareKin=true;
  c.spareKin=false;
  assert.equal(b.massPoints[9].thorn,true);
  const child={id:901,parentBodyId:b.id};
  assert.ok(withholdBite(b,a,{item:{bodyRef:child}},{surfaceTick:w.tick}));
  const {packet,transfer}=packView(w,b.id);
  withholdBite(b,a,{item:{bodyRef:b}},{surfaceTick:w.tick+1});
  a.spareKin=false;
  for(const view of [unpackRecording(structuredClone(packet)),unpackDisplay(structuredClone(packet,{transfer}))]){
    const body=view.living.get(b.id),detail=view.development;
    const html=()=>defensePanel(view,body,detail,row).html;
    assert.equal(detail.defense.kin[9],null);
    assert.match(html(),/Spared now Offspring #901/);
    assert.match(html(),/Fang 2 [\s\S]*?Spare kin On[\s\S]*?Fang 3 [\s\S]*?Spare kin Off/);
    assert.equal(html().match(/Spare kin/g).length,3);
    assert.doesNotMatch(html().split('Thorn 10 Fixed')[1],/Spare kin/);
    view.selectedId=-1;
    assert.doesNotMatch(html(),/Spare kin|Spared now|Last spared/);
  }
});

test('only a credible observed contact can label the last spared surface',()=>{
  const p={nodeType:0,fangBias:0,spareKin:true};
  const body={id:5,massPoints:[p],springs:[],surfaceGenes:{toxin:0,retraction:.5}};
  const defense=inspectDefense(body,192);
  const html=(rules=192)=>defensePanel({rules,tick:40},body,{defense},row).html;
  assert.equal(inspectDefense(body,191).kin,undefined);
  assert.doesNotMatch(html(191),/Spare kin/);
  assert.doesNotMatch(html(),/Last spared|Spared now/);
  const [site]=defense.kin;
  for(const [reason,label] of [['parent','Parent'],['child','Offspring'],['sibling','Sibling'],['similar','Surface match']]){
    site.last={tick:37,id:0,reason};
    assert.ok(html().includes('Last spared '+label+' #0'));
  }
  site.last={tick:40,id:5,reason:'self'};
  assert.match(html(),/Spared now Own tissue/);
  for(const change of [{tick:41},{id:5},{id:-1},{id:'<img>'},{reason:'self'},{reason:'<img>'},{reason:'constructor'}]){
    site.last={tick:37,id:0,reason:'parent',...change};
    assert.doesNotMatch(html(),/Spared now|Last spared|<img>/);
  }
  site.last={tick:37,id:0,reason:'sibling'};
  site.spareKin=false;
  assert.match(html(),/Spare kin Off/);
  assert.doesNotMatch(html(),/Last spared/);
  site.spareKin='false';
  assert.doesNotMatch(html(),/Spare kin/);
});

test('kin filters use two bits per animal and a fold cannot hide a recent family encounter',async t=>{
  const {observeLife}=await import('../../sim-server/public/observatory/activity.mjs');
  const {activityBytes}=await import('../../sim-server/public/observatory/viewPacket.mjs');
  const {defenseMatch}=await import('../../sim-server/public/observatory/defenseView.mjs');
  for(const history of [false,true])assert.equal(activityBytes(17,192,history)-activityBytes(17,191,history),6);
  const w=await createBasin({rules:192,seed:1321,scale:1,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  w.step();
  w.step();
  const b=w.living.get(7),p=b.massPoints[1];
  p.spareKin=true;
  const child={id:901,parentBodyId:b.id};
  withholdBite(b,p,{item:{bodyRef:child}},{surfaceTick:w.tick-1});
  withholdBite(b,p,{item:{bodyRef:b}},{surfaceTick:w.tick});
  const has=(v,key)=>defenseMatch(v,v.living.get(b.id),key);
  const {packet}=packView(w,b.id);
  const display=unpackDisplay(structuredClone(packet));
  for(const view of [w,display,unpackRecording(packet)]){
    for(const key of ['kinFang','sparedRelative']){
      assert.equal(has(view,key),true);
      assert.equal(observeLife(view,key).count,observeLife(w,key).count);
    }
  }
  assert.match(defensePanel(display,display.living.get(b.id),display.development,row).html,/Recently spared Offspring #901/);
  assert.equal(has({...w,rules:191,living:w.living},'kinFang'),false);
  assert.equal(has({...w,living:w.living,tick:w.tick+58},'sparedRelative'),true);
  assert.equal(has({...w,living:w.living,tick:w.tick+59},'sparedRelative'),false);
  for(const q of b.massPoints)q.spareKin=false;
  const next=unpackDisplay(packView(w,b.id).packet,display);
  assert.equal(has(next,'kinFang'),false);
  assert.equal(has(next,'sparedRelative'),false);
});
