import test from 'node:test';
import assert from 'node:assert/strict';
import { contactLabels, followTeeth } from '../../sim-server/public/observatory/claspFilm.mjs';

test('a third fang can draw energy as two partners touch without impact',()=>{
  const grid={},world={tick:10,state:{spatialGrid:grid}};
  const read=followTeeth(world,0,1);
  const bodies=[0,1,2,3].map(id=>({id,massPoints:[{},{}]}));
  const hit=(a,b,work,paid=0)=>grid.observeLoad(bodies[a],bodies[b],bodies[a].massPoints[0],
    bodies[b].massPoints[1],{},work?{work,patch:{}}:null,.2,work ? .1 : 0,paid);
  const labels=()=>contactLabels({a:0,b:1,fangs:read()}).map(r=>r.label);
  hit(2,3,.1,4);
  assert.equal(read(),undefined);
  hit(2,0,.12,1);
  hit(1,0,0);
  assert.deepEqual(labels(),['#1 touched #0 · no impact','#2 bit #0']);
  const first=read();
  assert.equal(first[1].wear,0);
  world.tick++;
  assert.equal(read(),undefined);
  hit(1,0,.1);
  assert.deepEqual(labels(),['#1 wore down #0’s armor']);
  hit(0,1,.2,4);
  assert.deepEqual(labels(),['#0 bit #1']);
  assert.equal(read().length,2);
  assert.equal(first[0].attacker,2);
  assert.throws(()=>followTeeth(world,0,1),/observer/);
});
