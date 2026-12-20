#!/usr/bin/env node
// Natural R126 bite trajectories and one independent, direction-only fork
// per attacker or defender. The two roles enroll separately in solver order.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { BEARING_RULES, PRESSURE_FORWARD, PRESSURE_LATERAL } from '../sim-server/public/full-sim/js/classes/pressureBearing.mjs';
import { projectFang } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { issued } from './replay-bearing.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { installObservers, openingContact, contactCount, countContact, cellPath } from './replay-fang-feedback.mjs';

function eligible(body) {
  const nd = body.brain?.brainNode?.neuronData;
  return !!(nd?.weightsHH && nd.outputVectorSize &&
    body.massPoints.some(p => !p.detached && (p.nodeType === N.JET || p.nodeType === N.SWIMMER)));
}

// Resolve by object and current role. On eyes these slots are optical, so an
// eye hit is a genuine negative control. Preserve blank signed zeros too.
export function directionReading(brain, input, point, mute) {
  const cells = brain.softBody.massPoints, index = cells.indexOf(point);
  if (index < 0 || point.detached) return null;
  const names = brain.brainNode.neuronData.policyLayout.inputs;
  const at = input.length - (cells.length - index) * ORGAN_INPUTS;
  const key = 'organ/' + point.policyOrigin + '/' + point.nodeType + '/' +
    (point.nodeType === N.EYE ? point.eyeTargetType+'/' : '');
  assert.equal(names[at + 9], key + 'Contact pressure');
  const pressure = input[at + 9], contact = input[at + 6];
  if (point.nodeType === N.EYE) return { pressure, contact, vector: null };
  const x = at + PRESSURE_FORWARD, y = at + PRESSURE_LATERAL;
  assert.equal(names[x], key + 'Pressure forward');
  assert.equal(names[y], key + 'Pressure lateral');
  const vector = [input[x],input[y]];
  if (mute && (input[x] || input[y])) input[x] = input[y] = 0;
  return { pressure, contact, vector };
}

// Distance to the rounded tooth segment, irrespective of shielding. Positive
// clearance proves local separation at the measured pose. Overlap alone
// cannot establish an exposed hit in the earlier contact pass.
export function toothGap(tooth, fang, cell, width, height) {
  const dx = wrapDelta(cell.pos.x - fang.pos.x, width);
  const dy = wrapDelta(cell.pos.y - fang.pos.y, height);
  if (!tooth.tip) return Math.hypot(dx,dy) - tooth.length - cell.radius;
  const t = Math.max(0,Math.min(tooth.length,dx*tooth.ux + dy*tooth.uy));
  return Math.hypot(dx - t*tooth.ux,dy - t*tooth.uy) - tooth.tip - cell.radius;
}

