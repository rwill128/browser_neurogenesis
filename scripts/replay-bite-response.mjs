#!/usr/bin/env node
// One loaded strike, one physical cell, one neural observation. Keep the
// actual strike, payment, sensory history, exploration and all later inputs.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { directionReading } from './replay-bite-direction.mjs';
import { feedback, installObservers, openingContact, contactCount, countContact } from './replay-fang-feedback.mjs';
import { issued } from './replay-bearing.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

function eligible(b) {
  const nd=b.brain?.brainNode?.neuronData;
  return nd?.weightsHH && nd.outputVectorSize &&
    b.massPoints.some(p=>!p.detached && (p.nodeType===N.JET || p.nodeType===N.SWIMMER));
}

function pose(b) {
  return {reserve:b.creatureEnergy,cells:b.massPoints.map(p=>[p.policyOrigin,p.pos.x,p.pos.y,p.radius])};
}

export function responseShift(a,b) {
  if (!a || !b || a.tick!==b.tick || a.motors.length!==b.motors.length) return null;
  let peak=0;
  for (const [i,m] of a.motors.entries()) {
    const p=b.motors[i];
    if (p.origin!==m.origin || p.jet!==m.jet || p.z!==m.z || p.yaw!==m.yaw) return null;
    peak=Math.max(peak,Math.hypot(m.effort*Math.cos(m.angle)-p.effort*Math.cos(p.angle),
      m.effort*Math.sin(m.angle)-p.effort*Math.sin(p.angle)));
  }
  return peak;
}

function track(w,event,a,b,f,p,mode) {
  const attacker=event.role==='attacker',subject=attacker?a:b,cell=attacker?f:p;
  const start=event.tick;
  const r={read:null,changed:false,draw:null,motion:null,pair:contactCount(),fang:contactCount(),
    cell:contactCount(),reverse:0,gain:0,loss:0,death:null,otherDeath:null,reserve:null,impulse:0};
  let opening,spent;
  function hit(x,y,fang,target,load,paid) {
    if (w.tick<=start) return;
    if (x===subject) r.gain+=paid;
    if (y===subject) r.loss+=paid;
    if (x===b && y===a) r.reverse+=paid;
    if (x!==a || y!==b) return;
    countContact(r.pair,w.tick,start,load,paid);
    if (fang!==f) return;
    countContact(r.fang,w.tick,start,load,paid);
    if (target===p) countContact(r.cell,w.tick,start,load,paid);
  }
  function decision(brain,input) {
    if (brain.softBody!==subject || w.tick<=start) return;
    if (w.tick===start+1) {
      assert.ok(opening && !opening.input);
      opening.input=Array.from(input);
      const reading=directionReading(brain,input,cell,mode==='direction');
      const receipt=attacker?feedback(brain,input,cell,mode==='uptake'?'noUptake':'ordinary'):null;
      r.read={tick:w.tick,reading,uptake:receipt?.uptake??null};
      r.changed=opening.input.some((v,i)=>v!==input[i]);
    }
    return ()=>{
      const {noise,motors}=issued(brain,w.seed);
      if (noise.length) r.draw??={tick:w.tick,noise};
      if (motors.length && !r.motion) {
        const outputs=brain.brainNode.neuronData.policyLayout.outputs;
        const keys=new Map(noise);
        r.motion={tick:w.tick,motors:motors.map(m=>{
          const point=subject.massPoints[m.cell-1],origin=point.policyOrigin;
          const port=origin+'/'+point.nodeType+(m.jet?'/JET/0':'/SWIMMER/0');
          const at=outputs.indexOf(port);
          assert.ok(keys.has(at)&&keys.has(at+2));
          return {...m,origin,z:keys.get(at),yaw:keys.get(at+2)};
        })};
      }
    };
  }
  function step() {
    if (w.tick===start) {
      opening={a:pose(a),b:pose(b)};
      spent=subject.totalGrowthEnergySpent;
    }
    // Construction is paid up front. A staged proposal can cost more
    // even while both branches still have the same number of live cells.
    if (subject.totalGrowthEnergySpent>spent) {
      const m=subject.maturation;
      (r.growth??=[]).push({tick:w.tick,cost:subject.totalGrowthEnergySpent-spent,
        active:m?.active?.point.nodeType,pending:m?.pending.map(item=>item.point.nodeType)});
      spent=subject.totalGrowthEnergySpent;
    }
    if (w.living.get(subject.id)!==subject) r.death??=w.tick;
    const other=attacker?b:a;
    if (w.living.get(other.id)!==other) r.otherDeath??=w.tick;
    r.reserve=r.death===null?subject.creatureEnergy:null;
  }
  function recoil(body,point,x,y) {
    if (body===subject && w.tick>start) r.impulse+=Math.hypot(x,y);
  }
  return {event,r,hit,decision,step,recoil,get opening(){return opening;}};
}

