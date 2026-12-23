#!/usr/bin/env node
// Natural histories only. Every animal in a full WebGPU Tidelands world,
// starting at birth. No releases, breeding filters, or motor interventions.
// Send progress and cumulative summaries to stdout, optional histories to
// --records FILE. Count animals once per cohort. Bank trips count repeats.
// A strict round trip requires 30 consecutive shelf samples, then 30
// consecutive deep ones, then 30 consecutive shelf samples. A return can
// start offshore and can include short excursions. No minimum travel.
// Mask bits 1, 2 and 4 identify swimmers, jets and muscle tissue
// (contractile springs or flexors). These are not exclusive groups.
import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { startChrome } from './webgpu-world.mjs';
import { CURRENT_RULES, browserScales } from '../sim-server/public/observatory/dimensions.mjs';

const { values } = parseArgs({ options: {
  records: { type: 'string' },
  ...Object.fromEntries(Object.entries({ seed:1321, scale:4, rules:CURRENT_RULES, ticks:18000, interval:3000 })
    .map(([key,n]) => [key,{ type:'string', default:String(n) }]))
} });
const [seed,scale,rules,ticks,interval] = ['seed','scale','rules','ticks','interval'].map(k=>Number(values[k]));
const opts = { seed, scale, rules, habitat:'tidelands', controller:'adaptive' };
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || !browserScales(opts.habitat).includes(scale) ||
    ![rules,ticks,interval].every(n=>Number.isSafeInteger(n) && n>0) || rules<196 || rules>CURRENT_RULES)
  throw Error('Invalid world or survey range.');

const host = await startChrome(opts, {
  async intervene(w, steps) {
    if (!w.depthSurvey) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      const { DEEP_WATER } = await import('./full-sim/js/engine/deepPassage.mjs');
      const { groundAt } = await import('./full-sim/js/engine/land.mjs');
      const { motionPhenotype } = await import('./full-sim/js/classes/geneticMotion.mjs');
      const { wrapDelta } = await import('./full-sim/js/engine/topology.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Three workers required.');
      const records = new Map(), f = w.fluid, banks = w.referenceBanks;
      const deep = Math.fround(DEEP_WATER), shelf = Math.fround(.47), dwell = 30;
      const founders = w.population.length;
      function sample() {
        for (const b of w.population) {
          const {x,y} = b.getAveragePosition();
          const depth = w.state.depthField[f.IX(Math.floor(x/f.scaleX),Math.floor(y/f.scaleY))];
          if (!(depth>=0 && depth<=1) || !Number.isFinite(x+y+b.creatureEnergy)) throw Error('Nonfinite survey sample.');
          const bank = banks.bankAt(x,y), offshore = depth>=deep;
          // Distinguish water from dry terrain, which also has zero depth.
          const shallow = depth<=shelf && groundAt(f,x,y)<.5;
          const mask = (b.numSwimmerNodes ? 1 : 0) | (b.numJetNodes ? 2 : 0) |
            (b.muscles?.length || b.bends?.some(j=>j.flexor) ? 4 : 0);
          const jet = b.energyCostFromJetNodes, swim = b.energyCostFromSwimmerNodes;
          const muscle = (b.energyCostFromMuscleWork??0) + (b.energyCostFromMuscleTension??0);
          const tick = w.tick;
          function reading() {
            return {tick,x,y,depth,bank,mask,jet,swim,muscle,energy:b.creatureEnergy,
              prey:b.energyGainedFromPredation,food:b.energyGainedFromEating,light:b.energyGainedFromPhotosynthesis,
              cells:b.massPoints.length, ...(b.depthSense && {sense:{...b.depthSense}})};
          }
          let r = records.get(b.id);
          if (!r) {
            if (b.observation.tick!==tick) throw Error('Missed birth or reused ID.');
            const { depthDrive, trendDrive, trendTurn, gradientDrive, gradientTurn, depthMemory } = motionPhenotype(b.motionGene);
            records.set(b.id,r={
              id:b.id, born:tick, generation:b.generation, parent:b.parentBodyId, donor:b.pollenParentId??null,
              release:b.observation.journey?.[0], pollination:b.observation.journey?.[3], birth:reading(),
              traits:{depthDrive,trendDrive,trendTurn,gradientDrive,gradientTurn,depthMemory},
              ever:0, deepMask:0, deepTicks:0, deepRun:0, shallowRun:0, lastShelf:null, bank:0,
              visits:[], trips:[], last:tick
            });
          } else if (r.last!==tick-1) throw Error('Discontinuous life history.');
          r.last = tick;
          r.ever |= mask;
          r.shallowRun = shallow ? r.shallowRun+1 : 0;
          r.deepRun = offshore ? r.deepRun+1 : 0;
          if (r.shallowRun>=dwell) r.lastShelf = tick;
          let visit = r.visits.at(-1);
          if (offshore) {
            r.deepTicks++;
            r.deepMask |= mask;
            if (!visit || visit.return) {
              visit = {entry:reading(),fromShelf:r.lastShelf,deepTicks:0,longest:0,mask:0};
              r.visits.push(visit);
            }
            visit.deepTicks++;
            visit.mask |= mask;
            visit.longest = Math.max(visit.longest,r.deepRun);
          }
          if (visit && !visit.return && shallow) {
            visit.firstShallow ??= tick;
            if (r.shallowRun===dwell) {
              visit.return = reading();
              visit.distance = Math.hypot(wrapDelta(x-visit.entry.x,w.width),wrapDelta(y-visit.entry.y,w.height));
            }
          }
          // Preserve the existing passage survey's independent definition.
          // A major resource patch need not currently be shallow water.
          const trip = r.trips.at(-1);
          if (bank) {
            if (trip && !trip.arrival) trip.arrival = reading();
            r.bank = bank;
          } else if (offshore && r.bank) {
            if (!trip || trip.arrival) r.trips.push({from:r.bank, entry:reading(),mask});
            else trip.mask |= mask;
          }
        }
      }
      w.depthSurvey = {records,founders,sample};
      sample();
    }
    const {records,founders,sample} = w.depthSurvey;
    for (let i=0;i<steps;i++) {
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('WebGPU lost.');
      sample();
    }
    if (records.size!==founders+w.births || records.size-w.population.length!==w.deaths)
      throw Error('Unreconciled census.');
    return { tick:w.tick, rules:w.rules, births:w.births, deaths:w.deaths, living:w.population.length,
      banks:w.referenceBanks.count, histories:[...records.values()] };
  }
});