function track(w, event, a, b, fang, target, mute) {
  const defend = event.role === 'defender', subject = defend ? b : a, tissue = defend ? target : fang;
  const original = subject.brain.brainNode.neuronData, layout = original.policyLayout;
  const start = event.tick;
  let path;
  const samples = { decisions:0, available:0, contact:0, pressure:0, nonzero:0,
    power:0, peak:0, first:null, firstDirection:null };
  const separation = { poses:0, clear:0, first:null, nextHit:null, maximum:null, last:null, finalRun:0 };
  const result = { samples, separation, cell:contactCount(), prey:contactCount(),
    forward:0, reverse:0, gained:0, lost:0, cellWear:0, cellWork:0, path:null,
    impulses:0, magnitude:0, firstImpulse:null, draws:0, firstDraw:null,
    death:null, preyDeath:null, fangLost:null, targetLost:null, remapped:null, replaced:null };

  function hit(actor,victim,f,p,load,paid) {
    if (w.tick <= start) return;
    if (actor === subject) result.gained += paid;
    if (victim === subject) result.lost += paid;
    if (actor === b && victim === a) result.reverse += paid;
    if (actor !== a || victim !== b) return;
    result.forward += paid;
    if (f !== fang) return;
    countContact(result.prey,w.tick,start,load,paid);
    if (separation.first !== null) separation.nextHit ??= w.tick;
    if (p !== target) return;
    countContact(result.cell,w.tick,start,load,paid);
    if (load) {
      result.cellWork += load.work;
      result.cellWear += load.patch.meanBefore - load.patch.meanAfter;
    }
  }
  function decision(brain,input) {
    if (brain.softBody !== subject) return;
    const nd = brain.brainNode.neuronData;
    if (nd !== original) result.replaced ??= w.tick;
    else if (nd.policyLayout !== layout) result.remapped ??= w.tick;
    const reading = directionReading(brain,input,tissue,mute);
    if (reading) {
      const {pressure,contact,vector} = reading;
      samples.decisions++;
      samples.first ??= {tick:w.tick,...reading};
      if (contact) samples.contact++;
      if (pressure) samples.pressure++;
      if (vector) {
        samples.available++;
        const magnitude = Math.hypot(...vector);
        if (magnitude) {
          samples.firstDirection ??= {tick:w.tick,...reading};
          samples.nonzero++;
          samples.power += magnitude*magnitude;
          samples.peak = Math.max(magnitude,samples.peak);
        }
      }
    }
    return () => {
      // issued verifies each Gaussian sample using the motor's persistent key.
      const {noise} = issued(brain,w.seed);
      result.draws += noise.length;
      if (noise.length) result.firstDraw ??= {tick:w.tick,noise};
    };
  }
  function recoil(body,p,x,y,angular) {
    if (body !== subject) return;
    result.firstImpulse ??= {tick:w.tick,cell:body.massPoints.indexOf(p)+1,x,y,angular};
    result.impulses++;
    result.magnitude += Math.hypot(x,y);
  }
  function step() {
    if (w.living.get(a.id) !== a) result.death ??= w.tick;
    if (w.living.get(b.id) !== b) result.preyDeath ??= w.tick;
    if (result.death || fang.detached || !a.massPoints.includes(fang) || fang.nodeType !== N.PREDATOR)
      result.fangLost ??= w.tick;
    if (result.preyDeath || target.detached || !b.massPoints.includes(target)) result.targetLost ??= w.tick;
    if (w.tick === start) {
      // Use the completed pose following all terrain corrections as origin.
      path = cellPath(w,tissue);
      result.path = path.path;
      return;
    }
    if ((defend ? result.targetLost : result.fangLost) === null) path.step();
    if (result.fangLost || result.preyDeath) return;
    const tooth = projectFang(a,fang,config);
    let gap = Infinity;
    for (const cell of b.massPoints) if (!cell.detached)
      gap = Math.min(gap,toothGap(tooth,fang,cell,w.width,w.height));
    if (!Number.isFinite(gap)) return;
    separation.poses++;
    separation.maximum = Math.max(separation.maximum ?? -Infinity,gap);
    separation.last = gap;
    if (gap > 0) {
      separation.clear++;
      separation.finalRun++;
      separation.first ??= w.tick;
    } else separation.finalRun = 0;
  }
  return {event,result,hit,decision,recoil,step};
}

// At most one muted subject per fork. The ordinary arm can share a single
// read-only observation pass for all animals and both sides of a contact.
function observe(w, searchEnd, ticks, wanted) {
  const active = [], rows = [], enrolled = {attacker:new Set(),defender:new Set()};
  function observeLoad(a,b,f,p,tooth,load,before,after,paid) {
    for (const t of active) t.hit(a,b,f,p,load,paid);
    if (!load || w.tick > searchEnd) return;
    if (wanted && !(w.tick === wanted.tick && a.id === wanted.id && a.massPoints[wanted.fang-1] === f)) return;
    for (const role of ['attacker','defender']) {
      if (wanted && wanted.role !== role) continue;
      const subject = role === 'attacker' ? a : b;
      if (enrolled[role].has(subject) || !eligible(subject)) continue;
      enrolled[role].add(subject);
      const event = { ...openingContact(w.tick,a,b,f,p,tooth,load,before,after,paid),role,
        subject:subject.id,type:role === 'attacker' ? f.nodeType : p.nodeType };
      if (wanted) assert.deepEqual(event,wanted,'The original contact changed');
      const t = track(w,event,a,b,f,p,!!wanted);
      active.push(t);
      rows.push({event,result:t.result});
    }
  }
  const observeFood = {
    sight() {}, bite() {},
    decision(brain,input) {
      let callbacks;
      for (const t of active) {
        const check = t.decision(brain,input);
        if (check) (callbacks ??= []).push(check);
      }
      if (callbacks) return () => { for (const check of callbacks) check(); };
    },
  };
  function observeRecoil(body,p,x,y,angular) {
    for (const t of active) t.recoil(body,p,x,y,angular);
  }
  const close = installObservers(w,{observeLoad,observeFood,observeRecoil});
  function step() {
    for (let i = active.length-1; i >= 0; i--) {
      const t = active[i];
      t.step();
      if (w.tick === t.event.tick + ticks) active.splice(i,1);
    }
  }
  return {rows,step,close};
}

