// node scripts/replay-eye-meal.mjs WORLD.ngz FRESH_DIRECTORY
// Every arm gets a new private world. Never retain a modified checkpoint.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {access, mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const incident = {seed:1338, scale:12, start:18000, end:18375, subject:7751, partner:6965,
  key:5584563673462060, launch:18026, split:18069};

// Reference whole-world digest, eater, mouth (one-based), time and gross intake.
// These are post-run assertions. The intervention sees only the opening plan.
const natural = ['9d80d8d9bb262eff1da95de30fa2e27d7b59330cd5cee9bd0c73a31abb06786e',7751,10,18084,89.62000510524888];
const reference = {
  natural, sham:natural,
  inherited:['d0b73ae16ac41ed2b5f4630bbd4bf33c3eb5f8924324e3f51eb539d96ce37fe6',7751,10,18084,89.61994348428212],
  early:['49bfe60f83b76d110f717ae5c7dec67c1af5a3b6c53c44e779be2b8051141d81',5415,6,18296,94.32279351905565],
  grain:['61890e8ea8fb1e6ea30093aa598d6fef861a4894007c92a8d36194e020abbaaf',7751,10,18084,89.61981341936729],
  both:['a952ad3cfa3f07b410cf88069cedfc8706332f7e9782e54ae5a78e96a7e3467c',5415,6,18297,94.32316848217272],
  reverse:['022543d2976de44da125054ce8bbc2fb1b37679a1ffe551f266c9773114dbd72',7751,10,18084,89.61984663858152],
};

