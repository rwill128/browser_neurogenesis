import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FRINGE_SLOT } from '../../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import {
  ATE, OVERLAP, SAMPLED, SIGNAL, TOUCH, WAKE, YOUTH, MEAL_HISTORY_RULES,
  atTick, beginMeals, inspectMeals, matchedMeals, mealTotals, seconds, validMeals,
} from '../../sim-server/public/observatory/firstMeals.mjs';
import { mealButton } from '../../sim-server/public/observatory/firstMealsView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function start(t, rules = MEAL_HISTORY_RULES) {
  const w = await createBasin({ seed:11, scale:1, habitat:'archipelago', gpu:false, rules });
  t.after(() => w.dispose());
  return w;
}
const until = (w, tick) => { while (w.tick < tick) w.step(); };
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, {gpu:false, captureReview});

test('every tick matches independent brain inputs, motor outflows and particle transfers without changing the world', async t => {
  const w = await start(t), b = w.living.get(7), grid = w.state.spatialGrid;
  let flags = 0, earned = 0;
  Object.defineProperty(grid,'observeFood',{ configurable:true, value:{
    sight() {},
    decision(brain, input) {
      if (brain.softBody !== b) return;
      b.massPoints.forEach((p,i) => {
        if (p.nodeType !== NodeType.EATER) return;
        const v = input[input.length - (b.massPoints.length-i)*ORGAN_INPUTS + FRINGE_SLOT];
        flags |= SAMPLED | (v > 0 ? SIGNAL : 0) | (v === 1 ? OVERLAP : 0);
      });
    },
    contact(owner) { if (owner === b) flags |= TOUCH; },
    bite(owner, mouth, particle, paid) {
      if (owner === b && paid > 0) { flags |= ATE; earned += paid; }
    },
  }});
  const log = b.observation.firstMeals;
  for (let i=0; i<YOUTH; i++) {
    flags = 0;
    w.step();
    if (b.massPoints.some(p => motorFlow(p)?.x || motorFlow(p)?.y)) flags |= WAKE;
    assert.equal(atTick(log.own,i), flags, 'age '+(i+1));
  }
  delete grid.observeFood;
  const r = mealTotals(log.own,10);
  assert.deepEqual([r.sampled,r.signal,r.ate,r.touch,r.wake],[600,53,4,4,244]);
  assert.ok(Math.abs(r.loose-earned)<1e-8);
  assert.equal(r.loose,b.energyGainedFromEating-(b.observation.seedIntake ?? 0));
  assert.equal(r.left,b.creatureEnergy);
  assert.equal(log.current,null);
  const closed = structuredClone(log);
  until(w,650);
  assert.deepEqual(log,closed);
  for (const a of w.population) delete a.observation.firstMeals;
  const control = await start(t, MEAL_HISTORY_RULES-1);
  until(control,650);
  assert.equal(await digest({...w,rules:control.rules}),await digest(control));
  assert.equal(inspectMeals(control.living.get(7)),undefined);
});

test('save midway through a second, then rewind a recording past the first parent comparison', async t => {
  const w = await start(t);
  until(w,776);
  const id=11, b=w.living.get(id), log=b.observation.firstMeals;
  assert.equal(b.absoluteAgeTicks,59);
  assert.equal(seconds(log.parent),10);
  assert.equal(mealButton(inspectMeals(b)),'');
  const copy=await restore(w);
  t.after(()=>copy.dispose());
  assert.equal(await digest(copy),await digest(w));
  const dir=await mkdtemp(join(tmpdir(),'ng-meals-'));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const file=join(dir,'meals.ngv'), film=await openReviewWriter(file);
  const entries=[];
  try {
    for (const tick of [776,777,850]) {
      until(w,tick);
      await film.capture(w);
      entries.push(inspectMeals(b));
    }
    await film.finish();
  } finally { await film.abort(); }
  until(copy,850);
  assert.equal(await digest(copy),await digest(w));
  assert.deepEqual(entries.map(s=>seconds(s.own)),[0,1,2]);
  assert.deepEqual(entries.map(matchedMeals),[false,true,true]);
  assert.equal(mealTotals(log.own,2).sampled,0);
  assert.match(mealButton(entries[1]),/Compare a parent/);
  const view=unpackDisplay(packView(w,id).packet);
  assert.deepEqual(view.development.firstMeals,entries[2]);
  for (const key of ['familyMeals','offshoreMeals'])
    assert.equal(observeLife(view,key).count,observeLife(w,key).count);
  const movie=await openReview(new Blob([await readFile(file)]));
  for (const i of [2,0,1]) {
    const frame=await movie.frame(i);
    applyViewDetail(frame.view,await frame.detail(id));
    assert.deepEqual(frame.view.development.firstMeals,entries[i]);
    assert.equal(frame.view.living.get(id).familyMeals,i!==0);
  }
  entries[2].parent.bits[0] ^= WAKE;
  assert.notEqual(entries[2].parent.bits[0],log.parent.bits[0]);
});

test('birth copies only complete seconds of each living parent before admission, without ancestors', () => {
  const parent=born=>({ observation:{ firstMeals:{ own:{
    born,depth:.8,mouths:2,reserve:50,bits:Array(24).fill(0),
    totals:[0,0,3,1,47,.8,0,0,6,2,44,.9],
  },parent:{}}}});
  const w={ tick:120, living:new Map([[0,parent(0)],[1,parent(60)]]),
    fluid:{scaleX:1,scaleY:1,IX:()=>0},state:{depthField:[.7]} };
  const newborn=()=>{
    const b={numEaterNodes:3,creatureEnergy:40,observation:{parent:0,donor:1,path:{x:0,y:0}}};
    beginMeals(w,b);
    return b.observation.firstMeals;
  };
  const first=newborn();
  assert.equal(seconds(first.parent),1);
  assert.equal(first.donor,undefined);
  w.tick++;
  const next=newborn();
  assert.equal(seconds(next.parent),2);
  assert.equal(seconds(next.donor),1);
  assert.ok(validMeals(next,138,121,0,0,1));
  w.living.get(0).observation.firstMeals.own.bits.fill(WAKE);
  w.living.clear();
  assert.equal(next.parent.bits[0],0);
  assert.equal(next.parent.parent,undefined);
  assert.equal(newborn().parent,undefined);
  next.donor.born++;
  assert.equal(validMeals(next,138,121,0,0,1),false);
});

test('reject impossible neural and feeding events, trailing bits and contradictory reserve histories', async t => {
  const w=await start(t);
  until(w,61);
  const b=w.living.get(7), log=b.observation.firstMeals;
  const valid=m=>validMeals(m,w.rules,w.tick,61,null,null,false,b.observation.path);
  assert.ok(valid(log));
  for (const flags of [ATE,SIGNAL,SAMPLED|OVERLAP,64]) {
    const bad=structuredClone(log);
    bad.own.bits[12]=flags;
    assert.equal(valid(bad),false);
  }
  assert.equal(valid({...log,current:WAKE}),false);
  assert.equal(valid(undefined),false);
  assert.equal(validMeals(log,137,61,61,null,null),false);
  const bad=structuredClone(log);
  bad.own.bits.fill(0);
  bad.own.totals[0]=1;
  assert.equal(validMeals(bad,138,61,61,null,null),false);
  for (const alter of [s=>s.reserve++,s=>s.totals[4]++,s=>s.bits[12]=ATE]) {
    const original=log.own;
    log.own=structuredClone(original);
    alter(log.own);
    assert.equal(valid(log),false);
    for (const capture of [undefined,v=>v.tick]) await assert.rejects(restore(w,capture),/Invalid/);
    log.own=original;
  }
});