export async function screenDirections(w, {search=480,ticks=120,expect,checkpoints} = {}) {
  const start = w.tick, end = start+search+ticks, gpu = !!w.fluid.solver;
  assert.equal(w.rules,BEARING_RULES,'Expected R126');
  assert.ok([search,ticks,end].every(n=>Number.isSafeInteger(n) && n>0),'Invalid observation interval');
  // Bound re-simulation of the lead-up without keeping every fork alive.
  const stride = Math.ceil(search/4);
  async function snapshot() {
    const blocks = checkpoints && [];
    const hash = await digest(w,blocks);
    checkpoints?.push({tick:w.tick,hash,blocks});
    return hash;
  }
  const initial = await snapshot();
  const scan = observe(w,start+search,ticks);
  try {
    while (w.tick < end) {
      if (checkpoints && w.tick > start && w.tick < start+search && (w.tick-start)%stride === 0)
        await snapshot();
      await advance(w,gpu);
      scan.step();
    }
  } finally { scan.close(); }
  const final = await digest(w);
  if (expect !== undefined) assert.equal(final,expect,'Unmatched ordinary digest');
  const {seed,scale,rules,habitat} = w;
  return {header:{seed,scale,rules,habitat,start,end,search,ticks,initial,final,
    cohort:scan.rows.map(r=>r.event)},rows:scan.rows};
}

export async function muteDirection(w, fork, ticks, event) {
  assert.equal(w.rules,BEARING_RULES,'Expected R126');
  assert.equal(await digest(w),fork.hash,'Different opening checkpoint');
  assert.ok(w.tick < event.tick && Number.isSafeInteger(ticks) && ticks>0);
  const gpu = !!w.fluid.solver;
  while (w.tick < event.tick-1) await advance(w,gpu);
  const scan = observe(w,event.tick,ticks,event);
  try {
    while (w.tick < event.tick+ticks) {
      await advance(w,gpu);
      scan.step();
      assert.equal(scan.rows.length,1,'Missing enrolled contact');
    }
  } finally { scan.close(); }
  return scan.rows[0].result;
}

export async function replayDirection({source,gpu=false,search,ticks,expect,screen=false,role,only},report) {
  if (role !== undefined) assert.ok(['attacker','defender'].includes(role),'Invalid role');
  const options = {gpu,maxScale:MAX_HEADLESS_SCALE};
  const w = await readWorld(source,undefined,options), checkpoints = screen ? undefined : [];
  let study;
  try {
    assert.equal(!!w.fluid.solver,!!gpu,'Match the saved solver');
    study = await screenDirections(w,{search,ticks,expect,checkpoints});
  } finally { w.dispose(); }
  const {header,rows} = study;
  const chosen = rows.filter(({event:e})=>(only===undefined || only===e.subject) && (!role || role===e.role));
  if (only !== undefined) assert.ok(chosen.length,'Outside the cohort');
  report(header);
  if (screen) return;
  for (const {event,result:ordinary} of chosen) {
    const fork = checkpoints.findLast(c=>c.tick<event.tick);
    const branch = await loadFrames(ReadableStream.from(fork.blocks),undefined,options);
    try {
      const muted = await muteDirection(branch,fork,header.ticks,event);
      assert.deepEqual(muted.samples.first,ordinary.samples.first);
      assert.deepEqual(muted.samples.firstDirection,ordinary.samples.firstDirection);
      if (!ordinary.samples.nonzero) assert.deepEqual(muted,ordinary,'Inactive treatment changed a result');
      report({seed:header.seed,event,ordinary,muted});
    } finally { branch.dispose(); }
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v} = parseArgs({options:{
    resume:{type:'string'},expect:{type:'string'},id:{type:'string'},role:{type:'string'},
    search:{type:'string'},ticks:{type:'string'},screen:{type:'boolean'},'native-gpu':{type:'boolean'},help:{type:'boolean'},
  }});
  if (!v.resume || v.help) {
    console.error('node scripts/replay-bite-direction.mjs --resume R126.ngz [--native-gpu --expect SHA --search 480 --ticks 120 --role attacker|defender --id ID --screen]');
    console.error('First loaded strike per propelled controller per role. Only the original contacted tissue loses the two bearing inputs. The follow-up excludes the opening strike.');
    if (!v.help) process.exitCode = 1;
  } else {
    await replayDirection({source:v.resume,gpu:v['native-gpu']?await nativeFlowProvider():false,
      search:v.search===undefined?480:Number(v.search),ticks:v.ticks===undefined?120:Number(v.ticks),
      expect:v.expect,screen:v.screen,role:v.role,only:v.id===undefined?undefined:Number(v.id)},
    row=>console.log(JSON.stringify(row)));
  }
}
