#!/usr/bin/env node
// Enroll at an actual closing contact, before its receipt can reach a
// controller. Only the original fang's neural columns are ever silenced.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { UPTAKE_SLOT, uptakeSignal } from '../sim-server/public/full-sim/js/classes/uptake.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { issued } from './replay-bearing.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

export const modes = ['ordinary','noTouch','noUptake','neither'];
function install(w, hooks) {
  const grid = w.state.spatialGrid;
  for (const key of Object.keys(hooks)) assert.ok(!(key in grid), 'Use a dedicated replay world');
  for (const [key,value] of Object.entries(hooks))
    Object.defineProperty(grid,key,{value,configurable:true});
  return () => { for (const key of Object.keys(hooks)) delete grid[key]; };
}

// The organ readout mixes sources. The channels belong to this physical
// point, even if its index changes or it later contacts a different object.
export function feedback(brain, input, fang, mode) {
  assert.ok(modes.includes(mode),'Unknown feedback condition');
  const cells = brain.softBody.massPoints, i = cells.indexOf(fang);
  if (i < 0 || fang.detached || fang.nodeType !== N.PREDATOR) return null;
  const keys = brain.brainNode.neuronData.policyLayout.inputs;
  const slot = input.length - (cells.length-i)*ORGAN_INPUTS;
  const name = 'organ/'+fang.policyOrigin+'/'+fang.nodeType+'/';
  const c = slot+6, p = slot+9, u = slot+UPTAKE_SLOT;
  assert.equal(keys[c],name+'Contact');
  assert.equal(keys[p],name+'Contact pressure');
  assert.equal(keys[u],name+'Uptake');
  const contact = input[c], pressure = input[p], uptake = input[u];
  assert.equal(uptake,uptakeSignal(fang.intakeLastTick ?? 0));
  if (mode === 'noTouch' || mode === 'neither') input[c] = input[p] = 0;
  if (mode === 'noUptake' || mode === 'neither') input[u] = 0;
  return { contact,pressure,uptake,changed:contact!==input[c] || pressure!==input[p] || uptake!==input[u] };
}

function fingerprint(tick, a, b, f, p, tooth, load, before, after, paid) {
  return { tick,id:a.id,prey:b.id,fang:a.massPoints.indexOf(f)+1,target:b.massPoints.indexOf(p)+1,
    fangOrigin:f.policyOrigin,targetOrigin:p.policyOrigin,x:f.pos.x,y:f.pos.y,dx:tooth.x,dy:tooth.y,
    closing:load.closing,work:load.work,before,after,paid };
}

// One enrollment per attacker in solver order. The trigger may already
// belong to an ongoing encounter. Neither payment nor later survival gates it.
export async function screenFangs(w, {search=480,ticks=120,expect,blocks}={}) {
  assert.equal(w.rules,125,'Expected an R125 world');
  const start = w.tick, end = start+search+ticks;
  assert.ok([search,ticks,end].every(n=>Number.isSafeInteger(n)&&n>0),'Invalid observation interval');
  const initial = await digest(w,blocks), cohort = [], seen = new Set();
  const clear = install(w,{observeLoad(a,b,f,p,tooth,load,before,after,paid) {
    if (!load || seen.has(a)) return;
    const nd = a.brain?.brainNode?.neuronData;
    if (!nd?.weightsHH || !nd.outputVectorSize ||
        !a.massPoints.some(q=>!q.detached && (q.nodeType===N.JET || q.nodeType===N.SWIMMER))) return;
    seen.add(a);
    cohort.push(fingerprint(w.tick,a,b,f,p,tooth,load,before,after,paid));
  }});
  const gpu = !!w.fluid.solver;
  try {
    while (w.tick < start+search) await advance(w,gpu);
  } finally { clear(); }
  while (w.tick < end) await advance(w,gpu);
  const final = await digest(w);
  if (expect !== undefined) assert.equal(final,expect,'Reference digest changed');
  return { seed:w.seed,rules:w.rules,scale:w.scale,habitat:w.habitat,start,search,ticks,end,initial,final,cohort };
}

