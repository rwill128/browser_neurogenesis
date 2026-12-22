// Run from the repository root. Select two one-based opening positions
// or exact policy origins. Follow the original physical objects thereafter.
// wash-recovery.mjs INPUT.ngz OUT TICKS PAYER SITE TARGET SITE [--age=N]
//   [--check=END.ngz] [natural noWash paid]
import {pathToFileURL} from 'node:url';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createReadStream,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createGunzip} from 'node:zlib';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';

export async function observeRecovery(w,{aId,from,bId,to,expectedAge,ticks,mode,prices}){
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Need parallel water');
  const {washLight}=await import('./observatory/washLight.mjs');
  const {washCosts}=await import('./observatory/washCosts.mjs');
  const {limbFunction}=await import('./observatory/limbFunction.mjs');
  const {tissueName}=await import('./observatory/tissues.mjs');
  const {dyeTarget,tissueActivity,feedingActivity,reactionStrength}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  const {JET_MIN_EFFORT,motorCapacity}=await import('./full-sim/js/classes/propulsion.mjs');
  const {motorFlow}=await import('./full-sim/js/classes/motorFlow.mjs');
  const {seed,tick:start}=w,grid=w.state.spatialGrid;
  function locate(body,address){
    const matches=typeof address==='number'?[body?.massPoints[address-1]]:
      body?.massPoints.filter(t=>t.policyOrigin===address);
    if(matches?.length!==1||!matches[0]||matches[0].detached)
      throw Error('Missing or ambiguous tissue '+address);
    return matches[0];
  }
  const a=w.living.get(aId),b=w.living.get(bId);
  const p=locate(a,from),q=locate(b,to);
  const fromSite=p.policyOrigin,toSite=q.policyOrigin,aRole=tissueName(p),bRole=tissueName(q);
  if(w.rules<166||a===b||!['Jet','Chloroplast'].includes(bRole)||!(p.cleaning>0&&q.dyeLoad>=.8)||
     grid.omitCleaning||grid.omitExchange)throw Error('Expected a cleaner and a dye-blocked chloroplast or jet in R166+');
  const exact=(x,u,y,v)=>x===a&&u===p&&y===b&&v===q;
  const either=(x,u,y,v)=>exact(x,u,y,v)||exact(y,v,x,u);
  const held=w.state.claspPass.links.find(l=>either(l.a,l.p,l.b,l.q));
  const age=held?.row.age??0;
  if(expectedAge!=null&&age!==expectedAge)throw Error('Wrong opening grip age');
  const color=dyeTarget(q.nodeType),resistance=b.chemistry[color],cleaning=p.cleaning;
  const priceAt=tick=>prices?.[tick-start-1]??0;
  const close=(x,y)=>Math.abs(x-y)<1e-8;
  const undo=[],frames=[],missed=[];
  let row,pending;
  function replace(obj,key,value){
    const old=Object.getOwnPropertyDescriptor(obj,key);
    Object.defineProperty(obj,key,{configurable:true,value});
    undo.push(()=>old?Object.defineProperty(obj,key,old):delete obj[key]);
  }
  function hook(key,value){replace(grid,key,value)}
  function watch(key,fn){
    const old=grid[key];
    hook(key,function(...args){fn(...args);return old?.apply(this,args)});
  }
  const surface=t=>({dye:t.dyeLoad??0,venom:t.venomLoad??0,toxin:t.toxinLoad??0,fouling:t.fouling??0,
    activity:tissueActivity(t),power:t.localPower??1,reserve:t.localReserve});
  const live=(x,t)=>w.living.get(x.id)===x&&!t.detached&&x.massPoints.includes(t);
  const pose=(x,t)=>live(x,t)?{...surface(t),slot:x.massPoints.indexOf(t)+1,energy:x.creatureEnergy,
    x:t.pos.x,y:t.pos.y,vx:t.prevPos.x,vy:t.prevPos.y}:null;
  const opening={a:aId,b:bId,aRole,bRole,age,fromSite,toSite,color,resistance,cleaning,
    payer:pose(a,p),target:pose(b,q),link:held?{...held.row}:null,
    maxRemoval:.02*cleaning*p.radius**2/q.radius**2};
  const limb=limbFunction(w,b,new Set([q]));
  try{
    const study=washCosts(w,aId,bId,hook,washLight);
    // Read actual sampled dye at entry to the subject update. No fresh sampling
    // occurs in this hook. A check using the local RGB is reported separately.
    const update=b.updateSelf;
    replace(b,'updateSelf',function(dt,f,...rest){
      if(live(b,q)){
        const k=f.IX(Math.floor(q.pos.x/f.scaleX),Math.floor(q.pos.y/f.scaleY));
        const rgb=[f.densityR[k],f.densityG[k],f.densityB[k]];
        const bind=3*reactionStrength(color,...rgb)*(1-resistance)*(1-resistance);
        const clear=.25+3*reactionStrength('Blue',...rgb);
        const prev=row.prior;
        const quote=Math.min(1,Math.max(0,prev+dt*(bind*(1-prev)-clear*prev)));
        row.fresh={...surface(q),rgb,bind,clear,atFloor:dt*(bind*.2-clear*.8),
          predicted:quote>1e-5?quote:0,delta:(q.dyeLoad??0)-prev};
      }
      const oldAge=q.ageTicks;
      const out=update.call(this,dt,f,...rest);
      if(row.fresh&&q.ageTicks>oldAge&&bRole==='Jet'){
        const flow=motorFlow(q),effort=q.currentExertionLevel??0,capacity=motorCapacity(b,q);
        row.jet={x:flow?.x??0,y:flow?.y??0,effort,capacity,aboveFloor:effort*capacity>JET_MIN_EFFORT};
      }
      return out;
    });
    const prior=grid.renewalTrial;
    hook('renewalTrial',{...prior,light(x,u,amount){
      if(x===b&&u===q){row.light=amount;row.feed=feedingActivity(q)}
      prior.light(x,u,amount);
    }});
    watch('observeLightLoss',(x,n)=>{if(x===b)row.overflow=n});
    watch('observeUnclasp',(link,x,u,y,v)=>{if(either(x,u,y,v))row.release=link.age});
    watch('omitCleaning',(x,y,u,v)=>{
      if(!either(x,u,y,v))return;
      if(pending||row.link)throw Error('More than one matched grip');
      pending={cell:p.localReserve,energy:a.creatureEnergy,base:a.energyCostFromBaseNodes};
      row.link={pre:surface(q),cost:0};
      // Only the outgoing stroke from this point. The opposite side still
      // acts on its opening activity, because q is unchanged until exchange.
      if(mode!=='natural')p.cleaning=0;
    });
    watch('observeSurfacePulse',(x,u,y,v,added,amount,venom,d,before,after)=>{
      if(!amount||v!==q||y!==b)return;
      if(!exact(x,u,y,v)){row.other={payer:x.id,cost:d.cost,amount};return}
      if(!pending||row.link.cost||mode!=='natural')throw Error('Unexpected selected payment');
      row.link.cost=d.cost;
      row.link.details={amount,venom,...d,before,after};
    });
    watch('omitExchange',(x,y,u,v)=>{
      if(!either(x,u,y,v))return;
      p.cleaning=cleaning;
      const l=row.link,price=priceAt(w.tick);
      if(mode==='paid'&&price>0){
        if(a.creatureEnergy>=price&&p.localReserve>=price){
          a.creatureEnergy-=price;p.localReserve-=price;a.energyCostFromBaseNodes+=price;l.cost=price;
        }else missed.push({tick:w.tick,price,why:'unaffordable'});
      }
      l.post=surface(q);
      const removed=['dye','venom','toxin','fouling'].reduce((sum,k)=>sum+l.pre[k]-l.post[k],0);
      if(!close(pending.cell-p.localReserve,l.cost)||!close(pending.energy-a.creatureEnergy,l.cost)||
        !close(a.energyCostFromBaseNodes-pending.base,l.cost)||!close(removed,l.details?.amount??0)||
        mode==='natural'&&!close(l.cost,2*q.radius*q.radius*removed))throw Error('Service mismatch at '+w.tick);
    });
    watch('observeClasp',(link,x,u,y,v)=>{
      if(!either(x,u,y,v))return;
      if(!pending||!row.link.post||!close(x===a?link.scrubB:link.scrubA,row.link.details?.amount??0))
        throw Error('Missing wash settlement');
      Object.assign(row.link,{age:link.age,owner:x.id,flow:x===a?link.flow:-link.flow,
        reverse:x===a?link.scrubA:link.scrubB,tension:link.tension});
      pending=null;
    });
    // Follow both parents even after death, plus descendants of the new
    // admissions. Keep earlier fertilizations distinguishable from new ones.
    const born=[],closing=[],kids=new Set([aId,bId]);
    let next=w.state.nextSoftBodyId;
    for(let n=1;n<=ticks;n++){
      row={tick:start+n,prior:q.dyeLoad??0};
      w.step();await w.fluid.settled();
      if(w.tick!==row.tick||pending||p.cleaning!==cleaning||!w.fluid.solver)throw Error('Step failed');
      study.sample();limb.sample(w);
      while(next<w.state.nextSoftBodyId){
        const c=w.living.get(next++);
        if(!c||c.observation.tick!==w.tick)throw Error('missing birth');
        const {parent,donor,journey}=c.observation;
        if(!kids.has(parent)&&!kids.has(donor))continue;
        kids.add(c.id);
        const sites=c.blueprintPoints.filter(t=>t.policyLocus===fromSite||t.policyLocus===toSite);
        born.push({tick:w.tick,id:c.id,parent,donor,release:journey?.[0],fertilized:journey?.[3],
          plan:c.blueprintPoints.length,sites:sites.map(p=>[p.policyLocus,tissueName(p),p.cleaning])});
      }
      row.payer=pose(a,p);row.target=pose(b,q);
      if(mode==='paid'&&priceAt(w.tick)>0&&!row.link)
        missed.push({tick:w.tick,price:priceAt(w.tick),why:'no grip'});
      if(n===1&&expectedAge===0&&row.link?.age!==1)throw Error('Missing first attachment');
      frames.push(row);
    }
    for(const id of kids){
      const x=w.living.get(id);
      if(x)closing.push([id,x.creatureEnergy,x.massPoints.length,x.observation.offspring]);
    }
    return {born,closing,seed,mode,start,ticks,opening,frames,missed,limb:limb.summary(),study:study.summary()};
  }finally{p.cleaning=cleaning;for(const f of undo.reverse())f()}
}
async function sha(stream){
  const h=createHash('sha256');for await(const bytes of stream)h.update(bytes);return h.digest('hex');
}
export function admittedChildren({born,opening,closing,start}){
  const living=new Set(closing.map(([id])=>id));
  const parents=new Set(born.flatMap(c=>[c.parent,c.donor]));
  return [opening.a,opening.b].map(id=>{
    const all=born.filter(c=>c.parent===id||c.donor===id);
    return {id,admitted:all.length,formedAfter:all.filter(c=>(c.fertilized??c.tick)>start).length,
      alive:all.filter(c=>living.has(c.id)).length,reproduced:all.filter(c=>parents.has(c.id)).length};
  });
}

