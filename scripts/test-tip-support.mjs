// node scripts/test-tip-support.mjs SAVE.ngz OFFER_TICKS TOTAL_TICKS FRESH_DIR [ID]
// Offer one opportunity per opening individual. Never save a treated world.
// With an ID, test only that individual on the final offer tick (film follow-up).
import {startChrome} from './webgpu-world.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function testSupport(w,{offer,ticks,mode,only,parallel=true}) {
  if (!Number.isSafeInteger(offer) || !Number.isSafeInteger(ticks) || offer<1 || ticks<offer)
    throw Error('Expected an offer window inside the observation');
  const base=parallel?'./':'../sim-server/public/';
  const {closingSpan}=await import(base+'full-sim/js/engine/closingSpan.mjs');
  const {finishSupport}=await import(base+'full-sim/js/engine/tipSupport.mjs');
  const {limbFunction}=await import(base+'observatory/limbFunction.mjs');
  const {seedState}=await import(base+'observatory/seed-state.mjs');
  const {lastCellMeal}=await import(base+'full-sim/js/classes/uptake.mjs');
  const from=w.tick,end=from+offer,grid=w.state.spatialGrid;
  if(only!==undefined && (!Number.isSafeInteger(only) || !w.living.has(only)))
    throw Error('Choose a living individual at the opening');
  if(grid.observeBranchLoss || grid.observeMature)throw Error('A growth observer is already active');
  finishSupport(w,[],mode);
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const cohort=only===undefined?w.population:[w.living.get(only)];
  const opening=new Map(cohort.map(b=>[b.id,{
    id:b.id,age:b.absoluteAgeTicks,size:b.massPoints.length,energy:b.creatureEnergy,
    offers:0,ready:null,losses:[],children:[],death:null,
  }]));
  const queue=[],tracked=new Map(),later=new Map(),checks={},finals={};
  const count=(o,k)=>{o[k]=(o[k]??0)+1};
  function offerTip(body,active,config,reefs){
    const record=opening.get(body.id);
    if(!record || record.ready || w.tick>end || (only!==undefined && w.tick!==end) || active.rods.length!==1)return;
    record.offers++;
    const report={},reach=9;
    const span=closingSpan(body,active,reach,config,reefs,report);
    count(checks,report.code);
    if(span)queue.push({body,active,span,reach});
  }
  function note({body},code,span,price,edge) {
    count(finals,code);
    if(!span)return;
    const row=opening.get(body.id);
    if(row.ready)throw Error('Second connection attempted');
    const {p2:tip,p1:target,root,length}=span;
    row.ready={tick:w.tick,price,length,origin:tip.policyOrigin,role:tip.nodeType,
      root:root.policyOrigin,target:target.policyOrigin,
      tipGone:null,rootGone:null,targetGone:null,edgeGone:null,
      held:0,sent:0,received:0,washed:0,washedBy:0};
    tracked.set(body,{body,tip,target,root,edge,row,
      activity:limbFunction(w,body,new Set([tip]))});
  }
  function cut(body,removed,expired,energy){
    const row=opening.get(body.id);
    if(!row)return;
    const t=tracked.get(body);
    const i=t?[...removed].indexOf(t.tip):-1;
    row.losses.push({tick:w.tick,expired,shed:removed.size-expired,energy,
      tip:i<0?null:i<expired?'expired':'shed'});
  }
  function link(body,p,row,first){
    const t=tracked.get(body);
    if(t?.tip!==p)return;
    const r=t.row.ready,flow=first?row.flow:-row.flow;
    r.held++;
    r.sent+=Math.max(0,flow);r.received+=Math.max(0,-flow);
    r.washed+=first?row.scrubB:row.scrubA;
    r.washedBy+=first?row.scrubA:row.scrubB;
  }
  let next=w.state.nextSoftBodyId;
  const t0=performance.now();
  const trace=[],contacts=[],wounds=[],meals=[];
  const priorWound=grid.observePartnerWound;
  if(only!==undefined)grid.observePartnerWound=(a,b,p,q,removed,credited,thorn)=>{
    priorWound?.(a,b,p,q,removed,credited,thorn);
    if(a.id!==only && b.id!==only)return;
    const first=a.id===only;
    wounds.push({tick:w.tick,partner:first?b.id:a.id,attacked:first,thorn,
      tip:tracked.get(first?a:b)?.tip===(first?p:q),removed,credited});
  };
  Object.defineProperties(grid,{
    observeMature:{value:offerTip,configurable:true},
    observeBranchLoss:{value:cut,configurable:true},
  });
  try{
    for(let i=0;i<ticks;i++){
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('WebGPU lost');
      }
      for(const {a,p,b,q,row} of w.state.claspPass.links){
        link(a,p,row,true);
        link(b,q,row,false);
        if(only!==undefined && (a.id===only || b.id===only)){
          const first=a.id===only, point=first?p:q, partner=first?q:p;
          contacts.push({tick:w.tick,partner:first?b.id:a.id,site:point.policyOrigin,
            other:partner.policyOrigin,tip:tracked.get(first?a:b)?.tip===point,
            age:row.age,flow:first?row.flow:-row.flow,tension:row.tension,
            washed:first?row.scrubB:row.scrubA,receivedWash:first?row.scrubA:row.scrubB});
        }
      }
      for(const t of tracked.values()){
        const {body,tip,target,root,edge,row}=t;
        t.activity.sample(w);
        t.afterLoss?.sample(w);
        if(only!==undefined && tip.intakeLastTick>0){
          const meal=lastCellMeal(tip);
          if(meal?.tick===w.tick)meals.push({tick:w.tick,amount:tip.intakeLastTick,prey:meal.prey});
        }
        if(w.living.get(row.id)===body){
          if(tip.detached)row.ready.tipGone??=w.tick;
          if(root.detached)row.ready.rootGone??=w.tick;
          if(root.detached && !tip.detached && !t.afterLoss)
            t.afterLoss=limbFunction(w,body,new Set([tip]));
          if(target.detached)row.ready.targetGone??=w.tick;
          if(edge && !body.springs.includes(edge))row.ready.edgeGone??=w.tick;
        }
      }
      for(const row of opening.values())
        if(row.death===null && !w.living.has(row.id))row.death=w.tick;
      while(next<w.state.nextSoftBodyId){
        const b=w.living.get(next++);
        if(!b)throw Error('Missing birth');
        const j=b.observation.journey;
        const parents=new Set([b.parentBodyId,b.pollenParentId]);
        for(const id of parents){
          const child=later.get(id);
          if(child)child.offspring.push(b.id);
          const row=opening.get(id);
          if(!row)continue;
          if(!later.has(b.id))later.set(b.id,{id:b.id,born:w.tick,release:j?.[0]??null,
            fertilized:j?.[3]??null,offspring:[]});
          row.children.push(later.get(b.id));
        }
      }
      if(queue.length)finishSupport(w,queue,mode,note);
      if(only!==undefined && w.tick>=end){
        const t=tracked.get(cohort[0]);
        if(!t)throw Error('The chosen tip had no opportunity on the selected tick');
        const {body,tip,target,root,edge}=t;
        if(w.living.has(only)){
          const site=p=>p.detached?null:[p.pos.x,p.pos.y];
          trace.push({tick:w.tick,tip:site(tip),root:site(root),target:site(target),
            edge:!!edge && body.springs.includes(edge),cells:body.massPoints.length,
            energy:body.creatureEnergy,capacity:body.currentMaxEnergy});
        }
      }
    }
  }finally{
    delete grid.observeMature;
    delete grid.observeBranchLoss;
    if(only!==undefined){
      if(priorWound)grid.observePartnerWound=priorWound;
      else delete grid.observePartnerWound;
    }
  }
  for(const {activity,afterLoss,row} of tracked.values()){
    row.ready.activity=activity.summary();
    if(afterLoss)row.ready.afterLoss=afterLoss.summary();
  }
  for(const row of opening.values()){
    const b=w.living.get(row.id);
    row.final=b?{energy:b.creatureEnergy,size:b.massPoints.length}:null;
  }
  const pending=[];
  for(const m of w.dispersal.motes){
    if(m.kind!=='seed' || !m.journey)continue;
    const {parentBodyId:a,pollenParentId:b}=seedState(m);
    if(opening.has(a) || opening.has(b))
      pending.push({a,b,release:m.journey[0],fertilized:m.journey[3]});
  }
  return {seed:w.seed,scale:w.scale,rules:w.rules,mode,from,to:w.tick,end,
    living:w.population.length,births:w.births,deaths:w.deaths,checks,finals,pending,
    ...(only!==undefined?{only,trace,contacts,wounds,meals}:{}),opening:[...opening.values()],elapsed:performance.now()-t0};
}

