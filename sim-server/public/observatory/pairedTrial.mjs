// Run in a fresh worker. Only one copy of the full world is resident in
// this worker at once. Each continuation starts from the same saved bytes.
import { TRIAL, trainBatch, looseImage, blankTarget, gatherWithRotation } from '../full-sim/js/classes/trialControl.mjs';
import { looseIntake } from '../full-sim/js/classes/fringeForecast.mjs';
import { activeModulation } from '../full-sim/js/classes/modulation.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { loadStream } from './checkpoints.mjs';
import { maxBrowserScale } from './world.mjs';
import { motionCharge, otherCharge } from './energyTrail.mjs';
import { observeSupply, supplyStats } from './supplyTrial.mjs';
import { createBearingPursuit } from './bearingPursuit.mjs';
import { cues, historyGroups, receiptCorrection, sampleCue } from './historyCues.mjs';
import { strokeForCue } from './responses.mjs';
import { compareInnate, firstController } from './firstController.mjs';
import { mouthTrial } from './mouthTrial.mjs';
import { outletFood } from './outletFood.mjs';

export const modes = ['learning','motor','vision','bearing','history','receipt','mouth','inheritance','silence','freeze'];
export const spans = [120,300,600];

function adaptiveTrial(mode, body) {
  if (mode !== 'silence' && mode !== 'freeze') return false;
  if (!body || !activeModulation(body)) throw new Error('Choose a living animal with an active adaptive brain.');
  if (mode === 'freeze' && !body.modulation.gene.plasticity)
    throw new Error('This brain has zero plasticity. Choose one that can learn.');
  return true;
}

function meter(b) {
  const movement = motionCharge(b);
  return {
    // Loose intake includes food swallowed from a filter. Only direct
    // bites have a particle to observe at the time of payment.
    loose:Math.max(0,looseIntake(b)),
    filtered:b.filterWeb?.meals ?? 0,
    nectar:b.nectarEaten??0,
    seeds:b.observation.seedIntake ?? 0, prey:b.energyGainedFromPredation, light:b.energyGainedFromPhotosynthesis,
    movement, upkeep:b.energyCostFromBaseNodes+b.energyCostFromNeuronNodes+b.energyCostFromEyeNodes+
      movement+otherCharge(b), transfer:b.energyTransferredToOffspring ?? 0,
    births:b.observation.offspring, path:b.observation.path.length,
  };
}

export function viewOfBody(w,b,includeFood=true) {
  const {x,y}=b.getAveragePosition();
  const index=new Map(), cells=[], links=[];
  let reach=0;
  for (const p of b.massPoints) {
    const dx=wrapDelta(p.pos.x-x,w.width), dy=wrapDelta(p.pos.y-y,w.height);
    index.set(p,cells.length/4);
    cells.push(dx,dy,p.radius,p.nodeType);
    reach=Math.max(reach,Math.hypot(dx,dy)+p.radius);
  }
  for (const s of b.springs) {
    if (!s.detached && index.has(s.p1) && index.has(s.p2)) links.push(index.get(s.p1),index.get(s.p2));
  }
  // Display only. Sample actual post-step positions, including particles
  // emitted since the feeding grid was made. Bound only the saved artwork.
  const limit=Math.max(42,reach*2.5);
  const nearby=[];
  if (includeFood) for (const p of w.state.particles) {
    if (!(p.life>0) || p.isEaten) continue;
    const dx=wrapDelta(p.pos.x-x,w.width);
    if (Math.abs(dx)>limit) continue;
    const dy=wrapDelta(p.pos.y-y,w.height);
    if (Math.abs(dy)>limit) continue;
    nearby.push([dx,dy,p.radius,Number(p.detritusEnergy!==undefined)]);
  }
  if (nearby.length>160) nearby.sort((a,b)=>a[0]*a[0]+a[1]*a[1]-b[0]*b[0]-b[1]*b[1]);
  return {x,y,reach,cells,links,food:nearby.slice(0,160).flat()};
}

