import assert from 'node:assert/strict';
import test from 'node:test';
import {plotSplits, showSplitWatch, splitCard, splitTarget} from '../../sim-server/public/observatory/branchLossView.mjs';

const row = {
  id:0,tick:15620,energy:188.36,links:[[0,1],[1,2],[2,3]],
  cells:['kept','kept','expired','shed'].map((loss,i)=>({
    loss,x:97+2*i,y:50,radius:.8,role:['Eye','Jet','Neuron','Swimmer'][i],
  })),
};
const world = () => ({
  width:100,height:100,tick:15621,rules:160,living:new Map([[0,{id:0}],[1,{id:1}]]),
  branchLosses:[{...row,id:2},row,{...row,tick:15619},{...row,id:1,tick:15618}],
});

test('split watch cycles surviving bodies, once each, never selects a child or a different split',()=>{
  const w=world(),span={},small={},b={dataset:{},querySelector:q=>q==='span'?span:small};
  showSplitWatch(b,w);
  assert.equal(b.hidden,false);
  assert.equal(span.textContent,'#0 · 1 cell');
  assert.match(small.textContent,/15,620/);
  assert.equal(splitTarget(b,w).id,0);
  showSplitWatch(b,w);
  assert.equal(splitTarget(b,w).id,1);
  showSplitWatch(b,w);
  w.branchLosses.unshift({...row,tick:15621});
  assert.equal(splitTarget(b,w),null);
  showSplitWatch(b,w);
  assert.equal(splitTarget(b,w).id,0);
  w.living.delete(0);
  assert.equal(splitTarget(b,w),null);
  delete w.branchLosses;
  showSplitWatch(b,w);
  assert.ok(b.hidden && b.disabled);
  assert.equal('body' in b.dataset,false);
  assert.equal(splitTarget(b,w),null);
});

test('body split distinguishes expiry, disconnection and capacity loss without relying on color',()=>{
  const card=splitCard(row);
  assert.match(card,/1 expired<\/b>Neuron/);
  assert.match(card,/1 detached<\/b>Swimmer/);
  assert.match(card,/2 remained/);
  assert.match(card,/188.4.*capacity/);
  assert.doesNotMatch(card,/undefined|NaN/);
  assert.equal(splitCard(null),'');
  assert.doesNotMatch(splitCard({...row,energy:0}),/Reserves fell/);
  assert.match(splitCard({...row,energy:.001}),/less than 0.1/);
});

test('rings follow the original seam image, fade with simulation time and hide on rewind or reduced motion',()=>{
  const w=world(),view={x:0,y:50,z:3,w:120,h:120};
  const svg={style:{},setAttribute(){}}, layer={firstElementChild:svg};
  w.branchLosses=[row];
  const draw=(focus=null,reduced=false)=>plotSplits(layer,w,view,focus,reduced);
  draw();
  assert.equal(layer.hidden,false);
  assert.equal(svg.innerHTML.match(/<circle /g).length,2);
  assert.match(svg.innerHTML,/cx="63".*cx="69".*stroke-dasharray/);
  draw(null,true);
  assert.ok(layer.hidden);
  w.tick=row.tick+55;
  draw();
  assert.ok(layer.hidden);
  draw({id:0});
  assert.ok(!layer.hidden);
  w.tick=row.tick+120;
  draw({id:0});
  assert.ok(layer.hidden);
  w.tick=row.tick-1;
  draw();
  assert.ok(layer.hidden);
  w.tick=row.tick;
  view.z=.9;
  draw();
  assert.ok(layer.hidden);
  plotSplits(layer,null,view,null,false);
  assert.ok(layer.hidden);
});