export function recoverySummary(d,n){
  const r=d.frames,l=d.study;
  const first=fn=>r.find(fn)?.tick??null;
  const sum=fn=>r.reduce((s,x)=>s+fn(x),0);
  const restored=first(x=>x.fresh?.activity>0);
  const pushed=x=>Math.hypot(x.jet?.x??0,x.jet?.y??0);
  const site=l.b.sites[d.opening.target.slot-1];
  assert.equal(site.origin,d.opening.toSite);
  const impulse=sum(pushed),light=sum(x=>x.light??0);
  assert(Math.abs(impulse-d.limb.waterImpulse)<1e-7&&Math.abs(light-site.light)<1e-7);
  const fresh=r.filter(x=>x.fresh);
  const pos=x=>x&&[x.x,x.y,x.vx,x.vy];
  const moved=(u,v)=>JSON.stringify([pos(u.payer),pos(u.target)])!==JSON.stringify([pos(v.payer),pos(v.target)]);
  if(n){
    assert.deepEqual(d.opening,n.opening);
    const skipped=new Set(d.missed.map(x=>x.tick));
    for(const [i,x] of r.entries()){
      const price=d.mode==='paid'&&!skipped.has(x.tick)?n.frames[i].link?.cost??0:0;
      assert.equal(x.link?.cost??0,price);
    }
  }
  return {seed:d.seed,mode:d.mode,ticks:r.length,held:r.filter(x=>x.link).length,release:first(x=>x.release),
    paid:sum(x=>x.link?.cost??0),pays:r.filter(x=>x.link?.cost>0).length,missed:d.missed[0]??null,
    sent:sum(x=>Math.max(0,x.link?.flow??0)),received:sum(x=>Math.max(0,-(x.link?.flow??0))),
    washCross:first(x=>x.link?.pre.dye>=.8&&x.link.post.dye<.8),
    freshDyeCleared:first(x=>x.fresh?.dye<.8),restored,
    blockedAgain:restored&&first(x=>x.tick>restored&&x.fresh?.activity===0),
    rebound:restored&&first(x=>x.tick>restored&&x.fresh?.dye>=.8),
    firstOutput:first(x=>x.light>0||pushed(x)>0),outputTicks:r.filter(x=>x.light>0||pushed(x)>0).length,
    impulse,light,usableLight:[site.usableMin,site.usableMax],
    netWater:sum(x=>x.fresh?.delta??0),removedDye:sum(x=>x.link?x.link.pre.dye-x.link.post.dye:0),
    firstFavorable:first(x=>x.fresh?.atFloor<0),
    minAtFloor:fresh.length?Math.min(...fresh.map(x=>x.fresh.atFloor)):null,
    maxRemoval:d.opening.maxRemoval,otherWashTicks:r.filter(x=>x.other).length,
    firstDisplaced:n&&first(x=>moved(x,n.frames[x.tick-d.start-1])),
    openingActiveTicks:r.filter(x=>x.fresh?.activity>0).length,
    quoteDisagreements:r.filter(x=>x.fresh&&Math.abs(x.fresh.dye-x.fresh.predicted)>1e-9).length,
    lost:d.limb.cells[0].lostAt,lastDye:r.at(-1).target?.dye,closing:[l.a.closing,l.b.closing],
    deaths:[l.a.death,l.b.death],residual:[l.a.ledger.residual,l.b.ledger.residual],
    ...(d.born && {children:admittedChildren(d)}),
    divergedGrip:n&&first(x=>!!x.link!==!!n.frames[x.tick-d.start-1].link),digest:d.digest};
}

