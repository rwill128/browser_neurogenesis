import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackRecording, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { mealKey, selectedMeal, mealCard } from '../../sim-server/public/observatory/sharedSeedView.mjs';
import { validSharedSeeds } from '../../sim-server/public/observatory/sharedSeeds.mjs';
import { reviewDescription } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const meal = {
  serial: 2, parent: 0, donor: 8864, release: 6162, formed: 6163, first: 6305, firstEater: 6965,
  start: 6305, last: 6335, provision: 467, earlier: 0, remaining: 0, other: 0,
  coTicks: 0, coRuns: 0, lastTogether: null, parts: [
    {id:6965,first:6305,last:6321,amount:350,bites:17,slot:10},
    {id:9124,first:6329,last:6335,amount:117,bites:7,slot:2},
  ],
};

test('a live reader can finish a meal that left the feed without following the wrong eater or carrying it into a recording',()=>{
  const w={tick:6335, living:new Map([[9124,{}]]), sharedSeeds:{since:6000,rows:[meal]}};
  const token=mealKey(meal);
  assert.equal(selectedMeal(w,9124,token),meal);
  assert.equal(selectedMeal(w,6,token),undefined);
  assert.equal(selectedMeal(w,9124,'wrong'),undefined);
  w.sharedSeeds=undefined;
  assert.equal(selectedMeal(w,9124,token),undefined);
  assert.equal(selectedMeal(w,9124,token,meal),meal);
  assert.equal(selectedMeal({...w,tick:6310},9124,token,meal),undefined);
  const html=mealCard(w,meal);
  assert.match(html,/Seed from #0 · Pollen #8864/);
  assert.match(html,/#6965 · died/);
  assert.doesNotMatch(html,/data-body="6965"/);
  assert.match(html,/data-body="9124"/);
  assert.match(html,/350\.0/);
  assert.match(html,/different ticks/);
  const shown=mealCard(w,{...meal,earlier:9,remaining:31,coTicks:1},9124);
  assert.doesNotMatch(shown,/data-body/);
  assert.match(shown,/Earlier bites/);
  assert.match(shown,/Left at last bite/);
  assert.match(shown,/Simultaneous bites on 1 tick/);
});

test('bite ranges must support the recorded overlap',()=>{
  const check = row => validSharedSeeds({since:6000,rows:[row]},6335,168);
  assert.equal(check(meal),true);
  assert.equal(check({...meal,coTicks:1,coRuns:1,lastTogether:6330}),false);
  assert.equal(check({...meal,parts:[{...meal.parts[0],bites:1},meal.parts[1]]}),false);
});

test('optional meal history round trips, clears on reuse and cannot displace existing review data',async t=>{
  const config={seed:1327,scale:2,habitat:'archipelago',controller:'adaptive',gpu:false,rules:168};
  const w=await createBasin(config), ref=await createBasin(config);
  t.after(()=>{w.dispose();ref.dispose()});
  const empty=packView(w).packet;
  for(let i=0;i<6;i++){w.step();ref.step()}
  const [a,b]=w.population;
  const mote={bitten:{tick:5,eater:a.id,provision:42}}, child={parentBodyId:0,creatureEnergy:24};
  const grid=w.state.spatialGrid;
  grid.observeSeedBite(a,a.massPoints[0],mote,child,5,18);
  child.creatureEnergy=0;
  grid.observeSeedBite(b,b.massPoints[0],mote,child,6,24);
  const {packet}=packView(w,null,null,{exactGeometry:true});
  const live=unpackDisplay(packet);
  assert.deepEqual(live.sharedSeeds.rows[0].parts.map(p=>p.amount),[18,24]);
  assert.deepEqual(unpackRecording(packet).sharedSeeds,live.sharedSeeds);
  const invalid=structuredClone(packet.sharedSeeds);
  invalid.rows[0].remaining=1;
  assert.throws(()=>unpackRecording({...packet,sharedSeeds:invalid}),/Invalid shared seed history/);
  assert.equal(unpackDisplay(empty,live).sharedSeeds,undefined);
  const {sharedSeeds,...prior}=packet;
  const full=reviewDescription(prior);
  assert.deepEqual(reviewDescription(packet,full.description.byteLength),{...full,sharedSeedsSkipped:'description size limit'});
  assert.equal(await digest(w),await digest(ref));
});
