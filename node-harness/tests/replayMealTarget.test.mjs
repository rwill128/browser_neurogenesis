import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { chooseMealTarget, replayMealTarget } from '../../scripts/replay-meal-target.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function fixture(t,tick=24,prepare) {
  const w=await createBasin({seed:6,scale:1,habitat:'archipelago',rules:134,gpu:false});
  t.after(()=>w.dispose());
  for (let i=0;i<tick;i++) w.step();
  prepare?.(w);
  const dir=await mkdtemp(join(tmpdir(),'meal-target-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=join(dir,'opening.ngz');
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return {source,w};
}

test('choose an untouched disk by edge distance across the seam, with stable ties and object identity',()=>{
  const mouth=x=>({pos:{x,y:1},radius:1,nodeType:NodeType.EATER});
  const grain=(x,radius=1)=>({pos:{x,y:1},radius,life:1,walkKey:5});
  const b={massPoints:[mouth(1),mouth(50),{...mouth(97),detached:true}]};
  const contacted=grain(4), winner=grain(97,1.5), tied=grain(5,1.5);
  const particles=[contacted,grain(51),grain(3),{...grain(4),life:0},{...grain(4),isEaten:true},
    grain(4.75),winner,tied];
  const w={state:{particles},tick:123,width:100,height:100};
  const contacts=new WeakSet([contacted]);
  const {q,target}=chooseMealTarget(w,b,contacts);
  assert.equal(q,winner);
  assert.equal(target.number,7);
  assert.equal(target.cell,1);
  assert.equal(target.gap,1.5);
  contacts.add(winner);
  assert.equal(chooseMealTarget(w,b,contacts).q,tied);
  contacts.add(tied);
  contacts.add(particles[5]);
  assert.equal(chooseMealTarget(w,b,contacts),null);
});

test('real first payments choose the same new targets before settlement, including misses and unpaid animals',async t=>{
  const {w,source}=await fixture(t);
  const initial=await digest(w);
  for (let i=0;i<40;i++) w.step();
  const expect=await digest(w);
  const result=await replayMealTarget({source,window:20,ticks:20,expect});
  assert.equal(result.totals.neither,2);
  assert.equal(result.totals.settled,2);
  assert.equal(result.initial,initial);
  assert.equal(result.end,expect);
  assert.deepEqual(result.pairs.map(p=>[p.id,p.target.tick]),[[3,30],[6,42]]);
  assert.equal(result.excluded.length+result.pairs.length,result.opening.length);
  for (const {target,ordinary:a,without:b,comparison:c} of result.pairs) {
    assert.ok(target.gap>0 && target.walkKey>=0);
    assert.equal(a.first.status,'settled');
    assert.equal(a.first.amount,b.first.withheld);
    assert.ok(Math.abs(a.first.reward-b.first.reward-a.first.amount)<1e-9);
    assert.equal(a.first.reserve,b.first.reserve);
    assert.equal(a.first.prediction,b.first.prediction);
    assert.equal(a.caught,null);
    assert.equal(a.contact,null);
    assert.equal(a.start,target.tick);
    assert.equal(a.end,target.tick+20);
    assert.equal(a.motion[30],undefined);
    assert.ok(a.closure>=0 && a.closure<=target.gap);
    assert.equal(c.unmatched,0);
    assert.ok(c.matched>0 && c.first>target.tick);
  }
  const early=await replayMealTarget({source,id:3,window:5,ticks:1});
  assert.equal(early.pairs.length,0);
  assert.deepEqual(early.excluded.map(r=>r.reason),['unpaid']);
});

test('apply a matched pulse and key zero after selection only, with a real independent control and exact frame times',async t=>{
  const {source}=await fixture(t);
  const trial={source,id:3,window:7,ticks:20,film:true};
  const original=await replayMealTarget(trial);
  const changed=await replayMealTarget({...trial,motorKey:0,pulseRms:-7});
  const {ordinary:a,without:b,target,comparison}=changed.pairs[0];
  assert.notEqual(changed.end,original.end);
  assert.deepEqual(original.pairs[0].target,target);
  assert.deepEqual(original.pairs[0].ordinary.first,a.first);
  assert.deepEqual(a.pulse,b.pulse);
  assert.ok(Math.abs(a.pulse.pulseRms-7)<1e-5);
  assert.deepEqual(a.frames[0],b.frames[0]);
  assert.deepEqual(a.frames[0].food,[target.x,target.y,target.radius]);
  assert.deepEqual(a.frames[0].cells[target.cell-1].slice(1),target.mouth);
  assert.equal(a.frames[0].loose,0);
  assert.ok(a.frames[0].links.length);
  assert.equal(a.frames.length,21);
  for (const [i,f] of a.frames.entries()) assert.equal(f.tick,target.tick+i);
  assert.ok(comparison.matched>0);
  await assert.rejects(replayMealTarget({source,motorKey:0}),/Use --id/);
  await assert.rejects(replayMealTarget({...trial,through:50}),/full follow-up/);
});

test('separate geometric overlap at a completed step from a real touch and payment on the next feeding pass',async t=>{
  let key;
  const {source}=await fixture(t,29,w=>{
    // Place an additional loose disk just up-current from the real mouth.
    // The first payment still comes from the original particle at t30.
    const m=w.living.get(3).massPoints.find(p=>p.nodeType===NodeType.EATER);
    const p=w.state.particles[2];
    p.pos.x=m.pos.x-m.radius-p.radius-.9;
    p.pos.y=m.pos.y;
    key=p.walkKey;
  });
  const result=await replayMealTarget({source,id:3,window:1,ticks:5,film:true});
  assert.equal(result.totals.both,1);
  assert.equal(result.totals.ordinary.touches,1);
  const {target,ordinary:a,without:b}=result.pairs[0];
  assert.equal(target.walkKey,key);
  assert.equal(a.first.tick,30);
  assert.equal(a.first.bites,1);
  assert.ok(a.frames[2].gap<0);
  assert.equal(a.frames[2].meal,0);
  for (const run of [a,b]) {
    assert.equal(run.contact.tick,33);
    assert.equal(run.caught,33);
    assert.equal(run.firstPayment.amount,run.frames[3].meal);
    assert.equal(run.consumedBy,3);
    assert.equal(run.frames[3].food,null);
    assert.equal(run.closure,target.gap);
    assert.equal(run.amount,run.loose);
  }
});