// Serialized into the browser. The CPU fixtures run the same observer with
// the real modulation and eye code. No CLI path permits a worker fallback.
export async function eyeMeal(w, {plan, arm, parallel=true}) {
  const {seed, scale, start, end, subject, partner, key, launch, split} = plan;
  const b=w.living.get(subject), other=w.living.get(partner), grid=w.state.spatialGrid;
  const neural=arm==='sham'||arm==='inherited';
  const early=arm==='early'||arm==='both', late=arm==='grain'||arm==='both'||arm==='reverse';
  if (!(neural || early || late || arm==='natural') || w.rules!==168 || w.controller!=='adaptive' ||
      seed!==w.seed || scale!==w.scale || start!==w.tick || !b?.motionGene || !other || other===b ||
      ![key,launch,split,end].every(Number.isSafeInteger) || !(key>=0 && start<launch && launch<split && split<=end))
    throw Error('Invalid meal replay or fork');
  if (parallel) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Need three helpers');
  }
  const root=(parallel?'./':'../sim-server/public/')+'full-sim/js/';
  const {NodeType:N,EyeTargetType:T}=await import(root+'classes/constants.js');
  const {strength,eyeRow}=await import(root+'classes/eyeResponses.mjs');
  const {neuronCount}=await import(root+'classes/modulation.mjs');
  const {NODE_EVALUATED}=await import(root+'classes/gripLatch.mjs');
  const {looseStock}=await import(root+'classes/plankton.mjs');
  const {wrapDelta}=await import(root+'engine/topology.mjs');
  const {currentAt}=await import(root+'engine/currentAt.mjs');
  const frames=[], receipts=[], contacts=[], substitutions=[], pending=new Map(), grips=new Map();
  let grain, origin, f, death=null;

  // A winning loose particle can affect both the inherited reflex and
  // neural response. In the readout arms preserve the reflex, weights,
  // reinforcement and traces. Interpose only after settleEyes, on the first
  // projection in neuralSight, and undo before any other tissue uses it.
  function readout(p) {
    const r=eyeRow(b.eyeResponses,p), desc=Object.getOwnPropertyDescriptor(r,'inputs');
    const samples=b.modulation.samples, signal=strength(p);
    if (!desc?.configurable || !Array.isArray(desc.value)) throw Error('Unsupported eye projection');
    let saved, reads=0;
    Object.defineProperty(r,'inputs',{configurable:true,enumerable:desc.enumerable,get(){
      if (reads++===0) {
        if (b.modulation.state?.last!==b.absoluteAgeTicks) throw Error('Unsettled eye');
        if (r.learned) {
          saved=r.learned;
          const birth=r.inherited?.slice()??Array(6).fill(0);
          substitutions.push({tick:w.tick,slot:at(b,p),delta:saved.map((x,i)=>x-birth[i])});
          r.learned=arm==='sham'?saved.slice():birth;
        }
      }
      return desc.value;
    }});
    return check=>{
      Object.defineProperty(r,'inputs',desc);
      if (saved) r.learned=saved;
      const expected=signal>0 && b.modulation.samples>samples ? 2*Math.min(4,2*neuronCount(b)) : 0;
      return !check || expected===reads;
    };
  }
  function restore(check=false) {
    let valid=true;
    for (const undo of pending.values()) if (!undo(check)) valid=false;
    pending.clear();
    if (!valid) throw Error('Unexpected neural projection order');
  }
  function sight(body,p,item) {
    if (body!==b) return;
    if (pending.has(p) || !p.seesTarget || p.eyeTargetType!==T.PARTICLE || p.eyeSeedCoat!==-1)
      throw Error('Unexpected eye sample');
    const match=item===grain, angle=p.nearestTargetDirection;
    if ((item.walkKey===key)!==match) throw Error('Ambiguous particle identity');
    f.sights.push({slot:at(b,p),key:item.walkKey,age:item.walkAge,signal:strength(p),angle,match});
    if (neural) pending.set(p,readout(p));
    else if (w.tick<split ? early : late && match) {
      pending.set(p,()=>{p.seesTarget=true; p.nearestTargetDirection=angle; return true;});
      if (arm==='reverse') p.nearestTargetDirection+=Math.PI;
      else p.seesTarget=false;
    }
  }

  const at=(body,p)=>body.massPoints.indexOf(p)+1, order=b.massPoints.slice();
  const disc=p=>({x:p.pos.x,y:p.pos.y,r:p.radius});
  const active=()=>grain && !grain.isEaten && grain.life>0;
  const sample=()=>active()?{...disc(grain),age:grain.walkAge,vx:grain.vel.x,vy:grain.vel.y,stock:looseStock(grain)}:null;
  const account=o=>({energy:o.creatureEnergy,eaten:o.energyGainedFromEating,provision:o.provisions.particles});
  const poses=()=>b.massPoints.filter(p=>p.nodeType===N.EATER&&!p.detached).map(p=>{
    const m={...disc(p),slot:at(b,p),opening:order.indexOf(p)+1};
    if (active()) m.gap=Math.hypot(wrapDelta(m.x-grain.pos.x,w.width),wrapDelta(m.y-grain.pos.y,w.height))-p.radius-grain.radius;
    return m;
  });
  function snapshot() {
    const {x,y}=b.getAveragePosition();
    return {x,y,...account(b),eyes:b.energyCostFromEyeNodes,motorCost:b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes,
      tensionCost:b.energyCostFromMuscleTension,workCost:b.energyCostFromMuscleWork,mouths:poses()};
  }
  const opening=snapshot();
  const hooks={
    observeFood:{
      sight,
      genetic(body) {
        if (body!==b) return;
        restore(true);
        if (w.tick===launch) {
          const found=w.state.particles.filter(p=>p.walkKey===key);
          grain=found[0];
          if (found.length!==1 || !active() || grain.walkAge!==0 || grain.planktonEnergy===undefined ||
              grain.detritusEnergy!==undefined) throw Error('Expected a unique plankton launch');
          origin={key,tick:w.tick,lifeDecay:grain.lifeDecay,...sample()};
        }
        f.openMouths=poses(); f.particle=sample();
        if (f.particle) {
          if (grain.walkAge!==w.tick-launch) throw Error('Unexpected particle age');
          currentAt(w.fluid,grain.pos,grain.radius,f.current={});
        }
        const m=b.modulation;
        f.correct=[m.state?.drive??null,m.state?.turn??null];
        f.updates=m.updates;
        f.commands=[];
        for (const [i,p] of b.massPoints.entries()) {
          if (p.detached) continue;
          const a=p.nodeType===N.SWIMMER?p.swimmerActuation:p.nodeType===N.JET?p.jetData:null;
          if (a) f.commands.push([i+1,!!(p.__actuationEvaluatedThisTick&NODE_EVALUATED),
            a.angle??a.currentAngle,a.magnitude??a.currentMagnitude]);
        }
        f.muscles=(b.muscles??[]).map(s=>[at(b,s.p1),at(b,s.p2),s.excitation]);
      },
      feeding(body) {
        if (body!==b) return;
        f.test=poses(); f.grainAtTest=sample();
        f.tension=(b.muscles??[]).map(s=>[s.activation,s.muscleTension]);
      },
      contact(body,p,item) {
        if (body===b || item===grain) contacts.push({tick:w.tick,id:body.id,slot:at(body,p),match:item===grain,
          key:item.walkKey,age:item.walkAge,stock:looseStock(item),before:account(body),...disc(item)});
      },
      bite(body,p,item,paid) {
        if (body!==b && item!==grain) return;
        const c=contacts.at(-1);
        if (c?.id!==body.id || c.tick!==w.tick || c.key!==item.walkKey || c.slot!==at(body,p))
          throw Error('Bite without matching contact');
        receipts.push({...c,paid,after:account(body),remaining:looseStock(item)});
      },
    },
    observeRecoil(body,p,x,y,turn,cx,cy,im,ii) {
      if (body===b) f.recoil.push([at(b,p),x*im,y*im,turn*ii]);
    },
    // No links are omitted. Sample the exact change in the focal cell's
    // previous Verlet position across the pull on an existing connection.
    omitClasp(a,z,p,q) {
      if ((a===other&&z===b)||(a===b&&z===other)) {
        const v=a===b?p:q;
        grips.set(v,{x:v.prevPos.x,y:v.prevPos.y,other:a===b?q:p});
      }
      return false;
    },
    observeClasp(r,a,p,z,q) {
      if (!((a===other&&z===b)||(a===b&&z===other))) return;
      const v=a===b?p:q, u=a===b?q:p, prior=grips.get(v);
      if (r.age>1 && prior?.other!==u) throw Error('Grip endpoint changed');
      f.grips.push({holder:a.id,age:r.age,slot:at(b,v),partnerSlot:at(other,u),cell:disc(v),partner:disc(u),
        tension:r.tension,flow:r.flow,delta:r.age>1?[prior.x-v.prevPos.x,prior.y-v.prevPos.y]:null});
    },
  };
  if (Object.keys(hooks).some(k=>k in grid)) throw Error('Existing observer');
  try {
    for (const [name,value] of Object.entries(hooks)) Object.defineProperty(grid,name,{configurable:true,value});
    while (w.tick<end) {
      grips.clear();
      frames.push(f={tick:w.tick+1,sights:[],recoil:[],grips:[]});
      w.step();
      if (parallel) {
        await w.fluid.settled();
        if (!w.fluid.solver?.worker || w.state.drift?.stats?.workers!==2) throw Error('Worker lost');
      }
      if (pending.size) throw Error('Incomplete controller pass');
      const matches=w.state.particles.filter(p=>p.walkKey===key);
      if (matches.length>1 || matches.some(p=>p!==grain) || (active()&&!matches.length)) throw Error('Particle identity changed');
      f.after=sample();
      if (w.living.get(subject)===b) f.end=snapshot();
      else death??=w.tick;
    }
    return {arm,plan,origin,opening,frames,death,contacts,receipts,substitutions,end:w.tick};
  } finally {
    restore();
    for (const name of Object.keys(hooks)) delete grid[name];
  }
}