function observe(w,limit,ticks,wanted,mode) {
  const seen={attacker:new Set(),defender:new Set()},rows=[],active=new Set();
  const counts={loaded:0,attacker:0,defender:0};
  function observeLoad(a,b,f,p,tooth,load,before,after,paid) {
    for (const t of active) t.hit(a,b,f,p,load,paid);
    if (!load || w.tick>limit) return;
    counts.loaded++;
    if (wanted && (w.tick!==wanted.tick || a.id!==wanted.id || a.massPoints[wanted.fang-1]!==f)) return;
    for (const role of ['attacker','defender']) {
      if (wanted && wanted.role!==role) continue;
      const subject=role==='attacker'?a:b;
      if (!eligible(subject)) {counts[role]++;continue;}
      if (seen[role].has(subject)) continue;
      seen[role].add(subject);
      const event={...openingContact(w.tick,a,b,f,p,tooth,load,before,after,paid),role,subject:subject.id};
      if (wanted) assert.deepEqual(event,wanted);
      const t=track(w,event,a,b,f,p,mode);
      active.add(t);
      rows.push(t);
    }
  }
  const close=installObservers(w,{observeLoad,observeFood:{sight(){},bite(){},decision(brain,input){
    const pending=[];
    for (const t of active) {
      const done=t.decision(brain,input);
      if (done) pending.push(done);
    }
    if (pending.length) return ()=>{for(const done of pending) done();};
  }},observeRecoil(...args){for(const t of active)t.recoil(...args);}});
  return {rows,counts,close,step(){
    for (const t of active) {
      t.step();
      if (w.tick===t.event.tick+ticks) active.delete(t);
    }
  }};
}

export async function screenResponses(w,{search=480,ticks=120,until=w.tick+search+ticks,expect,checkpoints=[]}={}) {
  const start=w.tick,limit=start+search,stride=Math.ceil(search/4);
  assert.equal(w.rules,136);
  assert.ok([search,ticks,until].every(n=>Number.isSafeInteger(n)&&n>0)&&until>=limit+ticks);
  const scan=observe(w,limit,ticks);
  try {
    while(w.tick<until){
      if (w.tick<limit && (w.tick-start)%stride===0) {
        const blocks=[];
        const hash=await digest(w,blocks);
        checkpoints.push({tick:w.tick,blocks,hash});
      }
      await advance(w,!!w.fluid.solver);
      scan.step();
    }
  } finally {scan.close();}
  const end=await digest(w);
  if (expect) assert.equal(end,expect,'Ordinary digest mismatch');
  const header={seed:w.seed,scale:w.scale,rules:w.rules,start,search,ticks,until,end,initial:checkpoints[0].hash,
    counts:scan.counts,events:scan.rows.map(t=>t.event)};
  return {header,rows:scan.rows.map(t=>({event:t.event,opening:t.opening,ordinary:t.r}))};
}

export async function replayResponse(w,fork,{event,opening,ordinary},mode,ticks) {
  assert.ok(mode==='direction' || (mode==='uptake' && event.role==='attacker'));
  assert.ok(w.tick===fork.tick && w.tick<event.tick && Number.isSafeInteger(ticks) && ticks>0);
  assert.equal(await digest(w),fork.hash,'Opening digest mismatch');
  const gpu=!!w.fluid.solver;
  while(w.tick<event.tick-1) await advance(w,gpu);
  const scan=observe(w,event.tick,ticks,event,mode);
  try {
    while(w.tick<event.tick+ticks) {
      await advance(w,gpu);
      scan.step();
      assert.equal(scan.rows.length,1);
    }
  } finally {scan.close();}
  const [t]=scan.rows;
  assert.deepEqual(t.opening,opening,'Different impact pose, reserves or neural inputs before treatment');
  assert.deepEqual(t.r.read,ordinary.read);
  assert.deepEqual(t.r.draw,ordinary.draw,'First motor noise changed');
  if (!t.r.changed) assert.deepEqual(t.r,ordinary,'Inactive condition changed outcome');
  return {...t.r,shift:responseShift(ordinary.motion,t.r.motion)};
}

