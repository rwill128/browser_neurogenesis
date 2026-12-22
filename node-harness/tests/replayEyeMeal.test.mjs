import test from 'node:test';
import assert from 'node:assert/strict';
import {eyeMeal,checkMeal} from '../../scripts/replay-eye-meal.mjs';
import {modulate,seedModulation} from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import {combineEyes} from '../../sim-server/public/full-sim/js/classes/eyeMotion.mjs';

const plan={seed:1,scale:4,start:0,end:5,subject:1,partner:2,key:42,launch:2,split:3};

function fixture(fail) {
  const eye={nodeType:6,eyeTargetType:0,eyeSeedCoat:-1,seesTarget:true,nearestTargetMagnitude:.2,
    nearestTargetDirection:.4,eyeTransmission:.75,policyOrigin:'locus/3/0'};
  const r={policyOrigin:eye.policyOrigin,target:0,drive:.3,steer:-.4,inputs:Array(8).fill(.2),
    inherited:[.1,0,0,0,0,0],learned:[.5,0,0,.6,0,0],trace:[.2,0,0,0,0,0]};
  const mouth={nodeType:1,pos:{x:5,y:7},radius:1}, b={id:1,absoluteAgeTicks:800,creatureEnergy:10,
    currentMaxEnergy:20,massPoints:[eye,mouth,{nodeType:3}],energyGainedFromEating:0,provisions:{particles:0},
    eyeResponses:[r],motionGene:{},modulation:seedModulation(()=>.3),
    getAveragePosition:()=>mouth.pos,energyCostFromJetNodes:0,energyCostFromSwimmerNodes:0};
  const other={walkKey:25,walkAge:1}, grain={walkKey:42,walkAge:0,life:1,lifeDecay:.002,
    pos:{x:3,y:7},vel:{x:0,y:0},radius:1,planktonEnergy:4};
  const grid={}, scans=[];
  function choose() {
    const scan=combineEyes(b);
    scans.push(scan);
    modulate(b,.3,0,0,0,0,true,scan,null);
    b.absoluteAgeTicks++;
    b.creatureEnergy++;
  }
  choose(); // Start with a pending reward and eligibility.
  const w={seed:1,scale:4,tick:0,controller:'adaptive',rules:168,width:100,height:100,
    living:new Map([[1,b],[2,{}]]),state:{spatialGrid:grid,particles:[]},
    fluid:{scaleX:1,scaleY:1,referenceSize:100,IX:()=>0,Vx:[0],Vy:[0],periodic:true},
    step() {
      const t=++w.tick,obs=grid.observeFood;
      if (t===2) {
        w.state.particles.push(grain);
        if (fail==='duplicate') w.state.particles.push({...grain});
      }
      // Seed sight at t2, a different particle at t4.
      eye.eyeSeedCoat=t===2?.31:-1;
      if (t!==2) obs.sight(b,eye,t===3||t===5?grain:other);
      choose();
      if (fail==='abort') throw Error('Interrupted after command');
      obs.genetic(b);
      assert(eye.seesTarget && eye.nearestTargetDirection===.4);
      obs.feeding(b);
      if (t===5) {
        obs.contact(b,mouth,grain);
        grain.isEaten=true;
        b.energyGainedFromEating+=4;
        b.creatureEnergy+=3;
        b.provisions.particles++;
        obs.bite(b,mouth,grain,4);
      }
      if (t>=2 && !grain.isEaten) grain.walkAge++;
    }};
  return {w,r,scans,grid,eye};
}
async function run(arm) {
  const f=fixture(), inputs=f.r.inputs, learned=f.r.learned;
  const d=await eyeMeal(f.w,{arm,plan,parallel:false});
  assert.equal(f.r.inputs,inputs);
  assert.equal(f.r.learned,learned);
  assert.deepEqual(Object.getOwnPropertyNames(f.grid),[]);
  return {...f,d};
}

test('only winning particles in the chosen interval change, and credited food includes stored provisions',async()=>{
  const n=await run('natural'),e=await run('early');
  for (const arm of ['early','grain','both','reverse']) {
    const {d,scans}=arm==='early'?e:await run(arm);
    const result=checkMeal(d,n.d,arm==='early'?null:arm==='both'?e.d:n.d);
    assert.equal(result.firstContact,5);
    assert.equal(result.minGap,0);
    assert.equal(result.paid,4);
    assert.equal(!scans[1],arm==='early'||arm==='both');
    assert.deepEqual(scans[2],n.scans[2]);
    assert.deepEqual(scans[4],n.scans[4]);
    for (const t of [3,5]) {
      if (arm==='reverse') {
        assert.equal(scans[t].drive,n.scans[t].drive);
        assert(Math.abs(scans[t].y+n.scans[t].y)<1e-12);
      } else assert.equal(!scans[t],arm!=='early');
    }
  }
  const g=await run('grain');
  g.d.origin.vx=.001;
  assert.throws(()=>checkMeal(g.d,n.d,n.d));
  g.d.origin.vx=0;
  g.d.receipts[0].after.provision=0;
  assert.throws(()=>checkMeal(g.d,n.d,n.d));
});

test('the command uses post-reward offsets, keeping ordinary traces, learning, reflexes and later seeds',async()=>{
  const n=await run('natural'),s=await run('sham'),i=await run('inherited');
  checkMeal(s.d,n.d);
  assert.deepEqual(i.r,n.r);
  assert.deepEqual(i.scans,n.scans);
  assert.deepEqual(i.d.substitutions,s.d.substitutions);
  assert.deepEqual(i.d.substitutions.map(v=>v.tick),[1,3,4,5]);
  assert.notEqual(i.d.substitutions[0].delta[0],.4);
  assert.notDeepEqual(i.d.frames[0].correct,n.d.frames[0].correct);
  assert.deepEqual(i.d.frames[1],n.d.frames[1]);
});

test('failure and duplicate launch restore the real weights and remove all hooks',async()=>{
  for (const failure of ['abort','duplicate']) {
    const {w,r,grid}=fixture(failure), learned=r.learned, desc=Object.getOwnPropertyDescriptor(r,'inputs');
    await assert.rejects(eyeMeal(w,{plan,arm:'inherited',parallel:false}),failure==='abort'?/Interrupted/:/unique/);
    assert.equal(r.learned,learned);
    assert.deepEqual(Object.getOwnPropertyDescriptor(r,'inputs'),desc);
    assert.deepEqual(Object.getOwnPropertyNames(grid),[]);
  }
});
