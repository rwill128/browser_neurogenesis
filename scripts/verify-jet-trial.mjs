import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { join } from 'node:path';
import { summarizeJet } from './jet-trial.mjs';

// Regression on Archipelago 1340. Run separately with the six archived
// full-world traces. The ordinary tests exercise the compact guide data.
const [observed, experiment] = process.argv.slice(2);
if (!experiment) throw Error('Expected THORN_DIRECTORY JET_DIRECTORY');
const read = (mode, arm='observe') =>
  JSON.parse(readFileSync(join(experiment, mode+'-'+arm+'.json'), 'utf8'));
const near=(a,b,eps=1e-10)=>assert(Math.abs(a-b)<=eps,a+' != '+b);
for(const mode of ['natural','apart']){
 const base=read(mode),hit=mode==='natural'?12485:12447,delay=mode==='natural'?2:4;
 const beforeFirst=hit+delay-base.from;
 test(mode+' reproduces independent observation through 12600',()=>{
   const {motor:m,...prior}=base;
   assert.equal(m.arm,'observe');
   assert.deepEqual(prior,JSON.parse(readFileSync(join(observed,mode+'.json'),'utf8')));
   if(mode==='natural')assert.equal(prior.digest,'d2416e1b3855157fa482cf6c6cc9e30cf6d04ed4ac0e0ff620382846d701cbc6');
   assert.equal(prior.rules,166);
   assert.equal(prior.scale,16);
   assert.equal(prior.seed,1340);
   assert.equal(prior.to,12600);
   assert.equal(m.rows.filter(r=>r.impulse).length,mode==='natural'?135:127);
 });
 for(const arm of ['observe','gain','block']){
  const d=read(mode,arm),m=d.motor,rows=m.rows;
  test(mode+' '+arm+': one jet, issued vs held, opening power, reserves and actual work',()=>{
   assert.equal(m.slot,4);
   assert.equal(m.hit,hit);
   assert.equal(m.steps,10);
   assert.equal(m.arm,arm);
   assert.equal(rows.length,235);
   assert.equal(m.g.period,38);
   assert.equal(m.modulation.neurons,0);
   assert.equal(m.origin,'locus/297/4');
   assert.equal(d.wounds[0].to,7005);
   assert.equal(d.wounds[0].target,m.origin);
   assert.equal(d.wounds[0].tick,hit);
   assert.equal(d.wounds.length,1);
   assert.deepEqual(d.wounds[0],base.wounds[0]);
   near(d.b.ledger.residual,0);
   near(rows.reduce((s,r)=>s+r.cost,0),d.b.ledger.paid.JetNodes);
   let prior;
   for(const [i,r] of rows.entries()){
    assert.equal(r.tick,d.from+i+1);
    assert.equal(r.dt,1/60);
    assert.equal(r.fresh,i%2===0);
    assert(!r.neural&&!r.samples);
    assert.deepEqual(r.opening,prior?.closing??m.opening);
    const t=Math.min(1,Math.max(0,(r.reserve/100-.02)/.28));
    near(r.power,t*t*(3-2*t));
    assert.equal(r.power<1,r.tick>hit&&r.tick<=hit+10);
    near(r.capacity,r.power);
    near(r.command,r.fresh?Math.max(0,Math.tanh(m.g.drive+r.sight+r.rhythm+r.tactile)):prior.command);
    near(r.angle,r.fresh?r.aim+r.orient:prior.angle);
    near(r.magnitude,m.commandScale*r.command);
    assert.equal(r.patched,arm==='gain'&&r.power<1&&r.command>0);
    if(r.patched)assert.equal(r.reads,4);
    near(r.capacityApplied,r.patched?1:r.power);
    near(r.applyEffort,r.command*r.capacityApplied);
    assert.equal(r.cost>0,r.command>0);
    assert.equal(r.qualified,r.applyEffort>.01);
    assert.equal(!!r.blocked,arm==='block'&&r.power<1&&r.qualified);
    assert.equal(!!r.impulse,r.qualified&&!r.blocked);
    if(r.impulse){
     const p=r.impulse;
     near(p.im,1/r.opening.m);near(p.cx,r.opening.x);near(p.cy,r.opening.y);
     near(p.dvx,p.x/r.opening.m);near(p.dvy,p.y/r.opening.m);
     assert(p.x*r.fluid.x+p.y*r.fluid.y<0);
    }else assert.equal(Math.hypot(r.fluid.x,r.fluid.y),0);
    prior=r;
   }
  });
  test(mode+' '+arm+': local control first differs on a paid stroke, never before',()=>{
   const z=summarizeJet(d,base);
   assert.equal(z.firstCommand,hit+delay+1);
   assert.equal(z.restored,hit+11);
   assert.equal(z.woundWindow.silent,delay);
   assert.equal(z.woundWindow.pulses,arm==='block'?0:10-delay);
   assert.equal(z.comparisonWithOrdinary.firstAffectedTick,arm==='observe'?null:hit+delay+1);
   assert.deepEqual(rows.slice(0,beforeFirst),base.motor.rows.slice(0,beforeFirst));
   const first=rows[beforeFirst],initial=base.motor.rows[beforeFirst];
   for(const k of ['reserve','capacity','power','command','angle','sight','drive'])assert.equal(first[k],initial[k]);
   const pause=rows[hit-d.from];
   assert(pause.contact&&pause.fresh&&pause.drive<0&&pause.drive-pause.tactile>0);
   if(arm==='gain')near(first.cost/initial.cost,1/initial.power**2,1e-8);
   if(arm==='block'){
    assert.equal(first.cost,initial.cost);
    assert(first.cost>0&&!first.impulse&&first.blocked.some(Boolean));
   }
  });
 }
}
for(const mode of ['natural','apart'])test(mode+' first post-pause displacement equals measured impulse times dt divided by mass',()=>{
 const closed=read(mode,'block'),base=read(mode);
 const i=base.motor.rows.findIndex(r=>r.tick>base.motor.hit&&r.impulse);
 const ref=closed.motor.rows[i];
 for(const d of [base,read(mode,'gain')]){
  const first=d.motor.rows[i],p=first.impulse;
  for(const key of ['integrated','closing']){
   near(first[key].x-ref[key].x,p.x*first.dt/first.opening.m,2e-11);
   near(first[key].y-ref[key].y,p.y*first.dt/first.opening.m,2e-11);
  }
  const result=summarizeJet(d,base),blocked=summarizeJet(closed,base);
  const drift=blocked.woundWindow.displacement;
  assert(result.woundWindow.x*drift.x+result.woundWindow.y*drift.y<0);
  assert.equal(d.frames.at(-1).b.energy,closed.frames.at(-1).b.energy);
 }
});