export async function runArm(w,id,ticks,mode,report=()=>{},capture=true,{bearing:match,supply=false,reference,cue,referenceArm,asReceived=false,outlet,mouth,onset=false,checkInnate}={}) {
  const b=w.living.get(id), grid=w.state.spatialGrid;
  if (w.rules<137 || !b) throw new Error('Select a living animal in a world using rules 137 or later.');
  if (mode!=='ordinary' && !modes.includes(mode)) throw new Error('Unknown comparison.');
  const adaptive=adaptiveTrial(mode,b);
  if (b.motionGene && ((!adaptive && !['ordinary','motor','mouth'].includes(mode)) || asReceived || onset || cue!==undefined || match))
    throw new Error('This comparison requires a neural controller.');
  const receipt=mode==='receipt' || asReceived;
  const studyHistory = receipt || mode==='history' || cue!==undefined;
  if (mode==='mouth' && mouth===undefined) throw new Error('Choose an opening mouth.');
  if (mouth!==undefined && ((mode!=='ordinary' && mode!=='mouth') || studyHistory || match || supply || outlet!==undefined))
    throw new Error('Select a mouth only for a mouth comparison.');
  if (mode==='inheritance') onset=true;
  if (onset && ((mode!=='ordinary' && mode!=='inheritance') || studyHistory || match || supply || outlet!==undefined || mouth!==undefined))
    throw new Error('Choose only one inheritance comparison.');
  let motor;
  if (outlet!==undefined) {
    if ((mode!=='ordinary' && mode!=='motor') || studyHistory || match)
      throw new Error('Select an outlet only for a motor comparison.');
    motor=Number.isSafeInteger(outlet) && outlet>0 && b.massPoints[outlet-1];
    if (motor?.nodeType!==NodeType.JET && motor?.nodeType!==NodeType.SWIMMER)
      throw new Error('Choose a jet or swimmer from the opening cells.');
  }
  const controller=b.brain?.brainNode?.neuronData;
  if (studyHistory && ((mode!=='ordinary' && mode!==(receipt?'receipt':'history')) || typeof cue!=='string' ||
      !Object.hasOwn(cues,cue) || !historyGroups(controller).has(cue)))
    throw new Error('Choose a history signal wired to this animal’s motors.');
  if (receipt && controller.temporal.received===undefined) throw new Error('This brain lacks a record of its original weights.');
  if (!Number.isInteger(ticks) || ticks<1 || ticks>600) throw new Error('Invalid comparison length.');
  if ((mouth!==undefined && 'blockLooseUptake' in grid) || grid.observeRecoil || grid.observeFood || b[TRIAL] || (cue==='fang' && 'observeLoad' in grid))
    throw new Error('Use a separate world for this experiment.');
  const origin=meter(b), start=w.tick, backend=w.fluid.backend;
  const seen=new WeakSet(), frames=[];
  // No search by position after the two paths diverge. The paired arm
  // verifies the opening sighting, then each follows its own live disk.
  const watch=receipt && cue!=='fang'
    ? createBearingPursuit(w,b,{atSplit:true,target:referenceArm ? referenceArm.pursuit?.target??null : undefined})
    : mode==='bearing' || match ? createBearingPursuit(w,b,match) : null;
  const survey=supply ? observeSupply(w,b,reference,capture) : null;
  const opportunity=motor && capture ? outletFood(w,b,referenceArm?.foodTarget) : null;
  const eyes=[];
  let rays=[], views=0, transfers;
  let batches=0, changed=0, first=null, encounters=0, meals=0, pushes=0, particles=0, receipts=0;
  let touch=false, ate=false, eye=false, wake=false, dead=false, eaten=0, current=[];
  let reading=null, stroke, strike, mouths, correction=null;
  // An earlier cell can fall away between two meals. Remember the actual
  // point, not just the current ordinal or a potential future regrowth site.
  const opening=(studyHistory || motor || mouth!==undefined) && capture ? new WeakMap(b.massPoints.map((p,i)=>[p,i+1])) : null;
  let motorPushes=0, impulseX=0, impulseY=0, gripped=0;
  function identify(row, number=row?.cell) {
    if (opening && number) {
      const first=opening.get(b.massPoints[number-1]) ?? 0;
      if (first!==number) row.opening=first;
    }
    return row;
  }
  function seeStrike(attacker,prey,fang,target,tooth,load,before,after,paid) {
    if (attacker!==b || (strike && strike.paid>=paid)) return;
    const offspring=prey.parentBodyId===b.id || prey.pollenParentId===b.id;
    const parent=b.parentBodyId===prey.id || b.pollenParentId===prey.id;
    strike={victim:prey.id,prey:viewOfBody(w,prey,false),offspring,parent,
      fang:b.massPoints.indexOf(fang)+1,target:prey.massPoints.indexOf(target)+1,
      x:target.pos.x,y:target.pos.y,radius:target.radius,before,after,paid};
    identify(strike,strike.fang);
  }
  const mark=()=>{ changed++; first ??= w.tick; };
  const neural=onset ? firstController(w,b,mode==='inheritance',mark,checkInnate) : null;
  const feeding=mouth!==undefined ? mouthTrial(w,b,mouth,mode==='mouth',capture,referenceArm,mark,viewOfBody) : null;
  const control={
    silence:{ silenceModulation:true, onSilent:mark },
    freeze:{ freezeModulation:true, onFrozen:mark },
    history:{ history() {
      reading=identify(sampleCue(b,cue,mode==='history'));
      if (mode==='history' && reading?.peak) mark();
    }, project:receipt ? (nd,outputs)=>{
      if (!reading?.peak) return;
      correction=receiptCorrection(nd.temporal,historyGroups(nd).get(cue));
      if (!correction || mode!=='receipt') return;
      let adjusted=false;
      for (let j=0;j<correction.length;j++) {
        const previous=outputs[2*j];
        outputs[2*j]+=correction[j];
        if (outputs[2*j]!==previous) adjusted=true;
      }
      if (adjusted) mark();
    } : undefined},
    learning:{ train(nd,pass) {
      // The first batch can include experience from before the split.
      // Keep it in both copies. Roll back only later parameter changes.
      if (!batches++) return pass();
      if (trainBatch(nd,pass,true)) mark();
    }},
    motor:{ ...(motor && {blockPoints:new Set([motor])}), block(x,y) { if (x || y) mark(); } },
    vision:{ read(gather) {
      const visible=b.massPoints.filter(looseImage);
      if (!visible.length) return gather();
      mark();
      return blankTarget(visible,gather);
    }},
    bearing:{ read(gather) {
      if (!eyes.length) return gather();
      return gatherWithRotation(eyes,Math.PI,count=>{
        if (count!==eyes.length) throw new Error('A tracked eye changed before the brain sample.');
        mark();
        return gather();
      });
    }},
  };
  const hooks={
    feeding:opportunity?.target ? body=>{
      survey?.feeding(body);
      opportunity.feeding(body);
    } : survey?.feeding,
    decision:studyHistory ? brain=>{
      if (brain.softBody!==b) return;
      return ()=>{
        const matching=referenceArm?.frames[w.tick-start]?.stroke;
        if (mode==='ordinary' ? reading?.peak : matching)
          stroke=identify(strokeForCue(b,cue,matching,receipt ? correction : undefined));
      };
    } : undefined,
    sight(body,point,p) {
      if (body!==b || !p) return;
      eye=true;
      if (!watch) return;
      watch.sight(body,point,p);
      if (watch.particle!==p) return;
      eyes.push(point);
      if (capture) rays.push(point.pos.x,point.pos.y,
        wrapDelta(p.pos.x-point.pos.x,w.width),wrapDelta(p.pos.y-point.pos.y,w.height));
    },
    contact(body,point,p) {
      feeding?.contact(body,point,p);
      if (body!==b) return;
      touch=true;
      watch?.contact(body,point,p);
    },
    bite(body,point,p,amount) {
      const credit=feeding?.bite(body,point,p,amount);
      opportunity?.bite(body,point,p,amount);
      watch?.bite(body,point,p,amount);
      if (body!==b || !(amount>0)) return;
      ate=true;
      if (!seen.has(p)) { seen.add(p); particles++; }
      eaten+=amount;
      receipts++;
      if (capture && (studyHistory || motor || feeding)) {
        (mouths??=[]).push(identify({cell:b.massPoints.indexOf(point)+1,remains:p.detritusEnergy!==undefined,amount,
          ...(credit && {[credit]:true}), ...(watch?.particle===p && {tracked:true})}));
      }
      if (capture && watch?.particle===p) {
        (transfers??=[]).push({cell:b.massPoints.indexOf(point)+1,x:point.pos.x,y:point.pos.y,amount});
      }
      current.push(point.pos.x,point.pos.y,amount);
    },
  };
  function sample() {
    const delta=meter(b);
    for (const name in delta) delta[name]-=origin[name];
    const pose=!dead && capture ? viewOfBody(w,b) : null;
    if (ate) meals++;
    if (touch) encounters++;
    if (wake) pushes++;
    const tracked=watch?.particle;
    if (eyes.length) views++;
    watch?.sample();
    // A completed pose can lack the grain even when the pre-movement
    // optical sample exists. Do not draw a vanished disk as still alive.
    const target=tracked && capture && !tracked.isEaten && tracked.life>0 ?
      [tracked.pos.x,tracked.pos.y,tracked.radius] : null;
    let outletFrame;
    if (motor) {
      // The impulse can precede loss of the point. Keep that measurement
      // even when the completed pose no longer contains the outlet.
      const points=dead ? [] : b.massPoints;
      const holds=[];
      for (let i=0;i<points.length;i++) if (points[i].reefContact?.gripped) holds.push(i+1);
      if (holds.length && w.tick>start) gripped++;
      const data={cell:points.indexOf(motor)+1,pushes:motorPushes,x:impulseX,y:impulseY};
      if (capture) {
        data.ids=points.map(p=>opening.get(p) ?? 0);
        if (holds.length) data.holds=holds;
        if (pose) for (const r of w.rocks) {
          const dx=wrapDelta(r.x-pose.x,w.width), dy=wrapDelta(r.y-pose.y,w.height);
          if (dx*dx+dy*dy <= (pose.reach+60+r.radius)**2) (data.rocks??=[]).push(dx,dy,r.radius,r.id);
        }
      }
      outletFrame={grip:holds.length,gripped,outlet:data};
    }
    frames.push({ ...delta, reserve:dead ? null : b.creatureEnergy, pose, ate, touch, eye, wake,
      ...outletFrame,
      ...(neural && {neural:neural.sample(dead)}),
      ...(feeding && {mouth:feeding.sample(dead)}),
      ...(opportunity?.target && {reach:opportunity.sample()}),
      ...(studyHistory && {cue:reading,stroke}),
      ...(strike && {strike}),
      ...(mouths && {mouths}),
      ...(tracked && { focus:{rays,target,gap:watch.current?.gap ?? null,transfers} }),
      particles, receipts, meals, encounters, pushes, changed, paid:current });
  }
  try {
    if (neural) neural.begin();
    else if (studyHistory) b[TRIAL]=control.history;
    else if (mode==='mouth') grid.blockLooseUptake=feeding.block;
    else if (mode!=='ordinary') b[TRIAL]=control[mode];
    grid.observeFood=hooks;
    if (cue==='fang' && capture) grid.observeLoad=seeStrike;
    grid.observeRecoil=(owner,p,x,y)=>{
      if (owner!==b) return;
      wake=true;
      neural?.push(p,x,y);
      if (motor && p===motor && (x || y)) {
        motorPushes++;
        impulseX+=x;
        impulseY+=y;
      }
    };
    sample();
    for (let i=1; i<=ticks; i++) {
      touch=ate=eye=wake=false;
      impulseX=impulseY=0;
      reading=null;
      correction=null;
      stroke=undefined;
      strike=undefined;
      mouths=undefined;
      eyes.length=0;
      if (watch && capture) { rays=[]; transfers=undefined; }
      current=[];
      w.step();
      await w.fluid.settled();
      if (w.fluid.backend!==backend || (backend==='WebGPU' && !w.fluid.solver))
        throw w.fluid.failure ?? new Error('The water solver changed during the test.');
      dead=w.living.get(id)!==b;
      sample();
      if (i%4===0 || dead || i===ticks) report(i/ticks);
      if (dead) break;
    }
  } finally {
    neural?.close();
    delete b[TRIAL];
    if (mode==='mouth') delete grid.blockLooseUptake;
    delete grid.observeFood;
    delete grid.observeRecoil;
    if (grid.observeLoad===seeStrike) delete grid.observeLoad;
  }
  const {loose,filtered}=frames.at(-1);
  if (Math.abs(loose-filtered-eaten)>1e-7*Math.max(1,eaten))
    throw new Error('Particle transfers did not match the energy record.');
  const pursuit=watch?.summary();
  if (match && 'target' in match && !!match.target!==!!pursuit)
    throw new Error('Could not reproduce the same first sighting in both worlds.');
  return {start,mode,first,changed,batches,...(neural && neural.result()),...(feeding && {firstPayment:feeding.finish()}),...(studyHistory && {cue}),...(survey && {route:survey.route}),
    ...(opportunity && {foodTarget:opportunity.target}),death:dead?w.tick:null,...(watch && {pursuit,views}),frames};
}

