#!/usr/bin/env node
// Find and replay approaches in ordinary WebGPU worlds. Change only the
// named animal's signal or its income from one victim. All tissues can bite.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { preyModes } from '../sim-server/public/observatory/preyTrial.mjs';
import { PREY_SENSE_RULES } from '../sim-server/public/full-sim/js/classes/motionGene.mjs';
const {values:v} = parseArgs({options:{'no-floors':{type:'boolean'},...Object.fromEntries(
  ['rules','seed','resume','ticks','id','target','at','mode'].map(k=>[k,{type:'string'}]))}});
const rules = Number(v.rules ?? PREY_SENSE_RULES);
const mode = v.mode ?? 'survey';
const ticks = Number(v.ticks ?? 600), id = Number(v.id), target = Number(v.target), seed = Number(v.seed ?? 1321);
if (!['survey','forfeit',...preyModes].includes(mode) || !Number.isSafeInteger(ticks) || ticks<1 ||
    !Number.isSafeInteger(rules) || rules<PREY_SENSE_RULES || (v.resume && (v.seed || v.rules || v['no-floors'])) || !Number.isSafeInteger(seed) || seed<0 ||
    (mode!=='survey' && (![id,target].every(i=>Number.isSafeInteger(i)&&i>=0) || id===target)) ||
    (mode==='survey' && (v.at || v.id || v.target)))
  throw Error('Use --seed N [--rules N] or --resume FILE [--ticks N] [--mode normal|off|no-jaw|no-thrust|no-turn|no-intercept|no-draw|no-memory|forfeit --id N --target N --at TICK]');

const host = await startChrome({resume:v.resume,seed,...(v['no-floors'] && {planFloorEnabled:false}),controller:'adaptive',scale:4,habitat:'tidelands',rules},{
  async intervene(w,{mode,id,target,at,end}) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    const { wrapDelta } = await import('./full-sim/js/engine/topology.mjs');
    const { kinReason } = await import('./full-sim/js/engine/kinRecognition.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Workers unavailable');
    const grid=w.state.spatialGrid, survey=mode==='survey', tracks=new WeakMap(), events=[];
    const dx=x=>wrapDelta(x,w.width), dy=y=>wrapDelta(y,w.height);
    const spend=b=>b.energyCostFromSwimmerNodes+b.energyCostFromJetNodes+(b.energyCostFromFootNodes??0);
    const first=w.tick;
    const trial=survey ? null : (await import('./observatory/preyTrial.mjs')).preyTrial(w,id,target,mode==='forfeit'?'normal':mode,at);
    const children=[], forfeited=[];
    if (mode==='forfeit') {
      if (grid.forfeitFangMeal) throw Error('Meal control already installed');
      grid.forfeitFangMeal=(b,v,f,q,n)=>{
        if (w.tick<=at || b.id!==id || v.id!==target) return false;
        forfeited.push({tick:w.tick,energy:n});
        return true;
      };
    }
    const record=grid.observeExchange;
    grid.watchPrey=(b,f,v,q,vector)=>{
      if (!v) { tracks.delete(b); return; }
      if (!survey && b.id!==id) return;
      const c=b.getAveragePosition();
      let r=tracks.get(b);
      if (!r || v!==r.v || w.tick-r.last>12 || r.cells!==b.massPoints.length) {
        r={v,first:w.tick,cells:b.massPoints.length,x:c.x,y:c.y,fx:f.pos.x,fy:f.pos.y,
          dx:vector.dx,dy:vector.dy,range:Math.hypot(vector.dx,vector.dy),spent:spend(b),
          firstFang:f,firstCell:q,commands:0,toward:0};
        tracks.set(b,r);
      }
      r.last=w.tick;
      r.commands++;
      if (vector.x*vector.dx+vector.y*vector.dy>0) r.toward++;
    };
    const aim=[];
    grid.observePursuit=(b,cue,plan)=>{
      const r=tracks.get(b);
      if (r && r.v===cue.owner) {
        if (r.firstFang===cue.fang) {
          r.error0 ??= plan.error;
          r.error=plan.error;
        }
        if (cue.preferred) r.preferred=(r.preferred??0)+1;
      }
      if (!survey && b.id===id && w.tick>at)
        aim.push([w.tick,cue.owner.id,b.massPoints.indexOf(cue.fang),plan.error,plan.turn]);
    };
    const seen=new Set();
    grid.observeExchange=(b,v,n,f,q)=>{
      if (!(n>0) || b===v || w.tick<=at || (!survey && b.id!==id)) return;
      const key=b.id+'-'+v.id;
      record?.(b,v,n);
      const r=tracks.get(b);
      if (seen.has(key)) return;
      seen.add(key);
      if (!r || r.v!==v || w.tick-r.last>12 || r.commands<2 || !(r.range>0)) return;
      const c=b.getAveragePosition();
      const moved=(dx(c.x-r.x)*r.dx+dy(c.y-r.y)*r.dy)/r.range;
      events.push({id:b.id,target:v.id,kin:kinReason(b,v)??null,generation:b.generation,
        start:r.first,tick:w.tick,x:r.x,y:r.y,range:r.range,moved,energy:n,
        error0:r.error0,error:r.error,preferred:r.preferred,
        motorCost:spend(b)-r.spent,commands:r.commands,toward:r.toward,
        sameFang:r.firstFang===f,sameCell:r.firstCell===q});
    };
    const path=[];
    let known;
    while(w.tick<end) {
      if(!survey && w.tick>=at && (w.tick-at)%10===0) {
        const b=w.living.get(id),v=w.living.get(target);
        if (w.tick===at && !(b && v)) throw Error('Both subjects must be alive when the control starts');
        known ??= new Set(w.population.map(b=>b.id));
        const p=b?.getAveragePosition(),q=v?.getAveragePosition();
        path.push([w.tick,p?.x,p?.y,q?.x,q?.y,b && spend(b)]);
      }
      const births=w.births;
      w.step();
      if (known && births!==w.births) for (const b of w.population) {
        if (known.has(b.id)) continue;
        known.add(b.id);
        if (b.parentBodyId===id || b.pollenParentId===id) children.push({tick:w.tick,id:b.id});
      }
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost WebGPU');
    }
    return {seed:w.seed,rules:w.rules,first,end,mode,physics:w.state.instabilityTelemetry.totalPhysicsRemoved,
      ...(survey ? {} : {id,target,at,path,aim,...trial,forfeited,children,alive:w.living.has(id)}),events};
  },
});
try {
  const at=Number(v.at??host.tick);
  if (!Number.isSafeInteger(at)||at<host.tick||host.rules<PREY_SENSE_RULES) throw Error('Invalid prey trial start');
  const result=await host.intervene({mode,id,target,at,end:at+ticks});
  console.log(JSON.stringify(result));
} finally { await host.dispose(); }
