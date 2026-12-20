#!/usr/bin/env node
// Observe a choice at issue, in the actual optimizer batch, and when its
// delayed return settles. No policy, action, reward or forecast is changed.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { HORIZON, OUTLOOK_RULES } from '../sim-server/public/full-sim/js/classes/mouthOutlook.mjs';
import { FRINGE_SLOT, fringeReach } from '../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { fringeSource } from './audit-mouth-motion.mjs';
import { enroll } from './expectation-cohort.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

// Reconstruct the scalar before RMS normalization, clipping, gradients
// from other choices, and incoming traces. Use the trainer's summation order.
export function batchScore(batch, index, gamma) {
  const row=batch[index];
  let future=0;
  for (let i=batch.length-1;i>index;i--) {
    const step=batch[i];
    future=step.reward-step.forecast+gamma*future;
  }
  const partial=gamma*future;
  const now=row.reward-row.forecast;
  const without=(now+partial)+now+2*(row.forecast-row.immediateForecast);
  return {age:batch.length-1-index,partial,without,score:without-row.outlookCredit};
}

const count=(rows,predicate)=>rows.filter(predicate).length;
function errors(rows,field) {
  const rmse=estimate=>rows.length?Math.sqrt(rows.reduce((ss,r)=>ss+(r[field]-estimate(r))**2,0)/rows.length):null;
  return {zero:rmse(()=>0),prediction:rmse(r=>r.predicted),credit:rmse(r=>r.credit)};
}

function scalarRms(rows) {
  const rms=k=>rows.length?Math.sqrt(rows.reduce((sum,r)=>sum+r[k]**2,0)/rows.length):null;
  return {without:rms('without'),with:rms('score')};
}

export function timingReport(rows) {
  const paid=rows.filter(r=>r.first!==null), after=paid.filter(r=>r.first>r.age);
  const last=rows.filter(r=>r.age===0);
  const opposite=(x,y)=>x*y<0;
  return {
    n:rows.length, animals:new Set(rows.map(r=>r.seed+'/'+r.id)).size,
    beforeComplete:count(rows,r=>r.age<HORIZON), noneYet:last.length, updated:count(rows,r=>r.updated),
    firstLoose:paid.length, paidNow:count(paid,r=>r.first===0), firstAfter:after.length,
    firstInTrainingTick:count(after,r=>r.first===r.age+1),
    sameGrain:count(paid,r=>r.firstSource==='sameMouth'||r.firstSource==='otherMouth'),
    sameGrainDifferentMouth:count(paid,r=>r.firstSource==='otherMouth'),
    firstAfterDifferentMouth:count(after,r=>r.firstSource==='otherMouth'),
    mostAbsLater:count(rows,r=>r.lateAbs>r.earlyAbs),
    withPositive:count(rows,r=>r.earlyPos+r.latePos>0),
    mostPositiveLater:count(rows,r=>r.latePos>r.earlyPos),
    partial:errors(rows,'partial'), complete:errors(rows,'observed'),
    firstScalar:scalarRms(rows),
    lastRow:{partial:errors(last,'partial'),complete:errors(last,'observed'),firstScalar:scalarRms(last)},
    firstNegative:count(rows,r=>r.score<0),
    firstSignChange:count(rows,r=>opposite(r.score,r.without)),
    negativeThenPositive:count(rows,r=>r.score<0 && r.fullScore>0),
    positiveThenNegative:count(rows,r=>r.score>0 && r.fullScore<0),
    firstAfterNegative:count(after,r=>r.score<0),
    firstAfterNegativeWithout:count(after,r=>r.without<0),
    firstAfterTurnedNegative:count(after,r=>r.without>0 && r.score<0),
    firstAfterSignChange:count(after,r=>opposite(r.score,r.without)),
    firstAfterNegativeThenPositive:count(after,r=>r.score<0 && r.fullScore>0),
  };
}

