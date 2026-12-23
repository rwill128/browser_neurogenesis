import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { motionBearing, motionPhenotype } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { DEPTH_DRIVE_RULES, THRUST_RULES, seedMotion, inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { surveyThrust } from '../../scripts/survey-thrust.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('a momentum response rotates with the measured velocity, including exact cancellation', () => {
  for (const a of [0,.25,Math.PI,-2.2]) {
    const c=Math.cos(a), s=Math.sin(a);
    assert.equal(motionBearing(a,-c,-s),a);
    const rotated=motionBearing(a,-s,c);
    assert.ok(Math.abs(Math.cos(rotated)-Math.cos(a+Math.PI/4))<1e-13);
    assert.ok(Math.abs(Math.sin(rotated)-Math.sin(a+Math.PI/4))<1e-13);
  }
});

test('jet offsets wrap, momentum saturates, and either parent can supply each response', () => {
  const mid=()=>.5;
  const a=seedMotion(mid,()=>0), b=seedMotion(mid,()=>1);
  for(const [parent,sign] of [[a,-1],[b,1]]) {
    const g=motionPhenotype(parent);
    assert.equal(g.jetOffset,Math.PI*sign);
    assert.equal(g.motionGain,2*sign);
    assert.ok(validMotion(parent,null,THRUST_RULES));
    assert.ok(!validMotion(parent,null,194));
  }
  const hybrid=inheritMotion(a,b,0,(()=>{let i=0; return ()=>i++%2;})());
  assert.equal(hybrid.jetOffset,0);
  assert.equal(hybrid.motionGain,1);
  assert.ok(!validMotion(hybrid,a,THRUST_RULES));
  let i=0;
  const child=inheritMotion(b,null,1,()=>[0,.75,0][i++%3]);
  assert.ok(child.jetOffset>0 && child.jetOffset<.18);
  assert.equal(child.motionGain,1);
  assert.ok(!validMotion({...a,motionGain:Infinity}));
  assert.ok(!validMotion({...a,jetOffset:NaN}));
  assert.ok(!validMotion(seedMotion(mid),null,THRUST_RULES));
});

test('new steering leaves founder positions and older loci unchanged and survives reload', async t => {
  const settings={gpu:false,scale:1,habitat:'tidelands',controller:'adaptive',seed:1321};
  const old=await createBasin({...settings,rules:194});
  const opening=old.population.map(b=>[b.getAveragePosition(),b.motionGene,b.creatureEnergy]);
  old.dispose();
  const w=await createBasin({...settings,rules:THRUST_RULES});
  t.after(()=>w.dispose());
  assert.deepEqual(w.population.map(b=>{
    const {jetOffset,motionGain,...rest}=b.motionGene;
    assert.ok(Number.isFinite(jetOffset+motionGain));
    return [b.getAveragePosition(),rest,b.creatureEnergy];
  }),opening);
  for(let i=0;i<30;i++)w.step();
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  for(let i=0;i<15;i++) { w.step(); copy.step(); }
  assert.equal(await digest(w),await digest(copy));
  delete w.population[0].motionGene.motionGain;
  await assert.rejects(loadFrames(checkpointFrames(w),undefined,{gpu:false}),/Invalid/);
});

test('shutting a single outlet system preserves opening effort charges while removing its recoil', async () => {
  const settings={rules:194,seed:1321,scale:1,habitat:'tidelands'};
  const {sample}=await surveyThrust(settings,{ticks:1,count:1});
  assert.equal(sample.length,1);
  const [{live,off}]=sample;
  assert.ok(live.pushes>0 && live.cost>0);
  assert.equal(live.cost,off.cost);
  assert.equal(off.pushes,0);
  assert.equal(off.impulse,0);
});

test('the depth response crosses with pollen, mutates within bounds and cannot appear in earlier genomes', () => {
  const mid = () => .5;
  const a = seedMotion(mid,mid,()=>0), b = seedMotion(mid,mid,()=>1);
  const {depthDrive, ...old} = a;
  assert.equal(depthDrive,0);
  assert.ok(validMotion(old,null,THRUST_RULES));
  assert.ok(!validMotion(old,null,DEPTH_DRIVE_RULES));
  assert.ok(!validMotion(a,null,THRUST_RULES));
  assert.ok(validMotion(a,null,DEPTH_DRIVE_RULES));
  assert.ok(!validMotion(a,b,DEPTH_DRIVE_RULES));
  assert.ok(!validMotion({...a,depthDrive:1.001},null,DEPTH_DRIVE_RULES));
  for (const [draw,value] of [[0,1],[.75,-1]]) {
    const child = inheritMotion(a,b,0,()=>draw);
    assert.equal(motionPhenotype(child).depthDrive,value);
  }
  let n=0;
  const change = () => [0,.75,0][n++%3];
  assert.equal(inheritMotion(b,null,1,change).depthDrive,1);
  assert.ok(inheritMotion(a,null,1,change).depthDrive>0);
});
