import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveObjectURL } from 'node:buffer';
import { digest } from '../../scripts/replay-world.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { TRIAL, parameters, looseImage } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { pairedTrial, runArm, viewOfBody } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { compareWorld } from '../../sim-server/public/observatory/session.mjs';
import { installSimulationWorker } from '../../sim-server/public/observatory/simulation-worker.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const basin = { seed:15, habitat:'archipelago', scale:1, rules:138, gpu:false };
const options = { id:9, start:7, ticks:120, mode:'motor' };
async function start(t, tick = 0, rules = basin.rules) {
  const w = await createBasin({ ...basin, rules });
  t.after(() => w.dispose());
  advance(w,tick);
  return w;
}
function advance(w,tick) { while (w.tick < tick) w.step(); }
const save = w => new Response(saveStream(w)).blob();
const controller = b => b.brain.brainNode.neuronData;
const weights = b => parameters(controller(b)).map(row => row.slice());
function clean(w,b) {
  assert.ok(!(TRIAL in b));
  for (const key of ['observeFood','observeRecoil']) assert.ok(!(key in w.state.spatialGrid));
}

test('ordinary observation preserves every checkpoint byte and records real loose payments and motion', async t => {
  const control = await start(t,7), w = await start(t,7);
  const b = w.living.get(9), other = control.living.get(9);
  const before = b.energyGainedFromEating, length = b.observation.path.length;
  const result = await runArm(w,9,120,'ordinary');
  advance(control,127);
  assert.equal(await digest(w),await digest(control));
  clean(w,b);
  assert.equal(result.frames.length,121);
  assert.equal(result.first,null);
  const [opening] = result.frames, end = result.frames.at(-1);
  assert.deepEqual([opening.loose,opening.upkeep,opening.pushes,opening.path],[0,0,0,0]);
  assert.equal(end.reserve,other.creatureEnergy);
  assert.equal(end.path,other.observation.path.length-length);
  assert.ok(end.path > 0 && end.upkeep > end.movement && end.movement > 0);
  assert.equal(end.pushes,result.frames.filter(f=>f.wake).length);
  assert.equal(end.loose,other.energyGainedFromEating-before);
  const paid = result.frames.find(f=>f.ate);
  assert.equal(result.start+result.frames.indexOf(paid),66);
  assert.ok(paid.touch && paid.paid.length===3 && paid.paid.every(Number.isFinite));
  assert.equal(paid.paid[2],end.loose);
  assert.deepEqual([end.receipts,end.particles,end.meals,end.encounters],[1,1,1,1]);
  assert.deepEqual(end.pose,viewOfBody(control,other));
});

test('filtered meals count toward loose intake without inventing direct bites', async t => {
  const w=await createBasin({rules:182, gpu:false, seed:42, scale:2, habitat:'tidelands', controller:'adaptive'});
  t.after(()=>w.dispose());
  advance(w,12);
  const b=w.living.get(5);
  const {frames}=await runArm(w,b.id,40,'silence');
  let direct=0;
  for (const f of frames) {
    for (let i=2;i<f.paid.length;i+=3) direct+=f.paid[i];
    assert.ok(Math.abs(f.loose-direct-f.filtered)<1e-8);
  }
  const end=frames.at(-1);
  assert.ok(direct>0 && end.filtered>0);
  assert.equal(end.filtered,b.filterWeb.meals);
  assert.equal(end.loose,b.energyGainedFromEating);
  // Starting again with cargo in the web must not count earlier meals.
  const next=await runArm(w,b.id,3,'ordinary',undefined,false);
  const last=next.frames.at(-1);
  assert.equal(next.frames[0].filtered,0);
  assert.equal(last.filtered,b.filterWeb.meals-end.filtered);
  assert.ok(last.filtered>0 && Math.abs(last.loose-last.filtered)<1e-8);
  assert.equal(last.receipts,0);
  clean(w,b);
});

test('the first mixed training batch is shared, then only the subject stops changing coefficients', async t => {
  const w = await start(t,7), reference = await start(t,11);
  const b=w.living.get(9), peer=w.living.get(7), first=reference.living.get(9);
  const n=controller(b), atSplit=weights(b), peerBefore=weights(peer);
  assert.ok(n.experienceBuffer.length && n.temporal.weights.length);
  const r=await runArm(w,9,24,'learning');
  assert.deepEqual([r.first,r.batches,r.changed],[21,3,2]);
  assert.notDeepEqual(weights(b),atSplit);
  assert.deepEqual(weights(b),weights(first));
  assert.equal(n.learningUpdates,1);
  assert.equal(n.temporalUpdates,1);
  assert.equal(n.expectation.count,30);
  assert.ok(n.eligibility && n.pendingState);
  assert.equal(n.experienceBuffer.length,0);
  assert.notDeepEqual(weights(peer),peerBefore);
  assert.equal(controller(peer).learningUpdates,3);
  clean(w,b);
  advance(w,41);
  assert.equal(n.learningUpdates,2);
  assert.notDeepEqual(weights(b),weights(first));
});