function counter() {
  return { contacts:0,closing:0,payments:0,amount:0,initialRun:0,last:null,firstPaid:null };
}
function count(r, tick, start, load, paid) {
  r.contacts++;
  if (load) r.closing++;
  if (paid > 0) {
    r.payments++;
    r.amount += paid;
    r.firstPaid ??= tick;
  }
  if (start+r.initialRun+1 === tick) r.initialRun++;
  r.last = tick;
}
function cellPath(w,p) {
  let x = p.pos.x, y = p.pos.y;
  const path = {dx:0,dy:0,length:0};
  return {
    path, step() {
      const dx = wrapDelta(p.pos.x-x,w.width), dy = wrapDelta(p.pos.y-y,w.height);
      x = p.pos.x; y = p.pos.y;
      path.dx += dx; path.dy += dy; path.length += Math.hypot(dx,dy);
    },
  };
}

// Shared by the direction-only study. These helpers do not alter sensory data.
export { install as installObservers, fingerprint as openingContact, counter as contactCount,
  count as countContact, cellPath };

function watch(w, event, mode) {
  let a,b,fang,target,tipPath,cellMotion,firstBrain,firstLayout;
  const samples = { decisions:0,contact:0,pressure:0,uptake:0,changed:0,first:null };
  const r = { samples,cell:counter(),prey:counter(),otherFangIncome:0,otherVictimIncome:0,lostToPrey:0,
    death:null,preyDeath:null,fangLost:null,targetLost:null,remapped:null,replaced:null,
    impulses:0,impulse:0,dxImpulse:0,dyImpulse:0,draws:0,firstDraw:null,firstRecoil:null };
  const start = event.tick;
  function observeLoad(attacker,victim,f,p,tooth,load,before,after,paid) {
    if (w.tick === start) {
      if (attacker.id !== event.id || attacker.massPoints[event.fang-1] !== f) return;
      assert.ok(load && !a,'Expected the original closing load');
      assert.deepEqual(fingerprint(w.tick,attacker,victim,f,p,tooth,load,before,after,paid),event,'Different opening contact');
      a = attacker; b = victim; fang = f; target = p;
      firstBrain = a.brain.brainNode.neuronData; firstLayout = firstBrain.policyLayout;
      return;
    }
    if (!a) return;
    if (attacker === b && victim === a) r.lostToPrey += paid;
    if (attacker !== a) return;
    if (victim !== b) { r.otherVictimIncome += paid; return; }
    if (f !== fang) { r.otherFangIncome += paid; return; }
    count(r.prey,w.tick,start,load,paid);
    if (p === target) count(r.cell,w.tick,start,load,paid);
  }
  const observeFood = {
    sight() {}, bite() {},
    decision(brain,input) {
      if (!a || brain.softBody !== a || w.tick <= start) return;
      const nd = brain.brainNode.neuronData;
      if (nd !== firstBrain) r.replaced ??= w.tick;
      else if (nd.policyLayout !== firstLayout) r.remapped ??= w.tick;
      const s = feedback(brain,input,fang,mode);
      if (s) {
        samples.decisions++;
        if (s.contact) samples.contact++;
        if (s.pressure) samples.pressure++;
        if (s.uptake) samples.uptake++;
        if (s.changed) samples.changed++;
        samples.first ??= {tick:w.tick,contact:s.contact,pressure:s.pressure,uptake:s.uptake};
      }
      return () => {
        // Verifies the sampled value on every output using the real
        // seed, age, body and motor key. No replacement RNG or freeze.
        const {noise} = issued(brain,w.seed);
        r.draws += noise.length;
        if (noise.length) r.firstDraw ??= {tick:w.tick,noise};
      };
    },
  };
  function observeRecoil(body,p,x,y,angular) {
    if (body !== a || w.tick <= start) return;
    r.impulses++;
    r.impulse += Math.hypot(x,y);
    r.dxImpulse += x; r.dyImpulse += y;
    r.firstRecoil ??= {tick:w.tick,cell:body.massPoints.indexOf(p)+1,x,y,angular};
  }
  const close = install(w,{observeLoad,observeFood,observeRecoil});
  const live = (body,p) => !p.detached && body.massPoints.includes(p);
  function step() {
    assert.ok(a,'Expected the enrolled fang contact');
    if (w.living.get(a.id)!==a) r.death ??= w.tick;
    if (w.living.get(b.id)!==b) r.preyDeath ??= w.tick;
    if (r.death || !live(a,fang) || fang.nodeType!==N.PREDATOR) r.fangLost ??= w.tick;
    if (r.preyDeath || !live(b,target)) r.targetLost ??= w.tick;
    if (w.tick===start) {
      // First date is the end of the trigger step, after all its payments.
      tipPath = cellPath(w,fang); cellMotion = cellPath(w,target);
      r.fangPath = tipPath.path; r.targetPath = cellMotion.path;
      return;
    }
    if (!r.fangLost) tipPath.step();
    if (!r.targetLost) cellMotion.step();
  }
  return {step,close,result:r};
}

