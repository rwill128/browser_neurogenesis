import assert from 'node:assert/strict';
import test from 'node:test';
import { followMouth } from '../../sim-server/public/observatory/claspFilm.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';

function scene(){
  const mouth={nodeType:NodeType.EATER,localPower:1,dyeLoad:.81};
  const body={massPoints:[{},mouth],creatureEnergy:98,currentMaxEnergy:100};
  const grid={},world={living:new Map([[1,body]]),rules:158,state:{spatialGrid:grid},tick:10};
  return {world,body,mouth,grid};
}

test('a filmed mouth follows the physical cell through shedding, lost capacity and death',()=>{
  const {world,body,mouth,grid}=scene();
  const read=followMouth(world,1,2);
  assert.equal(read().activity,0);
  const particle={};
  const {contact,bite}=grid.observeFood;
  contact(body,mouth,particle);
  assert.equal(read().total,0);
  world.tick++;
  mouth.dyeLoad=.6;
  contact(body,mouth,particle);
  body.creatureEnergy=99;
  bite(body,mouth,particle,5);
  const prior=read();
  assert.ok(Math.abs(prior.activity-.25)<1e-8);
  contact(body,mouth,particle);
  body.creatureEnergy=100;
  bite(body,mouth,particle,3);
  body.massPoints.shift();
  body.currentMaxEnergy=50;
  assert.deepEqual(prior.meal,{tick:11,credit:1});
  assert.deepEqual(read().meal,{tick:11,credit:2});
  assert.equal(read().slot,0);
  assert.equal(read().reserve,100);
  assert.equal(read().capacity,50);
  body.massPoints[0]={...mouth};
  contact(body,body.massPoints[0],particle);
  bite(body,body.massPoints[0],particle,3);
  assert.equal(read().slot,-1);
  world.living.delete(1);
  assert.deepEqual(read(),{slot:-1,total:2,meal:{tick:11,credit:2}});
});

test('a recorder rejects wrong index, missing contact and an occupied observer',()=>{
  const {world,mouth,grid,body}=scene();
  assert.throws(()=>followMouth(world,1,1),/living mouth/);
  assert.throws(()=>followMouth(world,2,2),/living mouth/);
  followMouth(world,1,2);
  assert.throws(()=>followMouth(world,1,2),/observer/);
  assert.throws(()=>grid.observeFood.bite(body,mouth,{}),/contact/);
});
