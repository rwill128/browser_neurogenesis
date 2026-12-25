#!/usr/bin/env node
// A closed population unless --floor is explicit. Count one approach per animal
// per food source. A later meal from a different target never gets credit.
// node scripts/audit-plan-ecology.mjs --seed 1467904446 --habitat archipelago --ticks 6000
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';

const {values:v} = parseArgs({options:{
  seed:{type:'string',default:'1467904446'}, habitat:{type:'string',default:'archipelago'},
  size:{type:'string',default:'4'}, ticks:{type:'string',default:'6000'},
  plans:{type:'string'}, dyes:{type:'boolean'}, 'field-organs':{type:'boolean'}, floor:{type:'boolean'},
}});
const ticks = Number(v.ticks);
if (!Number.isSafeInteger(ticks) || ticks<=120) throw Error('Choose more than 120 ticks for follow-up.');

async function audit(w, ticks) {
  const {enableParallelDrift,bodyWorkerCount} = await import('./observatory/parallelDrift.mjs');
  const {enableParallelFlow} = await import('./observatory/parallelFlow.mjs');
  const {planFloorView} = await import('./observatory/planFloor.mjs');
  const {chaseChoices} = await import('./observatory/chaseWatch.mjs');
  const {pursuitChoices} = await import('./observatory/courseWatch.mjs');
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w,bodyWorkerCount(w)))
    throw Error('This audit requires the browser worker path.');
  const {wrapDelta} = await import('./full-sim/js/engine/topology.mjs');
  const grid = w.state.spatialGrid;
  // Both watch modules use the live steering targets. Keep the particle and
  // its walk key, since the same object can be recycled before the next bite.
  pursuitChoices(w);
  chaseChoices(w);
  const sample = grid.watchCourse;
  const particles = new WeakMap();
  Object.defineProperty(grid,'watchCourse',{configurable:true,value(body,mouth,target,vector,seed) {
    if (target && !seed) particles.set(body,target);
    else particles.delete(body);
    sample(body,mouth,target,vector,seed);
  }});
  const particlesSeen = new Map(), preySeen = new Map(), tracking = new Set();
  function mark(row, target, amount) {
    if (!row || row.paid || row.target!==target || w.tick-row.at>120 || !(amount>0)) return;
    row.paid = true;
  }
  grid.observeFood = {bite(body,point,particle,amount) {
    const row = particlesSeen.get(body.id);
    if (row && row.key===particle.walkKey && particle.walkAge>=row.age)
      mark(row,particle,amount);
  }};
  grid.observeExchange = (body,prey,amount)=>mark(preySeen.get(body.id),prey.id,amount);
  grid.observeStrike = (body,prey,fang,target,paid)=>{
    const row = preySeen.get(body.id);
    if (row && row.target===prey.id && w.tick-row.at<=120 && !fang.thorn && !paid) row.unpaid = true;
  };
  // End-of-tick overlap is a lower bound. A fast crossing or a fang
  // landing on an intervening link may never overlap two cell disks.
  function overlap() {
    for (const row of tracking) {
      const a = w.living.get(row.id), b = w.living.get(row.target);
      if (!a || !b || w.tick-row.at>120 || row.paid || row.overlap) {
        tracking.delete(row);
        continue;
      }
      outer: for (const p of a.massPoints) for (const q of b.massPoints) {
        const r = p.radius+q.radius;
        const dx = wrapDelta(p.pos.x-q.pos.x,w.width);
        if (Math.abs(dx)>r) continue;
        const dy = wrapDelta(p.pos.y-q.pos.y,w.height);
        if (dx*dx+dy*dy<=r*r) { row.overlap=true; break outer; }
      }
    }
  }
  function sampleApproaches() {
    // The viewer requires forward tissue motion AND a decreasing gap. Require
    // 10 units of closure while still separated, then follow for 120 ticks.
    for (const row of pursuitChoices(w)) {
      if (row.seed || row.closed<10 || particlesSeen.has(row.id)) continue;
      const q = particles.get(w.living.get(row.id));
      if (q) particlesSeen.set(row.id,{target:q, key:q.walkKey, age:q.walkAge, at:w.tick});
    }
    for (const row of chaseChoices(w)) {
      if (row.closed<10 || preySeen.has(row.id)) continue;
      const watch = {id:row.id, target:row.target, at:w.tick};
      preySeen.set(row.id,watch);
      tracking.add(watch);
    }
  }
  const result = rows => {
    const eligible = [...rows.values()].filter(r=>r.at+120<=w.tick);
    return {approached:eligible.length, fed:eligible.filter(r=>r.paid).length,
      ...(rows===preySeen && {
        unpaidStrike:eligible.filter(r=>!r.paid && r.unpaid).length,
        overlapOnly:eligible.filter(r=>!r.paid && !r.unpaid && r.overlap).length,
        neither:eligible.filter(r=>!r.paid && !r.unpaid && !r.overlap).length,
      })};
  };
  const history = [];
  let previous = [0,0,0];
  function census() {
    const {photosynthesis,eating,predation} = w.state.globalEnergyGains;
    const total = [photosynthesis,eating,predation];
    const mainDiet = {light:0,food:0,prey:0,mixed:0};
    let cells=0, tiny=0, templates=0;
    for (const b of w.population) {
      cells+=b.massPoints.length;
      if (b.massPoints.length<=3) tiny++;
      if (b.blueprintPoints.length<=3) templates++;
      const gains = [b.energyGainedFromPhotosynthesis,b.energyGainedFromEating,b.energyGainedFromPredation];
      const half = (gains[0]+gains[1]+gains[2])/2;
      mainDiet[gains[0]>half ? 'light' : gains[1]>half ? 'food' : gains[2]>half ? 'prey' : 'mixed']++;
      for (let i=0;i<3;i++) total[i]+=gains[i];
    }
    const intake = total.map((n,i)=>n-previous[i]);
    previous=total;
    history.push({tick:w.tick, population:w.population.length, cells, tiny, tinyPlans:templates,
      floor:planFloorView(w), births:w.births, deaths:w.deaths, generation:w.maxGeneration,
      mainDiet, intake, particles:result(particlesSeen), prey:result(preySeen),
      unstable:w.state.instabilityTelemetry?.totalPhysicsRemoved ?? 0});
  }
  census();
  while (w.tick<ticks) {
    w.step();
    await w.fluid.settled();
    if (w.tick%6===0 && w.tick<=ticks-120) sampleApproaches();
    overlap();
    if (w.tick%1000===0 || w.tick===ticks) census();
  }
  return {seed:w.seed,habitat:w.habitat,size:w.scale,rules:w.rules,controller:w.controller,
    dyes:w.dyes,fieldOrgans:w.fieldOrgans,plans:w.planKinds,history};
}

const host = await startChrome({seed:Number(v.seed),habitat:v.habitat,scale:Number(v.size),
  ...launchFeatures(v.dyes, v.plans, undefined, v['field-organs']),controller:'genetic',spawnEyes:false,planFloorEnabled:!!v.floor},
  {intervene:audit});
try {
  console.log(JSON.stringify(await host.intervene(ticks),null,2));
} finally {
  await host.dispose();
}