async function main([resume,a,b,dir,pick,...extra]){
  const offer=Number(a),ticks=Number(b),only=pick===undefined?undefined:Number(pick);
  if(!resume || !dir || extra.length || ![ticks,offer].every(Number.isSafeInteger) || offer<1 || ticks<offer ||
    (pick!==undefined && (!/^\d+$/.test(pick) || !Number.isSafeInteger(only))))
    throw Error('Expected SAVE.ngz OFFER_TICKS TOTAL_TICKS FRESH_DIR [ID]');
  await mkdir(dir);
  let baseline;
  for(const mode of ['original','cost','support']){
    const h=await startChrome({resume},{intervene:testSupport});
    try{
      const r=await h.intervene({offer,ticks,mode,only});
      const ready=r.opening.filter(p=>p.ready).sort((a,b)=>a.ready.tick-b.ready.tick);
      const first=ready[0];
      const common=[r.seed,r.from,r.rules,r.opening.map(p=>[p.id,p.age,p.size,p.energy]),
        first && [first.id,first.ready.tick,first.ready.origin,first.ready.target,first.ready.price]];
      if(baseline)assert.deepEqual(common,baseline);
      else baseline=common;
      await writeFile(join(dir,mode+'.json'),JSON.stringify(r),{flag:'wx'});
      console.log(r.seed,mode,r.to,r.living,r.opening.length,ready.length,r.checks,r.finals,Math.round(r.elapsed));
    }finally{await h.dispose()}
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