// Credit only admitted offspring. A delayed sprout counts as post-return
// reproduction only if the parent's pollination or donor's grain release
// itself followed the return. Count a child once even under selfing.
function summarize(histories,tick) {
  const children = new Map(histories.map(r=>[r.id,[]]));
  for (const c of histories) if (c.born>0) {
    const parents = new Set([c.parent,c.donor]);
    parents.delete(null);
    for (const id of parents) {
      const at = c.donor===null ? c.born : id===c.parent ? c.pollination : c.release;
      children.get(id).push({id:c.id, born:c.born, at, direct:c.donor===null});
    }
  }
  const result = {};
  for (const [name,rows] of [
    ['founders', histories.filter(x=>!x.born)],
    ['descendants', histories.filter(x=>x.born)],
  ]) {
    const crossings = rows.flatMap(r=>r.trips.filter(t=>t.arrival && t.from!==t.arrival.bank)
      .map(t=>({id:r.id, from:t.from, to:t.arrival.bank, entry:t.entry.tick, arrival:t.arrival.tick,
        mask:t.mask, last:r.last, postBirths:children.get(r.id).filter(c=>c.at>t.arrival.tick)})));
    const summary = result[name] = {n:rows.length, living:rows.filter(r=>r.last===tick).length,
      maxGeneration:rows.reduce((m,r)=>Math.max(m,r.generation),0),
      seedBirths:rows.filter(r=>r.donor!==null).length,
      bankEntries:rows.reduce((n,r)=>n+r.trips.length,0),
      sameBank:rows.reduce((n,r)=>n+r.trips.filter(t=>t.arrival?.bank===t.from).length,0),
      crossings};
    // The age-1200 denominator uses admission anatomy. The excursion
    // denominator uses anatomy at any deep sample during that visit.
    for (const [kind,bits] of Object.entries({all:0,motor:7,swimmer:1,jet:2,muscle:4})) {
      const has = mask=>!bits || (mask&bits)!==0;
      const born = rows.filter(r=>has(r.birth.mask));
      const eligible = born.filter(r=>r.born+1200<=tick);
      const records = rows.map(r=>({r,visits:r.visits.filter(v=>has(v.mask))})).filter(p=>p.visits.length);
      const returned = records.filter(p=>p.visits[0].return);
      const first = p=>p.visits[0].return.tick;
      const follow = returned.filter(p=>first(p)+600<=tick);
      const after = p=>children.get(p.r.id).filter(c=>c.at>first(p) && c.born<=first(p)+600);
      // Include work on the approaches. Spending does not measure
      // displacement caused by the actuator, even on an active trip.
      const spent = ({entry:a,return:b}) => has(
        (b.swim>a.swim ? 1 : 0) | (b.jet>a.jet ? 2 : 0) | (b.muscle>a.muscle ? 4 : 0));
      summary[kind] = {born:born.length,eligible1200:eligible.length,
        alive1200:eligible.filter(r=>r.last>=r.born+1200).length,
        deep1200:eligible.filter(r=>r.visits.some(v=>has(v.entry.mask)&&v.entry.tick<=r.born+1200)).length,
        parent1200:eligible.filter(r=>children.get(r.id).some(c=>c.born<=r.born+1200)).length,
        ever:rows.filter(r=>has(r.ever)).length,deep:records.length,
        touchedShelf:records.filter(p=>p.visits[0].firstShallow).length,
        stayed:returned.length,retained:returned.filter(p=>has(p.visits[0].return.mask)).length,
        ...(bits && {spent:returned.filter(p=>spent(p.visits[0])).length}),
        roundTrips:records.filter(p=>p.visits.some(v=>v.fromShelf!==null && v.longest>=30 && v.return)).length,
        unresolvedAlive:records.filter(p=>!p.visits[0].return && p.r.last===tick).length,
        follow600:follow.length,alive600:follow.filter(p=>p.r.last>=first(p)+600).length,
        parent600:follow.filter(p=>after(p).length).length,
        direct600:follow.filter(p=>after(p).some(c=>c.direct)).length,
        parentAfter:returned.filter(p=>children.get(p.r.id).some(c=>c.at>first(p))).length};
    }
  }
  return result;
}

try {
  const start = performance.now();
  for (let i=0;i<ticks;i+=interval) {
    const {histories,...stats} = await host.intervene(Math.min(interval,ticks-i));
    const result = {...opts,...stats,seconds:(performance.now()-start)/1000,...summarize(histories,stats.tick)};
    if (stats.tick===ticks && values.records)
      await writeFile(values.records,JSON.stringify({result,histories})+'\n',{flag:'wx'});
    console.log(JSON.stringify(result));
  }
} finally { await host.dispose(); }
