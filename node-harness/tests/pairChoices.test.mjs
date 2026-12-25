import assert from 'node:assert/strict';
import test from 'node:test';
import { biteChoices, biteStillLive, showBiteWatch } from '../../sim-server/public/observatory/biteFinder.mjs';
import { chemistryChoices, chemistryStillLive, showChemistryWatch } from '../../sim-server/public/observatory/chemistryView.mjs';
import { claspWatchChoices, showClaspWatch } from '../../sim-server/public/observatory/claspView.mjs';
import { splitChoices, showSplitWatch, splitTarget } from '../../sim-server/public/observatory/branchLossView.mjs';

const scene = () => ({
  tick:100, rules:217, living:new Map([0,1,2].map(id=>[id,{id}])),
});
const names = list => list.map(({a,b})=>[a,b]);
const button = () => ({
  b:{},span:{},small:{},dataset:{},hidden:true,
  querySelector(tag) { return this[tag]; },
});

test('bite choices collapse reciprocal attacks and reject a rewind to an earlier fight',()=>{
  const w=scene(), el=button();
  const strike=(a,b,last)=>({a,b,last,hits:1,paid:1,fang:0,target:0});
  w.biteFlow={since:40,rows:[strike(2,1,52),strike(0,1,99),strike(1,2,97),strike(0,3,100)]};
  const list=biteChoices(w);
  assert.deepEqual(names(list),[[0,1],[1,2]]);
  showBiteWatch(el,w,list[1]);
  assert.equal(el.span.textContent,'#1 & #2');
  assert.ok(biteStillLive(w,list[1]));
  w.tick=81;
  assert.ok(!biteStillLive(w,list[1]));
  showBiteWatch(el,w,null);
  assert.ok(el.disabled && !el.hidden);
  assert.equal(el.span.textContent,'');
});

test('contact choices preserve the displayed source through a reversal',()=>{
  const w=scene(), el=button();
  const sting=(a,b,tick)=>({a,b,tick,sting:.1});
  w.surfacePulses=[sting(0,1,98),sting(1,0,99),sting(1,2,100)];
  const list=chemistryChoices(w);
  assert.deepEqual(names(list),[[1,2],[1,0]]);
  showChemistryWatch(el,w,list[1]);
  assert.equal(el.b.textContent,'Watch sting');
  assert.equal(el.span.textContent,'#1 → #0');
  assert.ok(chemistryStillLive(w,list[1]));
  w.surfacePulses=[sting(0,1,100)];
  assert.ok(!chemistryStillLive(w,list[1]));
  showChemistryWatch(el,w,null);
  assert.ok(el.disabled && !el.hidden);
});

test('grip choices aggregate every link without offering a dead partner or falling back to the top row',()=>{
  const w=scene(), el=button();
  const grip=(a,b,flow)=>({a,b,flow,age:50});
  w.clasps=[grip(0,1,1),grip(0,2,.5),grip(2,0,.2),grip(2,3,1)];
  const list=claspWatchChoices(w);
  assert.deepEqual(names(list),[[0,2],[0,1]]);
  assert.equal(list[0].links,2);
  showClaspWatch(el,w,list[1]);
  assert.equal(el.span.textContent,'#0 & #1');
  showClaspWatch(el,w,undefined);
  assert.ok(el.disabled && !('body' in el.dataset));
  w.living.clear();
  assert.deepEqual(claspWatchChoices(w),[]);
});

test('explicit split selection ignores legacy navigation state and validates the observed split tick',()=>{
  const w=scene(), el=button();
  const split=(id,tick)=>({id,tick,cells:[{loss:'shed'}]});
  w.branchLosses=[split(0,100),split(1,99),split(1,98),split(3,96)];
  const list=splitChoices(w);
  assert.deepEqual(list.map(r=>r.tick),[100,99]);
  showSplitWatch(el,w,list[1]);
  assert.equal(splitTarget(el,w).id,1);
  showSplitWatch(el,w,list[1]);
  assert.equal(el.span.textContent,'#1 · 1 cell');
  w.branchLosses.splice(1,1);
  assert.equal(splitTarget(el,w),null);
  showSplitWatch(el,w,undefined);
  assert.ok(el.disabled && !('body' in el.dataset));
});
