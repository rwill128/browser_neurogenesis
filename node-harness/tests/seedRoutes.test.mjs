import test from 'node:test';
import assert from 'node:assert/strict';
import {route} from '../../scripts/seed-routes.mjs';
import {seedLabels} from '../../sim-server/public/observatory/gripSeeds.mjs';
import {prepareRoute,seedAt} from '../../sim-server/public/observatory/seedScene.mjs';
import recorded from '../../sim-server/public/observatory/seedRoutes.mjs';

test('the recorded replays distinguish rupture on descent, short-lived sprouts and reproduction',()=>{
  const [a,b,c]=recorded.map(prepareRoute);
  assert.deepEqual([a,b,c].map(r=>r.start[0]),[8119,8119,8119]);
  assert.equal(seedAt(a,10231).status,'Drifting');
  assert.equal(seedAt(a,10232).status,'Ruptured');
  assert.deepEqual(seedAt(a,12000).last,a.landing);
  assert.equal(seedAt(b,10402).status,'Sprout #4261');
  assert.equal(seedAt(b,10693).status,'#4261 died');
  assert.equal(seedAt(c,10794).status,'Sprout #4086');
  assert.equal(seedAt(c,10795).status,'#4086 had #4437');
});

function sample(){
  const j=[11,90,101,13,96,103,100,101];
  const seed={number:2,parent:1,donor:0,release:11,fertilized:13,journey:j,x:103,y:105,status:'floating'};
  const landed={...seed,x:121,y:143,journey:[...j,17,120,140,1,18,120,140],child:4,born:18,status:'sprouted'};
  const broods=[[],[seed],[landed],[{...landed,firstChild:8,reproduced:25}]];
  return {originTick:8,frames:4,ticksPerFrame:6,samples:broods.map((brood,i)=>({tick:8+6*i,exchange:{brood}}))};
}
const parse=film=>prepareRoute(route(film,'normal',11,1,0));
test('distance begins at seed formation, and the playhead follows measured landings and births',()=>{
  const r=parse(sample());
  assert.deepEqual(r.track.map(a=>a[0]),[13,14,17,18,20,26]);
  assert.equal(seedAt(r,11).status,'Pollen released');
  assert.equal(seedAt(r,13).delta,0);
  assert.equal(seedAt(r,14).delta,5);
  assert.equal(seedAt(r,16).status,'Drifting');
  assert.equal(seedAt(r,17).status,'Landed');
  assert.equal(seedAt(r,18).status,'Sprout #4');
  assert.equal(seedAt(r,24).status,'Sprout #4');
  assert.equal(seedAt(r,25).status,'#4 had #8');
});
test('reject ambiguous seeds, missing frames and changed ancestry or locations',()=>{
  for(const edit of [
    rows=>rows[1].exchange.brood.push(rows[1].exchange.brood[0]),
    rows=>rows[2].exchange.brood=[],
    rows=>rows[1].tick++,
    rows=>rows[2].exchange.brood[0].parent++,
    rows=>rows[1].exchange.brood[0].journey[2]++,
    rows=>rows[2].exchange.brood[0].child++,
  ]){
    const f=sample();edit(f.samples);
    assert.throws(()=>parse(f),assert.AssertionError);
  }
});
test('the camera key retains recent events on earlier seeds while metadata keeps every seed',()=>{
  const brood=[1,2,3,4,5].map(number=>({number,fertilized:number,status:'floating'}));
  Object.assign(brood[0],{status:'ruptured',ended:10});
  Object.assign(brood[1],{status:'sprouted',born:9,child:8});
  const labels=seedLabels(brood);
  assert.deepEqual(labels.map(x=>[x.r.number,x.caption,x.here]),[
    [1,'Ruptured',false],[2,'#8 sprouted',true],[5,'Afloat',true],
  ]);
  assert.equal(brood.length,5);
});
