import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedGroup,sharedPanel,sharedTarget,sharedSupports } from '../../sim-server/public/observatory/siteRelatives.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';

const key='growth-site-0-1';
function fixture(){
  const animal=(id,parentBodyId,pollenParentId=null,reach=8.66)=>{
    const massPoints=[{nodeType:0,thorn:true,pos:{x:5,y:3},radius:1.4},{nodeType:1,pos:{x:10,y:4},radius:1.2}];
    return {id,parentBodyId,pollenParentId,generation:id,massPoints,observation:{regionId:id%2},
      springs:[{p1:massPoints[1],p2:massPoints[0]}],
      tipEdges:new Map([[0,{key,tip:0,neighbor:1,root:null,reach}]])};
  };
  const population=[animal(0,null),animal(1,0),animal(2,1),animal(3,1),animal(4,7,2,7.5),animal(5,1)];
  population[5].tipEdges.get(0).key='growth-site-9-1';
  population[5].tipEdges.set(1,{...population[5].tipEdges.get(0)});
  return {buffers:[],rules:161,tick:400,population,tipOwners:population,living:new Map(population.map(b=>[b.id,b]))};
}

test('the shared site finder needs two owners, preserves ID zero, and can target one region',()=>{
  const w=fixture();
  assert.deepEqual([...sharedSupports(w).keys()],[0,1,2,3,4]);
  assert.equal(observeLife(w,'sharedSupport').count,5);
  assert.equal(observeLife(w,'sharedSupport',1).count,2);
  w.tipOwners=[];
  assert.equal(observeLife(w,'sharedSupport').count,0);
});

test('cycle through coexisting relatives and compare mutated reach at a stable site',()=>{
  const w=fixture(),b=w.living.get(2);
  const page=n=>sharedGroup(w,b,key+'/1',n);
  assert.deepEqual(page(0).members.map(r=>[r.body.id,r.label]),[[2,'Selected'],[1,'Parent'],[0,'Grandparent']]);
  assert.deepEqual(page(1).members.map(r=>[r.body.id,r.label]),[[2,'Selected'],[4,'Child'],[3,'Sibling']]);
  assert.deepEqual(page(2),page(0));
  const panel=sharedPanel(w,b,key,1);
  assert.match(panel,/Reach 7.50/);
  assert.match(panel,/Thorn ↔ Mouth/);
  assert.match(panel,/5 living/);
  assert.equal(sharedPanel(w,b,'growth-compare'),'');
  b.tipEdges.get(0).reach=undefined;
  assert.doesNotMatch(sharedPanel(w,b,key),/NaN|undefined/);
});

test('reject a stale click after a death, spring loss or change of selected body',()=>{
  const w=fixture(),b=w.living.get(2);
  assert.equal(sharedTarget(w,2,0,key),w.living.get(0));
  assert.equal(sharedTarget(w,2,5,key),undefined);
  w.living.delete(0);
  assert.equal(sharedTarget(w,2,0,key),undefined);
  b.tipEdges=null;
  assert.equal(sharedTarget(w,2,3,key),undefined);
  assert.equal(sharedPanel(w,b,key),'');
});
