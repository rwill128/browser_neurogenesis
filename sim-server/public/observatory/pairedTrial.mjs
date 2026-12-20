// Run in a fresh worker. Only one copy of the full world is resident in
// this worker at once. Each continuation starts from the same saved bytes.
import { TRIAL, trainBatch, looseImage, blankTarget } from '../full-sim/js/classes/trialControl.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { loadStream } from './checkpoints.mjs';
import { maxBrowserScale } from './world.mjs';
import { motionCharge, otherCharge } from './energyTrail.mjs';

export const modes = ['learning','motor','vision'];
export const spans = [120,300,600];

function meter(b) {
  const movement = motionCharge(b);
  return {
    loose:b.energyGainedFromEating-(b.observation.seedIntake ?? 0),
    seeds:b.observation.seedIntake ?? 0, prey:b.energyGainedFromPredation, light:b.energyGainedFromPhotosynthesis,
    movement, upkeep:b.energyCostFromBaseNodes+b.energyCostFromNeuronNodes+b.energyCostFromEyeNodes+
      movement+otherCharge(b), transfer:b.energyTransferredToOffspring ?? 0,
    births:b.observation.offspring, path:b.observation.path.length,
  };
}

export function viewOfBody(w,b) {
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
  for (const p of w.state.particles) {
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

export async function runArm(w,id,ticks,mode,report=()=>{},capture=true) {
  const b=w.living.get(id), grid=w.state.spatialGrid;
  if (w.rules<137 || !b) throw new Error('Select a living animal in a world using rules 137 or later.');
  if (mode!=='ordinary' && !modes.includes(mode)) throw new Error('Unknown comparison.');
  if (!Number.isInteger(ticks) || ticks<1 || ticks>600) throw new Error('Invalid comparison length.');
  if (grid.observeRecoil || grid.observeFood || b[TRIAL]) throw new Error('Use a separate world for this experiment.');
  const origin=meter(b), start=w.tick, backend=w.fluid.backend;
  const seen=new WeakSet(), frames=[];
  let batches=0, changed=0, first=null, encounters=0, meals=0, pushes=0, particles=0, receipts=0;
  let touch=false, ate=false, eye=false, wake=false, dead=false, eaten=0, current=[];
  const mark=()=>{ changed++; first ??= w.tick; };
  const control={
    learning:{ train(nd,pass) {
      // The first batch can include experience from before the split.
      // Keep it in both copies. Roll back only later parameter changes.
      if (!batches++) return pass();
      if (trainBatch(nd,pass,true)) mark();
    }},
    motor:{ block(x,y) { if (x || y) mark(); } },
    vision:{ read(gather) {
      const eyes=b.massPoints.filter(looseImage);
      if (!eyes.length) return gather();
      mark();
      return blankTarget(eyes,gather);
    }},
  };
  const hooks={
    sight(body,point,p) { if (body===b && p) eye=true; },
    contact(body) { if (body===b) touch=true; },
    bite(body,point,p,amount) {
      if (body!==b || !(amount>0)) return;
      ate=true;
      if (!seen.has(p)) { seen.add(p); particles++; }
      eaten+=amount;
      receipts++;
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
    frames.push({ ...delta, reserve:dead ? null : b.creatureEnergy, pose, ate, touch, eye, wake,
      particles, receipts, meals, encounters, pushes, changed, paid:current });
  }
  try {
    if (mode!=='ordinary') b[TRIAL]=control[mode];
    grid.observeFood=hooks;
    grid.observeRecoil=owner=>{ if (owner===b) wake=true; };
    sample();
    for (let i=1; i<=ticks; i++) {
      touch=ate=eye=wake=false;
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
    delete b[TRIAL];
    delete grid.observeFood;
    delete grid.observeRecoil;
  }
  if (Math.abs(frames.at(-1).loose-eaten)>1e-7*Math.max(1,eaten))
    throw new Error('Particle transfers did not match the energy record.');
  return {start,mode,first,changed,batches,death:dead?w.tick:null,frames};
}

export async function pairedTrial(file, {id,ticks,mode,start}, report, gpu=true) {
  if (!spans.includes(ticks) || !modes.includes(mode) || !Number.isSafeInteger(id) || id<0)
    throw new Error('Choose an organism, a comparison and a duration.');
  const result={id,ticks,mode,start,arms:[]};
  for (const name of ['ordinary',mode]) {
    const phase=result.arms.length;
    const update=(loading,fraction)=>report?.({phase,loading,fraction});
    const w=await loadStream(file.stream(),f=>update(true,f),{maxScale:maxBrowserScale,gpu});
    try {
      if (w.tick!==start) throw new Error('The starting tick changed. Reopen this comparison.');
      Object.assign(result,{width:w.width,height:w.height,backend:w.fluid.backend,seed:w.seed});
      update(false,0);
      result.arms.push(await runArm(w,id,ticks,name,f=>update(false,f)));
    } finally { w.dispose(); }
  }
  return result;
}