export async function pairedTrial(file, {id,ticks,mode,start,cue,outlet,mouth}, report, gpu=true) {
  if (!spans.includes(ticks) || !modes.includes(mode) || !Number.isSafeInteger(id) || id<0)
    throw new Error('Choose an organism, a comparison and a duration.');
  const history=mode==='history' || mode==='receipt';
  if (mode==='mouth' ? !Number.isSafeInteger(mouth) || mouth<1 : mouth!==undefined)
    throw new Error('Choose an opening mouth only for a mouth comparison.');
  if (outlet!==undefined && mode!=='motor') throw new Error('Select an outlet only for a motor comparison.');
  if (history ? typeof cue!=='string' || !Object.hasOwn(cues,cue) : cue!==undefined)
    throw new Error('Choose a valid history signal.');
  const result={id,ticks,mode,start,arms:[],...(mode==='mouth' && {mouth}),...(history && {cue}),...(outlet!==undefined && {outlet})};
  const checkInnate=mode==='inheritance' ? compareInnate() : undefined;
  for (const name of ['ordinary',mode]) {
    const phase=result.arms.length;
    const update=(loading,fraction)=>report?.({phase,loading,fraction});
    const w=await loadStream(file.stream(),f=>update(true,f),{maxScale:maxBrowserScale,gpu});
    try {
      if (w.tick!==start) throw new Error('The starting tick changed. Reopen this comparison.');
      // Reject a stale selection before running the full ordinary world.
      if (!phase) adaptiveTrial(mode,w.living.get(id));
      Object.assign(result,{width:w.width,height:w.height,backend:w.fluid.backend,seed:w.seed});
      update(false,0);
      const match=mode==='bearing' ? (phase ? {target:result.arms[0].pursuit?.target ?? null} : {}) : undefined;
      const study={onset:!!checkInnate,checkInnate,bearing:match,supply:mode==='motor',reference:result.arms[0]?.route,cue,outlet,mouth,
        referenceArm:history || outlet!==undefined || mode==='mouth' ? result.arms[0] : undefined,asReceived:mode==='receipt'};
      result.arms.push(await runArm(w,id,ticks,name,f=>update(false,f),true,study));
    } finally { w.dispose(); }
  }
  if (mode==='inheritance') {
    const [a,b]=result.arms;
    if (a.donor!==b.donor || a.receipt?.tick!==b.receipt?.tick || a.receipt?.count!==b.receipt?.count || b.receipt?.shift>0)
      throw new Error('The two copies did not build the same first controller.');
  }
  if (mode==='motor') result.supply=supplyStats(result.arms[0].route,result.arms[1].route);
  return result;
}