export async function followFang(w, header, event, mode) {
  assert.ok(modes.includes(mode),'Unknown feedback condition');
  assert.equal(await digest(w),header.initial,'Different starting ocean');
  const gpu = !!w.fluid.solver;
  assert.ok(event.tick > w.tick && event.tick+header.ticks <= header.end);
  while (w.tick < event.tick-1) await advance(w,gpu);
  const trial = watch(w,event,mode);
  try {
    while (w.tick < event.tick+header.ticks) {
      await advance(w,gpu);
      trial.step();
    }
  } finally { trial.close(); }
  const result = trial.result;
  if (!result.samples.changed) {
    while (w.tick < header.end) await advance(w,gpu);
    assert.equal(await digest(w),header.final,'An unaltered trajectory diverged');
  }
  return result;
}

export async function replayFeedback({source,gpu=false,search,ticks,expect,only,screen=false},report) {
  const options = {gpu,maxScale:MAX_HEADLESS_SCALE};
  const w = await readWorld(source,undefined,options), blocks = [];
  let header;
  try {
    assert.equal(!!w.fluid.solver,!!gpu,'Match the saved solver');
    header = await screenFangs(w,{search,ticks,expect,blocks:screen?undefined:blocks});
  } finally { w.dispose(); }
  if (only !== undefined) assert.ok(header.cohort.some(e=>e.id===only),'Outside the cohort');
  report(header);
  if (screen) return;
  for (const event of header.cohort) {
    if (only !== undefined && event.id!==only) continue;
    const arms = {};
    for (const mode of modes) {
      const branch = await loadFrames(ReadableStream.from(blocks),undefined,options);
      try {
        const r = arms[mode] = await followFang(branch,header,event,mode);
        assert.deepEqual(r.samples.first,arms.ordinary.samples.first,'Different opening feedback');
        if (r.firstDraw?.tick === event.tick+1) assert.deepEqual(r.firstDraw,arms.ordinary.firstDraw);
        if (!r.samples.changed) assert.deepEqual(r,arms.ordinary);
      } finally { branch.dispose(); }
    }
    report({seed:header.seed,event,arms});
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    resume:{type:'string'},expect:{type:'string'},id:{type:'string'},search:{type:'string'},ticks:{type:'string'},
    'native-gpu':{type:'boolean'},screen:{type:'boolean'},help:{type:'boolean'},
  }});
  if (!v.resume || v.help) {
    console.error('node scripts/replay-fang-feedback.mjs --resume WORLD.ngz [--native-gpu --expect SHA --search 480 --ticks 120 --id ID --screen]');
    console.error('First closing load per brain-equipped attacker with a jet or swimmer in R125. Only the original fang’s touch + pressure and/or uptake input is muted on subsequent steps. Each row excludes the opening contact.');
    if (!v.help) process.exitCode = 1;
  } else {
    await replayFeedback({source:v.resume,gpu:v['native-gpu']?await nativeFlowProvider():false,expect:v.expect,screen:v.screen,
      only:v.id===undefined?undefined:Number(v.id),search:v.search===undefined?480:Number(v.search),ticks:v.ticks===undefined?120:Number(v.ticks)},
    row=>console.log(JSON.stringify(row)));
  }
}