// The signal sent to the estimator is a maximum. Attribute it only if
// one mouth and one particle realize that maximum. Identity stays here.
function source(w,b,input,signal) {
  const offset=input.length-b.massPoints.length*ORGAN_INPUTS+FRINGE_SLOT;
  let cell;
  for (const [i,p] of b.massPoints.entries()) {
    if (p.nodeType!==NodeType.EATER || input[offset+i*ORGAN_INPUTS]!==signal) continue;
    if (cell!==undefined) return {};
    cell=i;
  }
  const mouth=b.massPoints[cell];
  const reach=fringeReach(mouth.radius,b.surfaceGenes.fringe);
  const s=fringeSource(mouth,reach,w.state.spatialGrid,w,config.GRID_CELL_SIZE);
  assert.ok(Math.abs(s.signal-signal)<1e-12);
  return {mouth,particle:s.particle};
}

export async function auditCreditTiming(w,{ticks=1800,expect,details=false}={}) {
  assert.ok(w.rules===OUTLOOK_RULES && Number.isSafeInteger(ticks) && ticks>HORIZON+1,'Use R136 and a complete horizon');
  const start=w.tick, until=start+ticks, grid=w.state.spatialGrid;
  const enrolled=new Set(enroll(w).map(b=>b.id));
  const live=new WeakMap(), hooks=new Set(), rows=[];
  const totals={issued:0,fresh:0,nonzero:0,remapped:0};
  // Read the exact rows handed to the optimizer, including the last one.
  // Unhook at the first batch. If a controller vanishes, cleanup is in finally.
  function watch(brain) {
    if (hooks.has(brain)) return;
    assert.ok(!Object.hasOwn(brain,'_trainRecurrentPolicy'));
    const train=brain._trainRecurrentPolicy;
    hooks.add(brain);
    Object.defineProperty(brain,'_trainRecurrentPolicy',{configurable:true,value(nd){
      delete this._trainRecurrentPolicy;
      hooks.delete(this);
      const state=live.get(this.softBody);
      const checked=[];
      if (state?.nd===nd && state.layout===nd.policyLayout) {
        const batch=nd.experienceBuffer;
        for (const {r} of state.queue) {
          if (r.age!==undefined) continue;
          const index=batch.length-(w.tick-r.tick);
          const step=batch[index];
          assert.equal(step?.outlookCredit,r.credit);
          assert.ok(step.actionDetails.some(Boolean));
          for (const draw of step.actionDetails) if (draw) {
            const port=nd.policyLayout.outputs[draw.outputIndex];
            assert.equal(draw.sampledAction,r.draws[r.ports.indexOf(port)]);
          }
          assert.equal(nd.temporal.gene.creditDecay,r.gamma);
          Object.assign(r,batchScore(batch,index,r.gamma),{trained:w.tick,reward:step.reward,immediate:step.immediateForecast});
          checked.push(r);
        }
      }
      const updates=nd.learningUpdates;
      const result=train.call(this,nd);
      for (const r of checked) r.updated=nd.learningUpdates>updates;
      return result;
    }});
  }
  const observer={
    sight(){},
    decision(brain,input) {
      const b=brain.softBody,nd=brain.brainNode.neuronData,e=nd.expectation,o=e?.outlook;
      if (!o || !nd.outputVectorSize || !nd.weightsHH) return;
      let state=live.get(b);
      if (!state || state.nd!==nd || state.layout!==nd.policyLayout || state.tick+1!==w.tick || state.count+1!==e.count) {
        if (state) totals.remapped+=state.queue.length;
        state={nd,layout:nd.policyLayout,queue:[]};
        live.set(b,state);
      }
      state.tick=w.tick;
      state.count=e.count;
      const q=state.queue;
      for (const {r} of q) {
        const lag=w.tick-1-r.tick;
        if (lag>0) {
          const delta=(nd.lastReward-nd.lastForecast)*r.gamma**lag;
          r.observed+=delta;
          if (r.age!==undefined && lag>r.age) {
            r.lateAbs+=Math.abs(delta);
            r.latePos+=Math.max(0,delta);
          } else {
            r.earlyAbs+=Math.abs(delta);
            r.earlyPos+=Math.max(0,delta);
          }
        }
      }
      if (q.length && w.tick-q[0].r.tick===HORIZON+1) {
        const {r}=q.shift();
        if (o.recent?.at===r.at) {
          for (const k of ['observed','signal','credit','predicted']) assert.equal(o.recent[k],r[k]);
          assert.ok(r.age>=0 && r.age<=HORIZON);
          // Hypothetical scalar if all 12 terms had been available at once.
          r.fullScore=2*(r.reward-r.immediate)+r.observed-r.credit;
          rows.push(r);
        }
      }
      if (!o.pending || w.tick+HORIZON+1>until) return;
      totals.issued++;
      const pending=o.pending;
      return ()=>{
        const choices=nd.currentFrameActionDetails;
        if (!choices.length) return;
        totals.fresh++;
        if (!pending.credit) return;
        totals.nonzero++;
        const {mouth,particle}=source(w,b,input,pending.signal);
        const ports=choices.map(a=>nd.policyLayout.outputs[a.outputIndex]);
        const r={seed:w.seed,id:b.id,enrolled:enrolled.has(b.id),tick:w.tick,...pending,room:e.room,gamma:b.temporalGene.creditDecay,
          ports,draws:choices.map(a=>a.sampledAction),cell:mouth?b.massPoints.indexOf(mouth)+1:null,key:particle?.walkKey,
          first:null,firstSource:null,sourcePaid:null,sourceCell:null,
          observed:0,earlyAbs:0,lateAbs:0,earlyPos:0,latePos:0};
        q.push({r,mouth,particle});
        watch(brain);
      };
    },
    bite(b,m,p,amount) {
      const state=live.get(b);
      if (state?.tick!==w.tick) return;
      for (const {r,mouth,particle} of state.queue) {
        const lag=w.tick-r.tick;
        if (r.first===null) {
          r.first=lag;
          r.firstAmount=amount;
          r.firstCell=b.massPoints.indexOf(m)+1;
          r.firstSource=!particle?'ambiguous':p!==particle?'otherParticle':m===mouth?'sameMouth':'otherMouth';
        }
        if (p===particle && r.sourcePaid===null) {
          r.sourcePaid=lag;
          r.sourceCell=b.massPoints.indexOf(m)+1;
          r.sourceMoved=m!==mouth;
        }
      }
    }
  };
  assert.ok(!('observeFood' in grid));
  Object.defineProperty(grid,'observeFood',{value:observer,configurable:true});
  try {
    while (w.tick<until) await advance(w,!!w.fluid.solver);
  } finally {
    for (const brain of hooks) delete brain._trainRecurrentPolicy;
    delete grid.observeFood;
  }
  const end=await digest(w);
  if (expect) assert.equal(end,expect,'Unexpected terminal state');
  return {seed:w.seed,start,until,rules:w.rules,scale:w.scale,end,...totals,incomplete:totals.nonzero-rows.length,
    opening:enrolled.size, cohort:timingReport(rows.filter(r=>r.enrolled)),
    all:timingReport(rows),propulsion:timingReport(rows.filter(r=>r.ports.some(p=>/\/(JET|SWIMMER)\/0$/.test(p)))),
    ...(details&&{rows})};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{resume:{type:'string'},expect:{type:'string'},ticks:{type:'string'},
    'native-gpu':{type:'boolean'},details:{type:'boolean'},help:{type:'boolean'}}});
  if (!v.resume || v.help) {
    console.error('node scripts/audit-credit-timing.mjs --resume WORLD.ngz [--ticks 1800 --native-gpu --expect HASH --details]');
    if (!v.help) process.exitCode=1;
  } else {
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.equal(!!w.fluid.solver,!!gpu,'Match the checkpoint solver');
      console.log(JSON.stringify(await auditCreditTiming(w,{ticks:Number(v.ticks??1800),expect:v.expect,details:v.details})));
    } finally {w.dispose();}
  }
}
