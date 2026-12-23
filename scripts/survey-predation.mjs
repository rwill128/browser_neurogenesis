#!/usr/bin/env node
// Parallel Chrome survey. Count every meal, including a predator's last one.
// Each contact is a fresh fang attempt on another body, including zero work.
// fed counts transfers, including repeated draws while lodged. pressureCost
// covers attacks on others. self counts wounds from both fangs and thorns.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { CURRENT_RULES, browserScales } from '../sim-server/public/observatory/dimensions.mjs';
// --travel tracks live visits to fixed habitat banks. Count trips, even if
// the same animal makes several. The origin is the last bank actually
// visited by this body. Only a visit to deep water starts a trip, and the
// next bank visit ends it. Record prey income at entry, before transit.
// --follow ID starts a lifetime record at the first live sample, even
// for future offspring. --block withholds only that body's jet/swimmer
// recoil and wakes. Run each comparison in its own disposable world.
const { values } = parseArgs({options:{travel:{type:'boolean',default:false},
  follow:{type:'string'},block:{type:'boolean',default:false},...Object.fromEntries(Object.entries({
  seed:'1321', scale:'4', habitat:'archipelago', ticks:'18000', interval:'3000', rules:String(CURRENT_RULES)
}).map(([k,v])=>[k,{type:'string',default:v}]))}});
const { habitat } = values;
const follow = values.follow === undefined ? null : Number(values.follow);
if (values.block && follow === null || follow !== null &&
    (!values.follow.trim() || !Number.isSafeInteger(follow) || follow < 0)) throw Error('Specify a valid --follow ID.');
const [seed,scale,ticks,interval,rules] = ['seed','scale','ticks','interval','rules'].map(k=>Number(values[k]));
if (!Number.isSafeInteger(seed) || seed<0 || seed>0xffffffff || !browserScales(habitat).includes(scale) ||
    ![ticks,interval,rules].every(x=>Number.isSafeInteger(x)&&x>0) || rules<177 || rules>CURRENT_RULES)
  throw Error('Invalid survey settings.');
