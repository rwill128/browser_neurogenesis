#!/usr/bin/env node
// Read the real mouth channels, then resolve their possible sources for
// observation only. No target, prior signal or label enters the learner.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { FRINGE_RULES, FRINGE_SLOT, fringeReach } from '../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { MAX_PARTICLE_RADIUS } from '../sim-server/public/full-sim/js/classes/Particle.js';
import { binRuns, wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

// Treat two equal maximum deflections (including two overlaps) as
// ambiguous. Array order cannot tell us which source the animal sensed.
export function fringeSource(m,reach,grid,{width,height},size) {
  const range=m.radius+reach+MAX_PARTICLE_RADIUS, {x,y}=m.pos, runs=[];
  const n=binRuns(runs,x-range,y-range,x+range,y+range,width,height,size);
  let signal=0, count=0, ties=0, particle, distance;
  for (let j=0;j<n;j+=2) for (let i=runs[j];i<=runs[j+1];i++) {
    const bucket=grid[i];
    if (!bucket) continue;
    for (let k=grid.pointCounts?.[i]??0;k<bucket.length;k++) {
      const q=bucket[k].particleRef;
      if (!q || !(q.life>0) || q.isEaten) continue;
      const dx=wrapDelta(x-q.pos.x,width),dy=wrapDelta(y-q.pos.y,height);
      const d2=dx*dx+dy*dy,r=m.radius+q.radius;
      const s=d2<=r*r ? 1 : reach && d2<(r+reach)**2 ? 1-(Math.sqrt(d2)-r)/reach : 0;
      if (!(s>0)) continue;
      count++;
      if (s>signal) {
        signal=s; ties=1; particle=q; distance=Math.sqrt(d2);
      } else if (s===signal) ties++;
    }
  }
  return {signal,count,ties,particle:ties===1?particle:null,distance:ties===1?distance:null};
}

const trend=(now,prior)=>now>prior?'rise':now<prior?'fall':'flat';
const bucket=(s,bins=10)=>s===1?bins:Math.floor(s*bins);
const roomBand=x=>x<=0?0:x<10?1:x<50?2:3;
const cleanVisit=r=>r.same && r.whole && r.candidates===1 && r.positive===1;

function add(t,r) {
  t.n++;
  if (r.touch===0) t.touch++;
  if (r.paid===0) t.paid++;
  if (r.amount>10) t.over10++;
  t.energy+=r.amount;
  if (r.complete) {
    t.observed++;
    if (r.paid!==null) t.later++;
    if (r.otherMouth!==null) t.otherMouth++;
    if (r.otherBody!==null) t.otherBody++;
  }
}

const counters=()=>({n:0,touch:0,paid:0,over10:0,energy:0,observed:0,later:0,otherMouth:0,otherBody:0});

// Exact stratification with common support. Give both directions the
// same weight, min(n rising,n falling), in each joint stratum.
export function matchedMotion(rows,{clean=false,byMouth=false,opening=false,bins=10}={}) {
  const groups=new Map();
  for (const r of rows) {
    if (r.signal===1 || !(r.room>=10) || !r.complete || r.key===undefined ||
      !['rise','fall'].includes(r.trend)) continue;
    if (opening && !r.firstPair) continue;
    if (clean && !cleanVisit(r)) continue;
    const key=[r.seed,bucket(r.signal,bins),roomBand(r.room),byMouth?r.mouth:0].join('/');
    if (!groups.has(key)) groups.set(key,{rise:counters(),fall:counters()});
    add(groups.get(key)[r.trend],r);
  }
  let weight=0,strata=0;
  const out={rise:{n:0,paid:0,over10:0,later:0,energy:0},fall:{n:0,paid:0,over10:0,later:0,energy:0}};
  for (const g of groups.values()) {
    const w=Math.min(g.rise.n,g.fall.n);
    if (!w) continue;
    weight+=w;
    strata++;
    for (const k of ['rise','fall']) {
      const u=out[k],v=g[k];
      u.n+=v.n;
      for (const f of ['paid','over10','later','energy']) u[f]+=w*v[f]/v.n;
    }
  }
  for (const u of Object.values(out)) for (const f of ['paid','over10','later','energy'])
    u[f]=weight?u[f]/weight:null;
  return {weight,strata,...out};
}

export function motionSummary(rows) {
  const bins={}, classes={},fates={rise:{},fall:{}};
  for (const r of rows) {
    if (r.key===undefined) continue;
    const key=r.signal===1?'saturated':r.trend;
    add(classes[key]??=counters(),r);
    add(bins[[bucket(r.signal),roomBand(r.room),key].join('/')]??=counters(),r);
    if (r.firstPair && r.complete) {
      const f=fates[r.trend];
      f[r.fate]=(f[r.fate]??0)+1;
    }
  }
  return {classes,bins,fates,matched:matchedMotion(rows),clean:matchedMotion(rows,{clean:true}),
    byMouth:matchedMotion(rows,{clean:true,byMouth:true}),fine:matchedMotion(rows,{clean:true,byMouth:true,bins:40}),
    first:matchedMotion(rows,{clean:true,opening:true})};
}

export async function auditMouthMotion(w,{ticks=1800,horizon=12,expect,details=false}={}) {
  assert.ok(w.rules>=FRINGE_RULES && [ticks,horizon,w.tick+ticks].every(Number.isSafeInteger)
    && ticks>0 && horizon>=0 && horizon<ticks,'Check rules and duration');
  const start=w.tick,end=start+ticks,grid=w.state.spatialGrid;
  const totals={decisions:0,readings:0,positive:0,multiple:0,ambiguous:0,
    changedMouth:0,bothPositive:0,paid:0,sameSource:0,unseenPayment:0};
  const prior=new WeakMap(), controllers=new WeakMap(), objects=new WeakMap(), active=new Set();
  const following=new Set();
  let mouths=0;
  const rows=[];
  const observer={
    sight(){},
    decision(brain,input) {
      const b=brain.softBody, nd=brain.brainNode.neuronData, e=nd.expectation;
      if (!e?.fringe || !nd.weightsHH || !nd.outputVectorSize) return;
      totals.decisions++;
      const tick=w.tick, layout=nd.policyLayout, current=[];
      const offset=input.length-b.massPoints.length*ORGAN_INPUTS+FRINGE_SLOT;
      let best=null, peak=0;
      for (const [i,m] of b.massPoints.entries()) {
        if (m.nodeType!==NodeType.EATER) continue;
        totals.readings++;
        const signal=input[offset+i*ORGAN_INPUTS];
        const history=prior.get(m)??{number:++mouths,observed:new WeakSet()};
        const last=history.tick===tick-1 && history.nd===nd && history.layout===layout ? history.record : undefined;
        Object.assign(history,{tick,nd,layout,record:null});
        prior.set(m,history);
        if (!(signal>0)) continue;
        totals.positive++;
        if (signal>peak) { peak=signal; best=m; }
        const reach=fringeReach(m.radius,b.surfaceGenes.fringe,w.rules);
        const s=fringeSource(m,reach,grid,w,config.GRID_CELL_SIZE),q=s.particle;
        assert.ok(Math.abs(signal-s.signal)<1e-12,'Observer missed actual mouth signal');
        const same=!!q && q===last?.q;
        const direction=last===undefined?'unknown':trend(signal,last?.signal??0);
        const row={seed:w.seed,tick,id:b.id,cell:i+1,mouth:history.number,signal,reach,room:e.room,
          candidates:s.count,whole:q?(q.foodFraction??1)===1:null,key:q?.walkKey,
          previous:last===undefined?null:last?.signal??0,
          trend:direction,same,shrank:same&&q.radius<last.radius,
          gap:q?s.distance-mouthRadius(w,b,m)-q.radius:null,
          closing:same?last.distance-s.distance:null,firstPair:false,
          touch:null,paid:null,amount:0,otherMouth:null,otherBody:null,complete:tick+horizon<=end};
        history.record={signal,q,radius:q?.radius,distance:s.distance,row,m};
        if (q) {
          let group=objects.get(q);
          if (!group) objects.set(q,group=new Set());
          const visit={row,b,m,q,group};
          group.add(visit);
          active.add(visit);
        } else totals.ambiguous++;
        current.push(history);
        rows.push(row);
      }
      assert.equal(e.fringe.pending,peak,'Different actual forecast input');
      const prev=controllers.get(nd);
      if (peak>0 && prev?.best && prev.tick===tick-1 && prev.layout===layout) {
        totals.bothPositive++;
        if (prev.best!==best) totals.changedMouth++;
      }
      if (current.length>1) totals.multiple++;
      for (const history of current) {
        const {q,row,m}=history.record;
        row.positive=current.length;
        // Select once, before the outcome. No second chance if a
        // rising signal reverses or a mouth encounters the grain again.
        if (cleanVisit(row) && row.room>=10 && row.signal<1 && row.trend!=='flat' &&
          !history.observed.has(q)) {
          row.firstPair=true;
          history.observed.add(q);
          // Extend only these once-per-pair records to a definitive
          // fate, even after the short-window observations have closed.
          row.fate='open';
          following.add({row,m,b,q});
        }
      }
      controllers.set(nd,{tick,best,layout});
    },
    contact(b,m,q) {
      const group=objects.get(q);
      if (group) for (const a of group) if (a.b===b && a.m===m && a.row.touch===null) {
        a.row.touch=w.tick-a.row.tick;
        a.row.touchRoom=b.currentMaxEnergy-b.creatureEnergy;
      }
    },
    bite(b,m,q,amount) {
      if (controllers.get(b.brain?.brainNode?.neuronData)?.tick===w.tick) {
        totals.paid++;
        const current=prior.get(m)?.record;
        if (current?.q===q) totals.sameSource++;
        else if (!current) totals.unseenPayment++;
      }
      for (const f of following) if (f.q===q && (m===f.m || q.isEaten)) {
        f.row.fate=m===f.m?'paid':b===f.b?'otherMouth':'otherAnimal';
        f.row.resolved=w.tick;
        following.delete(f);
      }
      const group=objects.get(q);
      if (!group) return;
      for (const {b:owner,m:mouth,row} of group) {
        const lag=w.tick-row.tick;
        if (owner!==b) row.otherBody??=lag;
        else if (mouth!==m) row.otherMouth??=lag;
        else {
          row.paid??=lag;
          if (lag===0) row.amount+=amount;
        }
      }
    }
  };
  assert.ok(!('observeFood' in grid));
  Object.defineProperty(grid,'observeFood',{value:observer,configurable:true});
  try {
    while (w.tick<end) {
      await advance(w,!!w.fluid.solver);
      for (const f of following) {
        const {b,m,q,row}=f;
        if (q.life<=0) row.fate='expired';
        else if (w.living.get(b.id)!==b) row.fate='death';
        else if (m.detached || m.nodeType!==NodeType.EATER || !b.massPoints.includes(m)) row.fate='mouthLost';
        else continue;
        row.resolved=w.tick;
        following.delete(f);
      }
      for (const a of active) {
        if (a.q.isEaten || !(a.q.life>0) || w.tick-a.row.tick>=horizon) {
          a.group.delete(a);
          active.delete(a);
        }
      }
    }
  } finally { delete grid.observeFood; }
  const hash=await digest(w);
  if (expect) assert.equal(hash,expect,'Observation changed the world');
  return {seed:w.seed,rules:w.rules,scale:w.scale,start,end,horizon,hash,totals,
    ...motionSummary(rows),...(details&&{rows})};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    ...Object.fromEntries(['resume','ticks','horizon','expect'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},details:{type:'boolean'},help:{type:'boolean',short:'h'}
  }});
  if (v.help || !v.resume) {
    console.error('node scripts/audit-mouth-motion.mjs --resume WORLD.ngz [--native-gpu] [--ticks 1800] [--horizon 12] [--expect HASH] [--details]');
    if (!v.help) process.exitCode=1;
  } else {
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.equal(!!w.fluid.solver,!!gpu,'Use matching solver');
      console.log(JSON.stringify(await auditMouthMotion(w,{ticks:Number(v.ticks??1800),horizon:Number(v.horizon??12),
        expect:v.expect,details:v.details})));
    } finally { w.dispose(); }
  }
}