export function recoveryArgs(args){
  const [resume,dir,count,a,from,b,to,...options]=args;
  const valid=(x,floor)=>/^\d+$/.test(x)&&Number.isSafeInteger(+x)&&+x>=floor;
  const site=x=>valid(x,1)?+x:x;
  if(!resume||!dir||!valid(count,1)||+count>3600||!valid(a,0)||!valid(b,0)||+a===+b||
     ![from,to].every(x=>valid(x,1)||x?.includes('/')))
    throw Error('Expected INPUT.ngz OUT TICKS PAYER SITE TARGET SITE [--age=N] [--check=END.ngz] [natural noWash paid]');
  const arms=[];
  let expectedAge,check;
  for(const arg of options){
    if(arg.startsWith('--age=')&&valid(arg.slice(6),0)&&expectedAge==null)expectedAge=+arg.slice(6);
    else if(arg.startsWith('--check=')&&arg.length>8&&!check)check=arg.slice(8);
    else if(['natural','noWash','paid'].includes(arg)&&!arms.includes(arg))arms.push(arg);
    else throw Error('Invalid option '+arg);
  }
  if(!arms.length)arms.push('natural','noWash','paid');
  if(arms.indexOf('natural')>0||check&&!arms.includes('natural'))throw Error('Run natural first');
  const request={ticks:+count,aId:+a,from:site(from),bId:+b,to:site(to),expectedAge};
  return {resume,dir,arms,request,check};
}