const opts = { seed, scale, habitat, rules, controller:'adaptive' };
const host = await startChrome(opts, {
  async intervene(w, {steps,travel,follow,block}) {
    if (!w.huntSurvey) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Three workers required.');
      w.huntSurvey = { earned:[0,0,0], losses:new Map() };
      if (follow !== null) {
        const { TRIAL } = await import('./full-sim/js/classes/trialControl.mjs');
        const { wrapDelta } = await import('./full-sim/js/engine/topology.mjs');
        const r = w.huntSurvey.subject = {id:follow, block, firstImpulse:null, firstWithheld:null, pushes:0, withheld:0,
          start:null, last:null, dx:0, dy:0, path:0, prey:{}, births:[]};
        const intake = b => ({light:b.energyGainedFromPhotosynthesis, food:b.energyGainedFromEating,
          prey:b.energyGainedFromPredation, motorCost:b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes});
        w.state.spatialGrid.observeRecoil = b => {
          if (b.id === follow) { r.firstImpulse ??= w.tick; r.pushes++; }
        };
        w.huntSurvey.watch = () => {
          const b = w.living.get(follow);
          if (!b) return;
          const {x,y} = b.getAveragePosition();
          if (!r.start) {
            r.start = {tick:w.tick, x,y, energy:b.creatureEnergy, parent:b.parentBodyId,
              jets:b.numJetNodes, swimmers:b.numSwimmerNodes};
            if (block) b[TRIAL] = {block(){ r.firstWithheld ??= w.tick; r.withheld++; }};
          } else {
            const dx = wrapDelta(x-r.last.x,w.width), dy = wrapDelta(y-r.last.y,w.height);
            r.path += Math.hypot(dx,dy);
            r.dx += dx;
            r.dy += dy;
          }
          r.last = {tick:w.tick, x,y, displacement:Math.hypot(r.dx,r.dy), ...intake(b)};
        };
        w.huntSurvey.watch();
      }
    }
    if (travel && !w.huntSurvey.track) {
      if (!w.referenceBanks) throw Error('Travel needs a habitat with reference banks.');
      const { DEEP_WATER } = await import('./full-sim/js/engine/deepPassage.mjs');
      const edge = Math.fround(DEEP_WATER), f = w.fluid;
      const locations = new WeakMap();
      const counts = () => ({entries:0, returns:0, crossings:0});
      const report = { banks:w.referenceBanks.count, all:counts(), afterPrey:counts(), firstCrossing:null };
      w.huntSurvey.travel = report;
      w.huntSurvey.track = () => {
        for (const body of w.population) {
          const {x,y} = body.getAveragePosition();
          const bank = w.referenceBanks.bankAt(x,y);
          const last = locations.get(body);
          if (bank) {
            if (!last) {
              locations.set(body,{bank, entry:null});
              continue;
            }
            if (last.entry !== null) {
              const event = last.bank === bank ? 'returns' : 'crossings';
              report.all[event]++;
              if (last.prey > 0) report.afterPrey[event]++;
              if (last.bank !== bank && !report.firstCrossing)
                report.firstCrossing = {id:body.id, from:last.bank, to:bank,
                  entry:last.entry, arrival:w.tick, priorPrey:last.prey};
              last.entry = null;
            }
            last.bank = bank;
          } else if (last && last.entry === null &&
              w.state.depthField[f.IX(Math.floor(x/f.scaleX), Math.floor(y/f.scaleY))] >= edge) {
            last.entry = w.tick;
            last.prey = body.energyGainedFromPredation;
            report.all.entries++;
            if (last.prey > 0) report.afterPrey.entries++;
          }
        }
      };
      w.huntSurvey.track();
    }
    const { earned, losses, track, watch, subject } = w.huntSurvey;
    const grid = w.state.spatialGrid, attacks = new Set(), meals = new Map(), pairs = new Set();
    const s = { contacts:0, loads:0, opened:0, fed:0, prey:0, potential:0, self:0, pressureCost:0, catches:0,
      held:0, heldPrey:0, closeKin:0, births:0, preyParent:0, primaryParent:0 };
    grid.observeLoad = (a,b,p,q,t,l,x,y,paid)=>{
      s.contacts++; attacks.add(a.id);
      if (!l) return;
      s.loads++;
      s.pressureCost+=l.driveCost??0;
      if (l.cutWork>0) s.opened++;
    };
    grid.observeStrike = (a,b,p,q,paid,x,y,potential)=>{s.potential+=potential;};
    grid.observeSelfStrike = (a,p,q,t,l,x,y,lost)=>{s.self+=lost;};
    grid.observeEmbedding = ()=>{s.catches++;};
    grid.observeEmbeddedMeal = (a,b,p,q,n)=>{s.heldPrey+=n;};
    grid.observeEmbeddedPull = ()=>{s.held++;};
    grid.observeExchange = (a,b,n)=>{
      s.fed++; s.prey+=n;
      if (a.id === follow) {
        const victim = subject.prey[b.id] ??= {first:w.tick, transfers:0, energy:0};
        victim.last = w.tick;
        victim.transfers++;
        victim.energy += n;
      }
      const parents = b => [b.parentBodyId,b.pollenParentId].filter(id=>Number.isSafeInteger(id)&&id>=0);
      const bp=parents(b);
      if (bp.includes(a.id) || parents(a).some(id=>id===b.id||bp.includes(id))) s.closeKin+=n;
      meals.set(a.id,(meals.get(a.id)??0)+n);
      pairs.add(a.id+'/'+b.id);
      losses.set(b.id,(losses.get(b.id)??0)+n);
    };
    const primary = b => b.energyGainedFromPredation > b.energyGainedFromEating + b.energyGainedFromPhotosynthesis;
    const start=w.tick;
    for(let i=0;i<steps;i++){
      const births=w.births;
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver) throw Error('WebGPU lost.');
      track?.();
      watch?.();
      if (w.births!==births) for(const b of w.population) if(b.observation.tick===w.tick){
        s.births++;
        const parent = w.living.get(b.parentBodyId);
        if (parent?.id === follow) subject.births.push({child:b.id,...subject.last});
        if (parent?.energyGainedFromPredation>0) s.preyParent++;
        if (parent && primary(parent)) s.primaryParent++;
      }
    }
    const { photosynthesis, eating, predation } = w.state.globalEnergyGains;
    const gross=[photosynthesis,eating,predation];
    const live = { n:w.population.length, armed:0, used:0, majority:0, netMajority:0, noLeaves:0 };
    let best=null;
    for(const b of w.population){
      gross[0]+=b.energyGainedFromPhotosynthesis;
      gross[1]+=b.energyGainedFromEating;
      gross[2]+=b.energyGainedFromPredation;
      if(b.massPoints.some(p=>p.nodeType===0 && !p.thorn)) live.armed++;
      if(b.energyGainedFromPredation>0) live.used++;
      if(primary(b)){
        live.majority++;
        if(!b.massPoints.some(p=>p.nodeType===2)) live.noLeaves++;
        if(b.energyGainedFromPredation-(losses.get(b.id)??0)>b.energyGainedFromEating+b.energyGainedFromPhotosynthesis) live.netMajority++;
      }
      const n=meals.get(b.id);
      if(n>(best?.received??0)) best={id:b.id,received:n,lost:losses.get(b.id)??0,
        born:b.observation.tick,offspring:b.observation.offspring,majority:primary(b)};
    }
    const intake=gross.map((v,i)=>v-earned[i]);
    if(Math.abs(s.prey-intake[2])>1e-7*Math.max(1,s.prey)) throw Error('Unmatched prey intake');
    w.huntSurvey.earned=gross;
    for(const id of losses.keys()) if(!w.living.has(id)) losses.delete(id);
    if (subject?.block && subject.pushes) throw Error('Blocked motor delivered recoil');
    return {start,tick:w.tick,live,intake,...s,subject,travelToDate:w.huntSurvey.travel,attackers:attacks.size,feeders:meals.size,pairs:pairs.size,best};
  }
});
try {
  for(let from=0;from<ticks;from+=interval) {
    const row=await host.intervene({steps:Math.min(ticks-from,interval),travel:values.travel,follow,block:values.block});
    console.log(JSON.stringify({...opts,...row}));
  }
} finally {await host.dispose();}