// Apply to fresh traces or their JSON round trip. Payment can be split
// between usable reserves and food deposited in the provision store.
export function checkMeal(d, base, prefix) {
  const {subject,start,split,end,key,launch}=d.plan, n=split-start-1;
  assert(Object.hasOwn(reference,d.arm));
  assert.equal(d.end,end);
  assert.equal(d.frames.length,end-start);
  assert.equal(d.origin.key,key);
  assert.equal(d.origin.tick,launch);
  assert.equal(d.origin.age,0);
  for (const [i,f] of d.frames.entries()) {
    assert.equal(f.tick,start+1+i);
    if (f.particle) assert.equal(f.particle.age,f.tick-launch);
    for (const s of f.sights) {
      assert.equal(s.match,s.key===key);
      if (s.match) assert.equal(s.age,f.tick-launch);
    }
  }
  for (const p of d.receipts) {
    assert.equal(p.match,p.key===key);
    assert(p.paid>0 && p.paid<=p.stock+1e-10);
    assert(Math.abs(p.paid-(p.after.eaten-p.before.eaten))<1e-8);
    assert(Math.abs(p.paid-(p.after.energy-p.before.energy+p.after.provision-p.before.provision))<1e-8);
    if (p.match && p.id===subject)
      assert(d.frames[p.tick-start-1].test.find(m=>m.slot===p.slot).gap<=1e-8);
  }
  if (base) {
    assert.deepEqual(d.plan,base.plan);
    assert.deepEqual(d.opening,base.opening);
    // Nutrient concentration is sampled at launch and can differ after
    // earlier steering. Match the physical launch, never the resulting diet.
    const physical=({stock,...fields})=>fields;
    assert.deepEqual(physical(d.origin),physical(base.origin));
    if (d.arm==='sham') for (const k of ['sha256','frames','contacts','receipts']) assert.deepEqual(d[k],base[k]);
    assert.deepEqual(d.frames[0].sights,base.frames[0].sights);
  }
  if (prefix) {
    assert.deepEqual(d.frames.slice(0,n),prefix.frames.slice(0,n));
    for (const k of ['particle','current','openMouths','sights']) assert.deepEqual(d.frames[n][k],prefix.frames[n][k]);
  }
  const seen=d.frames.filter(f=>f.sights.some(s=>s.match));
  const gaps=d.frames.flatMap(f=>(f.test??[]).filter(m=>m.gap!=null).map(m=>m.gap));
  return {arm:d.arm,firstSight:seen[0]?.tick??null,seen:seen.length,minGap:gaps.length?Math.min(...gaps):null,
    paid:d.receipts.reduce((s,r)=>s+(r.id===subject&&r.match?r.paid:0),0),
    firstContact:d.contacts.find(r=>r.id===subject&&r.match)?.tick??null,
    held:d.frames.filter(f=>f.grips.length).length,substitutions:d.substitutions.length,
    death:d.death,closing:d.frames.at(-1).end?.energy??null,sha256:d.sha256};
}

