#!/usr/bin/env node
// Replay one blow with only its direct structural damage omitted. The
// weapon still strikes the same spot, spends energy, wears armor, pushes
// the body and delivers venom. A later hit can still break the link.
import { parseArgs } from 'node:util';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { LINK_RULES } from '../sim-server/public/full-sim/js/engine/linkTissue.mjs';
import { CURRENT_RULES, headlessScales } from '../sim-server/public/observatory/dimensions.mjs';

const { values } = parseArgs({ options: {
  seed:{type:'string',default:'502223776'}, scale:{type:'string',default:'4'},
  ticks:{type:'string',default:'1200'}, rules:{type:'string',default:String(CURRENT_RULES)},
  habitat:{type:'string',default:'tidelands'},
  events:{type:'boolean'}, follow:{type:'string'}, omit:{type:'string'},
}});
const { habitat, omit } = values;
const seed=+values.seed, scale=+values.scale, rules=+values.rules, ticks=+values.ticks;
const follow=values.follow===undefined ? undefined : +values.follow;
if (![seed,scale,rules,ticks].every(Number.isSafeInteger) || ticks<1 || rules<LINK_RULES ||
    rules>CURRENT_RULES || !headlessScales.includes(scale) ||
    !['tidelands','archipelago','basin'].includes(habitat) ||
    (follow!==undefined && !/^\d+$/.test(values.follow)) ||
    (omit!==undefined && !/^\d+(:\d+){4}$/.test(omit)))
  throw new Error('Use --seed N --scale N --ticks N [--events] [--follow ID] [--omit tick:attacker:weaponIndex:victim:linkIndex]');

const w=await createBasin({scale,seed,rules,habitat,controller:'adaptive',gpu:false});
try {
  const g=w.state.spatialGrid, lastDirect=new WeakMap();
  const counts=()=>({pairs:new Set(),contacts:0,armorWorn:0,penetrated:0,deepened:0,through:0,tears:0,shedCells:0});
  const groups={fang:counts(),thorn:counts(),self:counts()};
  const key=(a,p,b,s)=>[w.tick,a.id,a.massPoints.indexOf(p),b.id,b.springs.indexOf(s)].join(':');
  const record=data=>console.log(JSON.stringify({tick:w.tick,...data}));
  let omitted=0, totalTears=0, biteLoss=0, present=false;
  if (follow!==undefined) {
    const observe=g.observePartnerWound;
    g.observePartnerWound=(a,b,p,q,removed,credited,thorn)=>{
      observe?.(a,b,p,q,removed,credited,thorn);
      if (b.id===follow) biteLoss+=removed;
    };
  }
  if (omit) g.omitLinkCut=(a,p,b,s)=>{
    if (key(a,p,b,s)!==omit) return false;
    omitted++;
    return true;
  };
  // A later puncture at an endpoint supersedes the last direct wound.
  // observeJointWound fires just before observeLinkStrike on a direct hit.
  g.observeJointWound=(_b,_p,s)=>lastDirect.delete(s);
  g.observeLinkStrike=(a,p,b,s,tooth,load,coat,prior)=>{
    const id=key(a,p,b,s), weapon=tooth.thorn?'thorn':'fang';
    const group=a===b?'self':weapon, stats=groups[group];
    const fray=s.fray??0, wear=coat-(s.coat??coat);
    stats.pairs.add(a.id+':'+b.id);
    stats.contacts++;
    if (wear>0) stats.armorWorn++;
    if (load.cutWork>0) stats.penetrated++;
    if (fray>prior) {
      stats.deepened++;
      if (fray===1) stats.through++;
      lastDirect.set(s,{id,group});
    }
    if (values.events || follow===a.id || follow===b.id || id===omit)
      record({id,attacker:a.id,parent:a.parentBodyId,weapon,victim:b.id,link:[s.p1.policyOrigin,s.p2.policyOrigin],
        at:tooth.item.fraction,girth:s.girth,coat,wear,work:load.work,cutWork:load.cutWork,prior,fray});
  };
  g.observeSever=(b,{spring,removed,energyLost})=>{
    totalTears++;
    const last=lastDirect.get(spring);
    if (last) {
      groups[last.group].tears++;
      groups[last.group].shedCells+=removed.size;
    }
    if (values.events || follow===b.id || last)
      record({severed:[spring.p1.policyOrigin,spring.p2.policyOrigin],victim:b.id,lastDirect:last?.id,
        fray:spring.fray,lost:Array.from(removed,p=>p.nodeType),energyLost,cells:b.massPoints.length,links:b.springs.length});
  };
  const start=performance.now();
  for (let i=0;i<ticks;i++) {
    w.step();
    if (follow!==undefined) {
      const b=w.living.get(follow);
      if (!!b===present && w.tick%60!==0 && i!==ticks-1) continue;
      present=!!b;
      record({follow,parent:b?.parentBodyId,cells:b?.massPoints.length??0,links:b?.springs.length,energy:b?.creatureEnergy,
        broods:b?.reproductionEventsCompleted,light:b?.energyGainedFromPhotosynthesis,
        food:b?.energyGainedFromEating,prey:b?.energyGainedFromPredation,biteLoss,
        center:b?.massPoints.reduce((c,p)=>[c[0]+p.pos.x/b.massPoints.length,c[1]+p.pos.y/b.massPoints.length],[0,0])});
    }
  }
  // A single pair held together can account for hundreds of contacts.
  for (const stats of Object.values(groups)) stats.pairs=stats.pairs.size;
  record({seed,scale,rules,habitat,omit,omitted,groups,totalTears,
    alive:w.population.length,births:w.births,deaths:w.deaths,
    physicsDeaths:w.state.instabilityTelemetry?.totalPhysicsRemoved,ms:(performance.now()-start)/ticks});
  if (omit && omitted!==1) throw new Error('The requested strike did not occur exactly once.');
} finally {w.dispose();}