test('masked particle vision preserves the physical sighting, foreign eye and another animal’s input', async t => {
  const reference=await start(t,1), w=await start(t);
  const b=w.living.get(9), other=reference.living.get(9);
  const r=await runArm(w,9,1,'vision');
  assert.deepEqual([r.first,r.changed,r.frames[1].eye],[1,1,true]);
  const n=controller(b), expected=controller(other).pendingState.slice();
  const eye=b.massPoints.find(looseImage), i=b.massPoints.indexOf(eye);
  assert.ok(eye.eyeTransmission>0 && eye.seesTarget);
  assert.equal(eye.eyeTransmission,other.massPoints[i].eyeTransmission);
  const key=eye.policyOrigin+'/6/0';
  const names=['seen/'+key,'angle/'+key,'distance/'+key,
    'image/'+key+'/forward','image/'+key+'/lateral','slip/'+key+'/approach','slip/'+key+'/clockwise',
    ...['Target R','Target G','Target B','Eye forward','Eye lateral','Transmittance','Eye proximity']
      .map(name=>'organ/'+key+'/'+name)];
  for (const name of names) {
    const slot=n.policyLayout.inputs.indexOf(name);
    assert.ok(slot>=0,name);
    expected[slot]=0;
    assert.equal(Math.abs(n.pendingState[slot]),0,name);
  }
  assert.ok(n.policyLayout.inputs.some((s,j)=>s.startsWith('seen/') && s.endsWith('/1') && expected[j]>0));
  assert.deepEqual(n.pendingState.map(v=>v||0),expected.map(v=>v||0));
  const peer=w.living.get(7);
  assert.ok(peer.massPoints.some(looseImage));
  assert.deepEqual(controller(peer).pendingState,controller(reference.living.get(7)).pendingState);
  clean(w,b);
});

test('blocking a jet after it pays preserves its command and a neighbor’s real exhaust', async t => {
  const normal=await start(t,4), w=await start(t,3);
  const r=await runArm(w,9,1,'motor',undefined,false);
  const [a,b]=[normal.living.get(9),w.living.get(9)];
  const wake=body=>body.massPoints.some(p=>motorFlow(p)?.x || motorFlow(p)?.y);
  assert.equal(r.first,4);
  assert.ok(wake(a) && !wake(b));
  assert.equal(r.frames[1].pose,null);
  assert.equal(a.creatureEnergy,b.creatureEnergy);
  assert.ok(b.energyCostFromJetNodes>0);
  assert.equal(a.energyCostFromJetNodes,b.energyCostFromJetNodes);
  assert.deepEqual(controller(a).commandFeedback,controller(b).commandFeedback);
  assert.deepEqual(a.massPoints.map(p=>p.jetData),b.massPoints.map(p=>p.jetData));
  const peer=w.living.get(4);
  assert.ok(wake(peer));
  assert.deepEqual(peer.massPoints.map(motorFlow),normal.living.get(4).massPoints.map(motorFlow));
  clean(w,b);
});

test('pose includes the nearest live food across a seam, capped independently of particle order', () => {
  const point=(x,y)=>({pos:{x,y},radius:1,life:1,nodeType:1});
  const a=point(2,1), b=point(0,1);
  const body={getAveragePosition:()=>({x:1,y:1}),massPoints:[a,b],
    springs:[{p1:a,p2:b},{p1:b,p2:a,detached:true}]};
  const particles=Array.from({length:162},(_,i)=>point(32-i/10,1));
  particles.push({...point(1,1),isEaten:true},{...point(1,1),life:0},
    {...point(199,99),detritusEnergy:3});
  const pose=viewOfBody({width:200,height:100,state:{particles}},body);
  assert.deepEqual(pose.links,[0,1]);
  assert.deepEqual(pose.food.slice(0,4),[-2,-2,1,1]);
  assert.equal(pose.food.length,4*160);
  assert.equal(particles[0].pos.x,32);
});

test('paired worker reloads one save twice, the motor consumes effort but discharges no wake', async t => {
  const w=await start(t,7), before=await digest(w), file=await save(w);
  const progress=[];
  const result=await compareInWorker(file,options,p=>progress.push(p));
  assert.equal(await digest(w),before);
  assert.deepEqual([result.start,result.seed,result.backend],[7,15,'CPU']);
  const [normal,blocked]=result.arms;
  assert.deepEqual([normal.mode,blocked.mode],['ordinary','motor']);
  assert.deepEqual(blocked.frames.slice(0,blocked.first-result.start),normal.frames.slice(0,blocked.first-result.start));
  const action=blocked.first-result.start;
  assert.ok(action>0 && normal.frames[action].wake);
  assert.equal(blocked.frames[action].movement,normal.frames[action].movement);
  assert.ok(blocked.frames[action].movement>0);
  assert.ok(blocked.changed>0 && blocked.frames.every(f=>!f.wake && !f.pushes));
  assert.ok(normal.frames.at(-1).loose>0 && blocked.frames.at(-1).loose===0);
  for(const phase of [0,1]) {
    const fractions=progress.filter(p=>p.phase===phase&&!p.loading).map(p=>p.fraction);
    assert.equal(fractions[0],0);
    assert.equal(fractions.at(-1),1);
    assert.deepEqual(fractions,fractions.slice().sort((a,b)=>a-b));
  }
});