async function main(args){
  const {resume,dir,request,arms,check}=recoveryArgs(args);
  const digest=file=>sha(createReadStream(file).pipe(createGunzip()));
  const source=await digest(resume),expected=check&&await digest(check);
  const path=mode=>resolve(dir,mode+'.json');
  await mkdir(dir,{recursive:true});
  for(const mode of arms)assert(!existsSync(path(mode)),'Output exists: '+path(mode));
  const {startChrome}=await import('./webgpu-world.mjs');
  for(const mode of arms){
    const n=mode==='natural'?null:JSON.parse(await readFile(path('natural')));
    if(n){
      assert(n.mode==='natural'&&n.source===source&&n.ticks===request.ticks);
      assert.deepEqual(n.request,JSON.parse(JSON.stringify(request)));
    }
    const prices=n?.frames.map(r=>r.link?.cost??0);
    const host=await startChrome({resume},{intervene:observeRecovery});
    try{
      const d=await host.intervene({...request,mode,prices});
      d.request=request;d.source=source;d.digest=await sha(host.stream(false));
      if(mode==='natural'&&expected)assert.equal(d.digest,expected,'Ordinary endpoint differs');
      d.summary=recoverySummary(d,n);
      await writeFile(path(mode),JSON.stringify(d),{flag:'wx'});
      console.log(JSON.stringify(d.summary));
    }finally{await host.dispose()}
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  await main(process.argv.slice(2));