export function verifyIncident(d, runs) {
  assert.deepEqual(d.plan,incident);
  const prefix={grain:runs.natural,reverse:runs.natural,both:runs.early}[d.arm];
  if (d.arm!=='natural') assert(runs.natural);
  if (d.arm==='both') assert(runs.early);
  const r=checkMeal(d,runs.natural,prefix);
  const [digest,...meal]=reference[d.arm];
  assert.equal(d.sha256,digest,'World diverged in '+d.arm);
  assert.deepEqual(d.receipts.map(p=>[p.id,p.slot,p.tick,p.paid,p.match]),[[...meal,true]]);
  assert.equal(r.firstSight,incident.split);
  assert.equal(r.substitutions,({sham:345,inherited:346})[d.arm]??0);
  assert(d.substitutions.every(p=>p.slot===2 && p.delta.some(Boolean)));
  assert(d.frames.every((f,i)=>f.grips.length===1 && f.grips[0].slot===10 && f.grips[0].partnerSlot===8 &&
    f.grips[0].holder===incident.partner && f.grips[0].age===1579+i && f.grips[0].flow===0));
  return r;
}

async function main([resume,dir,...extras]) {
  if (!resume || !dir || extras.length) throw Error('Usage: node scripts/replay-eye-meal.mjs WORLD.ngz FRESH_DIRECTORY');
  const {startChrome}=await import('./webgpu-world.mjs');
  await access(resume);
  await mkdir(dir);
  const save=(name,data)=>writeFile(join(dir,name+'.json'),JSON.stringify(data),{flag:'wx'});
  const runs={},results={};
  for (const arm of Object.keys(reference)) {
    const host=await startChrome({resume},{intervene:eyeMeal});
    try {
      const d=await host.intervene({arm,plan:incident});
      const hash=createHash('sha256');
      for await (const block of host.stream(false)) hash.update(block);
      d.sha256=hash.digest('hex');
      const row=results[arm]=verifyIncident(d,runs);
      runs[arm]=d;
      await save(arm,d);
      console.log(JSON.stringify(row));
    } finally {
      await host.dispose();
    }
  }
  const {natural:n,early:e,grain:g,both:b}=results;
  const early=n.paid-e.paid, grain=n.paid-g.paid, interaction=grain-(e.paid-b.paid);
  await save('results',{plan:incident,results,early,grain,interaction});
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