test('a death ends the trial on that tick with no invented position or reserve', async t => {
  const w=await start(t,1,137), b=w.living.get(7);
  b.creatureEnergy=.00001;
  const r=await runArm(w,7,30,'vision');
  assert.equal(w.living.has(7),false);
  assert.deepEqual([w.tick,r.death,r.frames.length],[2,2,2]);
  assert.ok(r.frames[0].pose && r.frames[0].reserve>0);
  assert.deepEqual([r.frames[1].reserve,r.frames[1].pose],[null,null]);
  clean(w,b);
});

test('bad requests and busy worlds fail before intervention, thrown progress cleans up the subject', async t => {
  const w=await start(t,7), grid=w.state.spatialGrid, b=w.living.get(9);
  const file=await save(w);
  for (const change of [{id:-1},{mode:'ordinary'},{ticks:601},{ticks:8}])
    await assert.rejects(pairedTrial(file,{...options,...change},null,false),/Choose/);
  await assert.rejects(pairedTrial(file,{...options,start:6},null,false),/tick/);
  await assert.rejects(pairedTrial(file,{...options,id:999},null,false),/living/);
  const legacy=await start(t,0,136);
  await assert.rejects(runArm(legacy,9,1,'learning'),/137/);
  for(const [owner,key] of [[grid,'observeFood'],[grid,'observeRecoil'],[b,TRIAL]]) {
    const previous=owner[key]=()=>{};
    await assert.rejects(runArm(w,9,1,'vision'),/separate/);
    assert.equal(owner[key],previous);
    delete owner[key];
  }
  assert.equal(w.tick,7);
  await assert.rejects(runArm(w,9,8,'learning',()=>{throw new Error('stop');}),/stop/);
  clean(w,b);
  assert.equal(w.tick,11);
  advance(w,21);
  assert.equal(controller(b).learningUpdates,2);
});

function compareInWorker(file,options,progress) {
  return new Promise((resolve,reject)=>{
    const port={postMessage(message) {
      const data=structuredClone(message);
      if(data.progress) progress(data.progress);
      else if(data.error) reject(new Error(data.error));
      else resolve(data.value);
    }};
    installSimulationWorker(port);
    port.onmessage({data:{op:'compare',id:1,file,options}});
  });
}

test('a physics worker with a live basin refuses to replace or step it for a comparison', async () => {
  let reply;
  const port={
    postMessage(message){if(message.id) reply(message);},
    close(){reply();},
  };
  installSimulationWorker(port);
  const send=(op,id,fields={})=>new Promise(resolve=>{
    reply=resolve;
    port.onmessage({data:{op,id,...fields}});
  });
  try {
    assert.equal((await send('start',1,{options:basin})).value,0);
    assert.match((await send('compare',2,{options})).error,/separate/);
    assert.equal((await send('step',3)).value,1);
  } finally { await send('release'); }
});

test('session isolation requires a worker and abort terminates it without sending a second request', async t => {
  const old=Object.getOwnPropertyDescriptor(globalThis,'Worker');
  t.after(()=>{
    if(old) Object.defineProperty(globalThis,'Worker',old);
    else delete globalThis.Worker;
  });
  const abort=new AbortController();
  globalThis.Worker=undefined;
  await assert.rejects(compareWorld('',null,options,abort.signal,()=>{}),/worker/);
  let worker,stops=0,starts=0,failPost=false;
  globalThis.Worker=class extends EventTarget {
    constructor(url){ super(); this.url=url; worker=this; starts++; }
    postMessage(msg){
      assert.deepEqual(msg,{id:1,op:'compare',file:null,options});
      if(failPost) throw new Error('Cannot post');
    }
    terminate(){ stops++; }
  };
  const seen=[];
  const pending=compareWorld('standalone',null,options,abort.signal,value=>seen.push(value));
  assert.ok(resolveObjectURL(worker.url));
  worker.dispatchEvent(new Event('message'));
  assert.equal(resolveObjectURL(worker.url),undefined);
  worker.onmessage({data:{progress:{phase:0,loading:true,fraction:.5}}});
  abort.abort();
  await assert.rejects(pending,{name:'AbortError'});
  await assert.rejects(compareWorld('standalone',null,options,abort.signal,()=>{}),{name:'AbortError'});
  assert.deepEqual(seen,[{phase:0,loading:true,fraction:.5}]);
  assert.deepEqual([starts,stops],[1,1]);

  // A worker that has never posted its first progress event still owns
  // the standalone bundle. Cancellation and dispatch failure must release it.
  const early=new AbortController();
  const request=compareWorld('standalone',null,options,early.signal,()=>{});
  assert.ok(resolveObjectURL(worker.url));
  early.abort();
  await assert.rejects(request,{name:'AbortError'});
  assert.equal(resolveObjectURL(worker.url),undefined);
  failPost=true;
  await assert.rejects(compareWorld('standalone',null,options,new AbortController().signal,()=>{}),/Cannot post/);
  assert.equal(resolveObjectURL(worker.url),undefined);
  assert.deepEqual([starts,stops],[3,3]);
});
