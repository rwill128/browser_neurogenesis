import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { replayMealLesson } from '../../scripts/replay-meal-lesson.mjs';
import { followSeeds, replayIndividuals } from '../../scripts/replay-meal-individuals.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { noteMeal, settleMeal } from '../../sim-server/public/observatory/mealLesson.mjs';

async function basin(t,seed) {
  const w=await createBasin({rules:134,scale:1,seed,habitat:'basin',gpu:false});
  t.after(()=>w.dispose());
  while(w.tick<21) w.step();
  return w;
}

async function save(t,w) {
  const dir=await mkdtemp(join(tmpdir(),'meal-lesson-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=join(dir,'open.ngz');
  const bytes=new Uint8Array(await new Response(saveStream(w)).arrayBuffer());
  await writeFile(source,bytes);
  return {source,bytes};
}

test('a full replay reproduces both inspector pushes with an untouched control and a later water impulse',async t=>{
  const w=await basin(t,15), file=await save(t,w);
  const args={...file,id:10,meal:27,until:42,film:true};
  while(w.tick<42) w.step();
  const a=await replayMealLesson({...args,expect:await digest(w)});
  const b=await replayMealLesson({...args,pulseRms:-5});
  assert.equal(a.preview.cell,4);
  assert.equal(a.preview.tick,31);
  assert.ok(a.preview.shift>.05);
  assert.deepEqual(a.preview,b.preview);
  assert.deepEqual(a.ordinary.decision,b.ordinary.decision);
  assert.deepEqual(a.ordinary.frames.slice(0,9),a.without.frames.slice(0,9));
  assert.deepEqual(a.ordinary.frames.slice(0,10),b.ordinary.frames.slice(0,10));
  assert.notEqual(a.ordinary.end,b.ordinary.end);
  for(const run of [a,b]) {
    assert.equal(run.ordinary.end,run.reference);
    assert.notEqual(run.without.end,run.reference);
    assert.equal(run.ordinary.decision.reserve,run.without.decision.reserve);
    assert.equal(run.ordinary.opening,run.without.opening);
    assert.deepEqual(run.ordinary.commands.slice(0,4),run.without.commands.slice(0,4));
    assert.notDeepEqual(run.ordinary.decision.motors,run.without.decision.motors);
    assert.ok(Math.abs(run.ordinary.reward-run.without.reward-run.preview.amount)<1e-10);
  }
  assert.deepEqual(new Uint8Array(await readFile(file.source)),file.bytes);
});

test('the comparison includes two simultaneous payments and recomputes the forecast as room changes',async t=>{
  const w=await basin(t,6), b=w.living.get(3), nd=b.brain.brainNode.neuronData;
  assert.ok(nd.rewardBaseline>0 && nd.temporal.weights.length);
  const mouth=b.massPoints.find(p=>p.nodeType===N.EATER);
  b.creatureEnergy=b.currentMaxEnergy-40;
  for (const p of w.state.particles.slice(0,2)) Object.assign(p.pos,{x:mouth.pos.x,y:mouth.pos.y});
  const file=await save(t,w), forecasts=[];
  while(w.tick<34) {w.step();forecasts.push(nd.pendingForecast);}
  assert.ok(new Set(forecasts.slice(0,9)).size>1);
  const result=await replayMealLesson({...file,id:3,meal:22,until:34,expect:await digest(w)});
  assert.equal(result.preview.payments,2);
  assert.equal(result.preview.tick,31);
  assert.deepEqual(result.ordinary.meals.filter(m=>m.tick<31),result.without.meals.filter(m=>m.tick<31));
  assert.ok(result.ordinary.meals.some(m=>m.tick>22 && m.tick<31));
  assert.ok(result.preview.shift>0);
});

test('an isolated intervention leaves non-eaters enrolled and reproduces the single-animal branch',async t=>{
  const w=await basin(t,15), file=await save(t,w);
  const run=await replayIndividuals({...file,ticks:16,window:8});
  assert.ok(run.pairs.length>0 && run.pairs.length<run.opening.length);
  assert.equal(run.ordinary.rows.length,run.opening.length);
  assert.equal(run.ordinary.totals.settled,run.pairs.length);
  const one=await replayMealLesson({...file,id:10,meal:27,until:37,expect:run.reference});
  const pair=run.pairs.find(p=>p.id===10);
  assert.equal(pair.end,one.without.end);
  assert.equal(pair.without.first.reward,one.without.reward);
  assert.equal(pair.without.comparison.first,31);
  const focused=await replayIndividuals({...file,ticks:16,window:8,id:10,seedTicks:10,expect:run.reference});
  const [detail]=focused.pairs;
  assert.equal(detail.end,pair.end);
  assert.equal(detail.without.first.tick,27);
  assert.ok(Math.abs(detail.without.contacts.reduce((sum,c)=>sum+c.paid,0)-pair.without.loose)<1e-9);
  assert.deepEqual(detail.followUp.seeds,[]);
  assert.equal(focused.ordinary.followUp.until,47);
  assert.equal(detail.followUp.until,47);
  await assert.rejects(replayIndividuals({...file,seedTicks:10}),/single animal/);
  await assert.rejects(replayIndividuals({...file,window:4,ticks:4}),/window/);
  await assert.rejects(replayMealLesson({...file,id:10,meal:25,until:37}),/No loose payment/);
});

test('seed follow-up separates dormancy, removal, germination and a later birth',async()=>{
  const mote=(tick,id=4)=>({kind:'seed',journey:[0,0,0,tick,...Array(8).fill(0)],
    embryo:{seedParents:[{id}],pollenParentId:7,creatureEnergy:80}});
  const egg=mote(5), sleeping=mote(7), lost=mote(8);
  const w={tick:10,births:0,fluid:{},population:[],living:new Map(),
    dispersal:{motes:[egg,sleeping,lost,mote(5,9),mote(3)]},
    step(){
      this.tick++;
      if(this.tick===11) this.dispersal.motes.splice(2,1);
      if(this.tick===12) {
        const m=this.dispersal.motes.shift();
        m.journey.push(this.tick,0,0);
        const b=Object.assign(m.embryo,{id:18,parentBodyId:4,policyParentId:7,observation:{tick:this.tick,journey:m.journey}});
        this.population.push(b);
        this.living.set(b.id,b);
        this.births++;
      }
      if(this.tick===14) {
        this.population.push({id:19,pollenParentId:18,observation:{tick:this.tick}});
        this.births++;
      }
      if(this.tick===15) this.living.delete(18);
    }};
  const row={id:4,transfers:[5,7,8].map(tick=>({tick,seeds:[[4,7]]}))};
  const {until,seeds,children}=await followSeeds(w,row,6);
  assert.equal(until,16);
  assert.deepEqual(children,[{id:18,role:'recipient',committed:5,admitted:12,parentOfPolicy:7}]);
  assert.equal(seeds.length,3);
  assert.equal(seeds[0].admitted,12);
  assert.equal(seeds[0].parentOfPolicy,7);
  assert.deepEqual(seeds[0].children,[{tick:14,id:19}]);
  assert.equal(seeds[0].died,15);
  assert.equal(seeds[1].admitted,null);
  assert.equal(seeds[1].remaining,80);
  assert.equal(seeds[2].removed,11);
  assert.equal(seeds[2].remaining,null);
});

test('invalidating a pending state, training batch or layout cancels the comparison',async t=>{
  const w=await basin(t,15), b=w.living.get(10), brain=b.brain, nd=brain.brainNode.neuronData;
  for(const name of ['pendingState','experienceBuffer','policyLayout']){
    const row={}, original=nd[name];
    noteMeal(row,b,21,15);
    assert.ok(row.lessonPending);
    nd[name]=structuredClone(original);
    settleMeal(row,brain,22);
    assert.equal(row.lessonPending,undefined);
    nd[name]=original;
  }
  const row={};
  noteMeal(row,b,21,15);
  b.spatialGrid.useExpectation=()=>assert.fail('replayed an external intervention');
  settleMeal(row,brain,22);
  assert.equal(row.lessonPending,undefined);
  delete b.spatialGrid.useExpectation;
});
