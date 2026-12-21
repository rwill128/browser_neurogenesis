import test from 'node:test';
import assert from 'node:assert/strict';
import { followChild } from '../../sim-server/public/observatory/familyFilm.mjs';
import { familyFilter, familyIndex, familyMatch, familyPanel, familyTarget } from '../../sim-server/public/observatory/gripFamily.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { PULSE_TICKS } from '../../sim-server/public/observatory/surfacePulses.mjs';

const body=(id,parentBodyId=null,pollenParentId=null,absoluteAgeTicks=26)=>
  ({id,parentBodyId,pollenParentId,absoluteAgeTicks,observation:{regionId:0}});
const link=(a,b,age=5)=>({a,b,age,i:0,j:0,flow:0,forward:0,backward:0,tension:.2,
  cleanA:.25,cleanB:0,scrubA:.01,scrubB:0,match:.5,conductance:0});
const portrait=b=>'<svg>'+b.id+'</svg>';
function fixture(){
  const population=[body(0),body(1),body(2),body(3,0,1),body(4,1,0,1),
    body(5,0),body(6,null,2),body(7,3),body(8,0,2),body(9,0,0),body(10,1,2)];
  return {version:1,rules:159,tick:100,population,living:new Map(population.map(b=>[b.id,b])),
    clasps:[link(0,1,2),link(1,0),link(0,2)],surfacePulses:[]};
}
test('two roles, two partners, one count per organism and no unrelated siblings',()=>{
  const w=fixture(),index=familyIndex(w);
  assert.equal(index,familyIndex(w));
  assert.equal(index.parents.get(0).length,2);
  assert.deepEqual([...index.children.keys()],[3,4,8]);
  assert.equal(index.children.get(3).links,2);
  assert.equal(index.children.get(3).age,5);
  assert.equal(familyTarget(w,2,'familyCleaning').a,0);
  assert.equal(familyTarget(w,7,'childOfGrip'),undefined);
  assert.equal(observeLife(w,'childOfGrip').count,3);
  assert.equal(observeLife(w,'claspFamily').count,3);
  assert.equal(observeLife(w,'familyCleaning').count,3);
  assert.equal(observeLife(w,'claspFamily',null,null,false,'childOfGrip').count,0);
  const html=familyPanel(w,w.living.get(0),portrait).html;
  assert.equal(html.match(/data-family-child=/g).length,3);
  assert.match(html,/Seed parent.*?#0.*?Pollen parent.*?#1.*?data-family-child="3"/);
  assert.match(html,/Seed parent.*?#1.*?Pollen parent.*?#0.*?data-family-child="4"/);
  assert.match(html,/22 ticks before this grip/);
  assert.match(html,/Sprouted at 99.*?1 tick old/);
  assert.ok(!html.includes('pollination'));
  assert.match(html,/Has living offspring/);
  assert.match(familyPanel(w,w.living.get(3),portrait).html,/Watch parents/);
  assert.equal(familyPanel(w,w.living.get(6),portrait),undefined);
});
test('only the paying cell counts and each partner must be the actual co-parent',()=>{
  const w=fixture();
  w.clasps=[link(1,0),link(1,5),link(0,6)];
  assert.equal(observeLife(w,'familyCleaning').count,1);
  assert.equal(observeLife(w,'familyCleaning').body.id,0);
  assert.equal(familyTarget(w,1,'familyCleaning'),undefined);
  assert.equal(observeLife(w,'claspFamily',null,null,false,'claspCleaned').count,2);
  w.clasps=[{...link(1,0),scrubA:0,scrubB:.5}];
  assert.equal(observeLife(w,'familyCleaning').body.id,1);
  w.clasps=[link(0,9),link(0,5)];
  assert.equal(observeLife(w,'claspFamily').count,0);
});
test('recent wash evidence survives release for inspection only and expires with its bite',()=>{
  const w=fixture();
  w.clasps=[];
  w.surfacePulses=[{a:0,b:1,tick:90,clean:.01,bite:{tick:97}},{a:0,b:2,tick:98,sting:.1}];
  const panel=()=>familyPanel(w,w.living.get(3),portrait)?.html;
  assert.match(panel(),/Parents after release/);
  assert.doesNotMatch(panel(),/Watch parents/);
  assert.equal(observeLife(w,'childOfGrip').count,0);
  assert.equal(observeLife(w,'claspFamily').count,0);
  assert.equal(observeLife(w,'familyCleaning').count,0);
  assert.equal(familyPanel(w,w.living.get(8),portrait),undefined);
  w.tick=97+PULSE_TICKS-1;
  assert.match(panel(),/Since released/);
  w.tick++;assert.equal(panel(),undefined);
  w.tick=89;assert.equal(panel(),undefined);
});
test('seeking to a different population at the same tick drops dead family members',()=>{
  const w=fixture(),prior=familyIndex(w);
  assert.ok(familyMatch(prior,3,'childOfGrip'));
  w.living.delete(1);w.version++;
  assert.equal(familyTarget(w,3,'childOfGrip'),undefined);
  assert.equal(observeLife(w,'claspFamily').count,2);
  w.living.delete(8);w.version++;
  assert.equal(observeLife(w,'claspFamily').count,0);
  w.rules=154;w.version++;
  assert.equal(familyIndex(w).pairs.size,0);
  assert.equal(familyPanel(w,w.living.get(0),portrait),undefined);
});
test('raw, display and recorded family filters need no geometry or selected inspector',async t=>{
  const w=await createBasin({rules:159,seed:1321,scale:1,controller:'adaptive',habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  for(let i=0;i<3;i++)w.step();
  w.clasps.splice(0,w.clasps.length,link(0,1,1));
  Object.assign(w.living.get(2),{parentBodyId:0,pollenParentId:1,absoluteAgeTicks:1});
  const {packet}=packView(w,0);
  for(const v of [w,unpackDisplay(packet),unpackRecording(packet)]){
    assert.equal(observeLife(v,'childOfGrip').body.id,2);
    assert.equal(observeLife(v,'claspFamily').count,2);
    assert.equal(observeLife(v,'familyCleaning').body.id,1);
    assert.equal(familyTarget(v,1,'familyCleaning').young[0],2);
    assert.ok(!v.living.get(2).shape);
  }
});

test('the family camera follows one proven child without switching to a sibling at death',()=>{
  const w=fixture(),c=w.living.get(3);
  c.getBoundingBox=()=>({minX:-5,minY:5,width:5,height:10});
  c.massPoints=[{},{}];
  assert.throws(()=>followChild(w,0,1,5),/living child/);
  assert.throws(()=>followChild(w,0,2,3),/living child/);
  const sample=followChild(w,1,0,3);
  assert.deepEqual(sample(),{id:3,seed:0,pollen:1,sprouted:74,alive:true,x:-2.5,y:10,span:1.44*10,age:26,cells:2});
  w.living.delete(3);w.tick++;
  assert.deepEqual(sample(),{id:3,seed:0,pollen:1,sprouted:74,alive:false});
});

test('a combined search follows the co-parent actually being washed',()=>{
  const w=fixture();
  w.clasps=[link(0,1),link(2,0)];
  for(const filters of [['claspFamily','familyCleaning'],['familyCleaning','claspFamily']]){
    const shown=familyTarget(w,0,familyFilter(...filters));
    assert.equal(shown.b,2);
  }
});

test('formation comes from the actual seed, and a return requires two verified visits',()=>{
  const w=fixture(),child=w.living.get(3),a=w.living.get(0);
  const panel=()=>familyPanel(w,child,portrait).html;
  child.observation.journey={3:39,12:74};
  a.observation.gripHistory={recent:[{id:1,start:90,end:100},{id:2,start:81,end:83},{id:1,start:70,end:81}]};
  assert.match(panel(),/Seed formed at 39/);
  assert.match(panel(),/Reattached after 8 ticks apart/);
  child.observation.journey[12]=75;
  a.observation.gripHistory.recent.pop();
  assert.doesNotMatch(panel(),/Seed formed|Reattached/);
});