export async function replayBiteResponse({source,gpu=false,id,role,...options},report) {
  const settings={gpu,maxScale:MAX_HEADLESS_SCALE}, checkpoints=[];
  const w=await readWorld(source,undefined,settings);
  let scan;
  try {
    assert.equal(!!w.fluid.solver,!!gpu);
    scan=await screenResponses(w,{...options,checkpoints});
  } finally { w.dispose(); }
  report(scan.header);
  const rows=scan.rows.filter(t=>(id===undefined||t.event.subject===id)&&(!role||role===t.event.role));
  if (id!==undefined) assert.ok(rows.length,'Animal not enrolled');
  for (const row of rows) {
    const {event,ordinary}=row, result={seed:scan.header.seed,event,ordinary};
    const fork=checkpoints.findLast(c=>c.tick<event.tick);
    for (const mode of event.role==='attacker'?['direction','uptake']:['direction']) {
      const branch=await loadFrames(ReadableStream.from(fork.blocks),undefined,settings);
      try { result[mode]=await replayResponse(branch,fork,row,mode,scan.header.ticks); }
      finally { branch.dispose(); }
    }
    report(result);
  }
}

// A strike can enroll two different animals. Never add transfers from
// different role experiments together as if they happened in one world.
export function summarizeResponses(rows,role,mode) {
  const pairs=rows.filter(r=>r.event.role===role).map(r=>[r.ordinary,r[mode]]);
  const n=predicate=>pairs.filter(([a,b])=>predicate(a,b)).length;
  const max=measure=>pairs.reduce((m,[a,b])=>Math.max(m,Math.abs(measure(a,b))),0);
  const survivors=(a,b)=>a.death===null && b.death===null;
  const total=(i,metric)=>pairs.reduce((s,p)=>s+metric(p[i]),0);
  const both=metric=>[total(0,metric),total(1,metric)];
  return {
    role,mode,n:pairs.length,changed:n((a,b)=>b.changed),
    missingPass:n(a=>!a.read),missingCell:n(a=>a.read&&!a.read.reading),
    noDirection:n(a=>a.read?.reading?.vector===null),
    comparable:n((a,b)=>b.shift!==null),shifted:n((a,b)=>b.shift>0),
    shiftedOver001:n((a,b)=>b.shift>.001),maxShift:max((a,b)=>b.shift),
    sampledAtOnce:n(a=>a.motion && a.motion.tick===a.read?.tick),
    repeatPair:both(r=>Number(r.pair.contacts>0)),repeatCell:both(r=>Number(r.cell.contacts>0)),
    paidAgain:both(r=>Number(r.pair.payments>0)),pairAmount:both(r=>r.pair.amount),
    contactsChanged:n((a,b)=>a.pair.contacts!==b.pair.contacts),
    paymentsChanged:n((a,b)=>a.pair.payments!==b.pair.payments),
    maxPairChange:max((a,b)=>b.pair.amount-a.pair.amount),
    survived:both(r=>Number(r.death===null)),deathChanged:n((a,b)=>a.death!==b.death),
    aliveBoth:n(survivors),maxReserveChange:max((a,b)=>survivors(a,b)?b.reserve-a.reserve:0),
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    ...Object.fromEntries(['resume','expect','search','ticks','until','id','role'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},help:{type:'boolean'},summarize:{type:'string',multiple:true}
  }});
  if (v.summarize && !v.help) {
    const rows=v.summarize.flatMap(file=>{
      const [header,...data]=readFileSync(file,'utf8').trim().split('\n').map(line=>JSON.parse(line));
      assert.deepEqual(data.map(r=>r.event),header.events,'Use complete reports');
      return data;
    });
    console.log(JSON.stringify([summarizeResponses(rows,'attacker','direction'),
      summarizeResponses(rows,'defender','direction'),summarizeResponses(rows,'attacker','uptake')],null,2));
  } else if(!v.resume||v.help) {
    console.error('node scripts/replay-bite-response.mjs --resume R136.ngz [--native-gpu --search 480 --ticks 120 --until TICK --expect HASH --id ID --role attacker|defender]');
    console.error('Or --summarize FILE.jsonl [--summarize FILE2.jsonl ...] for complete reports. Totals list ordinary then muted.');
    if(!v.help)process.exitCode=1;
  } else {
    if (v.role && !['attacker','defender'].includes(v.role)) throw new Error('Invalid role');
    const options=Object.fromEntries(['search','ticks','until','id'].filter(k=>v[k]!==undefined).map(k=>[k,Number(v[k])]));
    await replayBiteResponse({...options,source:v.resume,gpu:v['native-gpu']?await nativeFlowProvider():false,
      role:v.role,expect:v.expect},row=>console.log(JSON.stringify(row)));
  }
}
