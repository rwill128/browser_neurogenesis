// One unmodified Archipelago or a matched replay of one pair.
// node scripts/clasp-evolution.mjs DIR SCALE SEED END_TICK [SAVE_EVERY] [RESUME] [A B MODE] [--rules=166] [--history]
// History starts at founding. Each block includes all new admissions,
// directed payments by pair and tissue lost in splits, including short lives.
// MODE normal, closed, touch, apart, unclean or tether. Controls never produce saves.
// Fresh --history logs can continue via continue-clasp-history.mjs.
// Keep stdout unmodified. Each .history.json binds a save to its log prefix.
import { historyWitness } from '../node-harness/claspHistory.mjs';
import { pathToFileURL } from 'node:url';
import { mkdir, rename } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { startChrome } from './webgpu-world.mjs';

export async function observe(w,{ticks,mode,idA,idB,history,trace=false,carry,remember=false}) {
  // Keep exact event times outside the compact log for resumed histories.
  const transfers=trace ? {from:w.tick,to:w.tick+ticks,flows:[],payments:[]} : null;
  const grid=w.state.spatialGrid;
  const pair=(a,b)=>(a.id===idA && b.id===idB)||(b.id===idA && a.id===idB);
  function pose(b) {
    if(!b) return null;
    const {x,y}=b.getAveragePosition();
    return {x,y,energy:b.creatureEnergy,cap:b.currentMaxEnergy,kids:b.observation.offspring,
      light:b.energyGainedFromPhotosynthesis,food:b.energyGainedFromEating,
      meat:b.energyGainedFromPredation,n:b.massPoints.length};
  }
  if (!w.gripStudy) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
    if (mode==='apart') grid.omitClasp=pair;
    if (mode==='closed' || mode==='tether') grid.omitExchange=pair;
    if (mode==='unclean' || mode==='tether') grid.omitCleaning=pair;
    const a=w.living.get(idA),b=w.living.get(idB);
    if (idA!=null && (!a || !b)) throw Error('Choose two living animals');
    w.gripStudy={pieces:new Map(),a,b,start:w.tick};
  }
  const {pieces,a,b}=w.gripStudy;
  // Particle order belongs to the checkpoint. Never match by position,
  // re-create an old particle or write observer data into a live body.
  if(carry){
    if(pieces.size || w.gripStudy.start!==w.tick)throw Error('Already tracking fragments');
    for(const [index,b,v,key,age,energy] of carry.owners){
      const p=w.state.particles[index];
      if(!p || p.walkKey!==key || p.walkAge!==age || p.detritusEnergy!==energy ||
         p.life<=0 || p.isEaten || pieces.has(p))throw Error('Wrong wound fragment at '+index);
      pieces.set(p,{b,v});
    }
    w.gripStudy.start=carry.trackedAfter;
  }
  const family=b=>({id:b.id,parent:b.observation.parent,donor:b.observation.donor,
    root:b.lineageRootId,ancestors:b.observation.ancestors.map(x=>x.id)});
  const begin=performance.now(), pairs=new Map(), examples={};
  // Earlier archives have no owners. In those, report only fragments
  // created after the join, even when older particles are still edible.
  const debris={trackedAfter:w.gripStudy.start,shed:0,stock:0,capped:0,mouth:0,filter:0,
    wounder:0,victim:0,other:0,expired:0,finished:0};
  const events={starts:0,siteTicks:0,flowTicks:0,energy:0,cleanTicks:0,clean:0,harden:0,cost:0};
  function example(key,value,row) {
    if(value>0 && !(examples[key]?.value>=value)) examples[key]={value,tick:w.tick,...row};
  }
  // Never infer an absent wash from the four records retained by a
  // survivor. These independent blocks cover each actual grip back to
  // founding. Peak gain is an activity change, never an energy credit.
  const washes=history && new Map(),roster=[],splits=[];
  const arrival=b=>{
    const h=b.observation;
    roster.push({id:b.id,parent:h.parent,donor:h.donor,born:h.tick,generation:b.generation,
      release:h.journey?.[0]??null,fertilized:h.journey?.[3]??null,region:h.regionId,anatomy:b.blueprintPoints.length});
  };
  let next=w.state.nextSoftBodyId;
  if(history && !w.tick)for(const b of w.population)arrival(b);
  if(history)grid.observeBranchLoss=(b,removed,expired,energy)=>{
    const gone=[...removed];
    splits.push({tick:w.tick,id:b.id,before:b.massPoints.length,expired,energy,
      gone:gone.map(p=>[p.policyOrigin,p.nodeType,p.ageTicks,p.maxAgeTicks,p.renewedTicks??0])});
  };
  if(history)grid.observeSurfacePulse=(x,u,y,v,added,amount,poison,detail,before,after)=>{
    if(!(amount>0))return;
    if(transfers)transfers.payments.push([w.tick,x.id,x.massPoints.indexOf(u),y.id,y.massPoints.indexOf(v),
      detail.cost,amount,before,after]);
    const key=x.id+'/'+y.id;
    let pair=washes.get(key);
    if(!pair)washes.set(key,pair={payer:x.id,target:y.id,first:w.tick,last:-1,ticks:0,payments:0,cost:0,gain:0,peak:null});
    if(pair.last!==w.tick){pair.last=w.tick;pair.ticks++}
    pair.payments++; pair.cost+=detail.cost; pair.gain+=after-before;
    if(!pair.peak || pair.peak.gain<after-before)pair.peak={tick:w.tick,from:u.policyOrigin,to:v.policyOrigin,
      fromRole:u.nodeType,toRole:v.nodeType,before,after,gain:after-before,cost:detail.cost};
  };
  grid.observeClasp=(r,a,p,b,q)=>{
    events.siteTicks++;
    if(r.age===1)events.starts++;
    const amount=Math.abs(r.flow),clean=r.scrubA+r.scrubB;
    if(amount>0){events.flowTicks++;events.energy+=amount}
    if(clean>0){events.cleanTicks++;events.clean+=clean}
    if(transfers&&amount>0)transfers.flows.push([w.tick,r.a,r.i,r.b,r.j,r.flow]);
    const lo=Math.min(r.a,r.b),hi=Math.max(r.a,r.b),key=lo+'/'+hi;
    let row=pairs.get(key);
    if(!row) pairs.set(key,row={a:lo,b:hi,first:w.tick,last:-1,ticks:0,age:0,ab:0,ba:0,clean:0});
    if(row.last!==w.tick){row.ticks++;row.last=w.tick}
    row.age=Math.max(row.age,r.age);
    const signed=r.a===lo?r.flow:-r.flow;
    if(signed>0)row.ab+=signed;
    else row.ba-=signed;
    row.clean+=clean;
    if(history){
      row.contacts=(row.contacts??0)+1;
      // Both points have a cleaning surface. A payment still requires
      // bound material, local energy and a working secretion.
      row.eligible=(row.eligible??0)+Number(p.cleaning>0 && q.cleaning>0);
      // Last settled positions before this block's first grip.
      const first=a.id===lo?a:b,second=a.id===lo?b:a;
      row.firstRegion??=[first.observation.regionId,second.observation.regionId];
      if(r.scrubA>0 && r.scrubB>0)row.simultaneous=(row.simultaneous??0)+1;
    }
    example('age',r.age,r);
    example('net',Math.abs(r.forward-r.backward),r);
    example('reversal',Math.min(r.forward,r.backward),r);
    example('clean',r.cleanA+r.cleanB,r);
  };
  grid.observeHardening=(b,p,paid)=>{events.harden++;events.cost+=paid};
  grid.observeWoundDebris=(b,p,v,q,lost,parcel)=>{
    if(!parcel){debris.capped++;return}
    pieces.set(parcel,{b:b.id,v:v.id});
    debris.shed++;
    debris.stock+=parcel.detritusEnergy;
  };
  function catchPiece(b,p,taken,how) {
    const item=pieces.get(p);
    if(!item)return;
    debris[how]+=taken;
    const who=b.id===item.v?'victim':b.id===item.b?'wounder':'other';
    debris[who]+=taken;
    if(who==='other')example('scavenger',taken,{...item,eater:b.id,how});
  }
  grid.observeFood={sight(){},bite(b,q,p,taken){catchPiece(b,p,taken,'mouth')}};
  grid.observeFilterCatch=(b,web,p,taken)=>catchPiece(b,p,taken,'filter');
  // Copy root IDs before the growth solver advances each line to its
  // newly proposed tip. A resolved attachment can still fail placement.
  const mounts=w.rules>=164?{strokes:0,preferences:0,attempts:[]}:undefined;
  const proposed=[];
  if(mounts)grid.observeStrokeMount=(b,g,mount,lines,active)=>{
    mounts.strokes++;
    if(mount)mounts.preferences++;
    if(!active)return;
    const row={tick:w.tick,id:b.id,age:b.absoluteAgeTicks,parent:b.parentBodyId,donor:b.pollenParentId,
      site:b.growthGenome.growthProgram.find(q=>q.site?.stroke===g)?.site.id,...mount,
      anchors:lines.map(line=>line.anchor.policyOrigin),size:b.massPoints.length};
    mounts.attempts.push(row);
    proposed.push({b,row,used:b.growthEventsCompleted,cost:b.totalGrowthEnergySpent,
      placed:b.growthSuppressedByPlacement});
  };
  // Per-block records survive JSON export, never enter the saved world.
  // A redirect can precede a terminal purchase in the same tick. Only
  // strictly later purchases can come from the following pass.
  const returns=w.rules>=165?new Map():undefined;
  if(returns){
    const {returnIndex}=await import('./full-sim/js/engine/growthReturn.mjs');
    const track=(b,i)=>{
      let r=returns.get(b.id);
      if(r)return r;
      const p=b.growthGenome.growthProgram;
      r={id:b.id,parent:b.parentBodyId,donor:b.pollenParentId,gen:b.generation,
        path:p.slice(i).map(q=>q.site.id),first:null,last:null,count:0,builds:[]};
      returns.set(b.id,r);
      return r;
    };
    grid.observeGrowthReturn=(b,i)=>{
      const r=track(b,i);
      r.first??=w.tick;r.last=w.tick;r.count++;
    };
    grid.observeGrowthPurchase=(b,site,cost)=>{
      const i=returnIndex(b.growthGenome.growthProgram);
      if(i>=0)track(b,i).builds.push({tick:w.tick,site:site.id,cost});
    };
  }
  const frames=[];
  function sample(){
    if(a)frames.push({tick:w.tick,a:pose(w.living.get(idA)),b:pose(w.living.get(idB)),
      grips:w.clasps.filter(r=>pair({id:r.a},{id:r.b})).map(r=>({...r}))});
  }
  sample();
  for(let i=0;i<ticks;i++) {
    if(mode==='touch'){
      // Drop only this pair between steps. A fresh contact can still
      // conduct. At attachment distance the spring produces no impulse.
      const {links,rows,busy}=w.state.claspPass;
      for(let k=links.length-1;k>=0;k--){
        const l=links[k];
        if(!pair(l.a,l.b))continue;
        links.splice(k,1);rows.splice(k,1);busy.delete(l.p);busy.delete(l.q);
      }
    }
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU lost');
    if(trace && (!w.fluid.solver.worker || w.fluid.solver.closed || w.state.drift?.stats.workers!==2))
      throw Error('Lost parallel worker at '+w.tick);
    if(history)while(next<w.state.nextSoftBodyId){
      const born=w.living.get(next++);
      if(!born || born.observation.tick!==w.tick)throw Error('Missing admission');
      arrival(born);
    }
    sample();
    for(const {b,row,used,cost,placed} of proposed){
      row.paid=b.growthEventsCompleted>used;
      row.cost=b.totalGrowthEnergySpent-cost;
      row.blocked=b.growthSuppressedByPlacement>placed;
    }
    proposed.length=0;
    for(const [p] of pieces)if(p.life<=0 || p.isEaten){
      if(p.isEaten)debris.finished++;else debris.expired++;
      pieces.delete(p);
    }
  }
  if(history && (remember || !w.population.length)){
    debris.owners=[];
    w.state.particles.forEach((p,index)=>{
      const owner=pieces.get(p);
      if(owner)debris.owners.push([index,owner.b,owner.v,p.walkKey,p.walkAge,p.detritusEnergy]);
    });
    if(debris.owners.length!==pieces.size)throw Error('Missing wound fragments at '+w.tick);
  }
  let maxError=0;
  const size={};
  for(const b of w.population){
    size[b.massPoints.length]=(size[b.massPoints.length]??0)+1;
    if(b.massPoints[0]?.localReserve!==undefined){
      const total=b.massPoints.reduce((s,p)=>s+(p.localReserve??0),0);
      maxError=Math.max(maxError,Math.abs(total-b.creatureEnergy));
    }
  }
  if(!(maxError<1e-6))throw Error('Reserve mismatch '+maxError);
  let supports;
  if(w.rules>=161){
    supports={bodies:0,edges:0,roles:{},examples:[]};
    for(const b of w.population){
      let found=false;
      for(const edge of b.springs)if(edge.closingSite){
        const role=edge.p2.nodeType;
        supports.edges++;
        supports.roles[role]=(supports.roles[role]??0)+1;
        found=true;
        if(supports.examples.length<5)supports.examples.push([b.id,edge.closingSite,role]);
      }
      if(found)supports.bodies++;
    }
  }
  const row={tick:w.tick,seed:w.seed,scale:w.scale,rules:w.rules,mode,n:w.population.length,births:w.births,supports,mounts,
    returns:returns&&[...returns.values()],
    deaths:w.deaths,generation:w.maxGeneration,size,maxError,events,examples,debris,drifting:pieces.size,
    live:w.clasps.map(r=>({...r})),pairs:[...pairs.values()],frames,
    ...(history && {roster,washes:[...washes.values()],splits}),
    family:a?[family(a),family(b)]:undefined,elapsed:(performance.now()-begin)/1000};
  return transfers ? JSON.stringify({row,transfers}) : row;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await runClasp(process.argv.slice(2));
export async function runClasp(argv,launch=startChrome,emit=console.log){
  const history=argv.includes('--history');
  const witness=history?historyWitness():null;
  const args=argv.filter(s=>s!=='--history');
  const versions=args.filter(x=>x.startsWith('--rules='));
  const rules=Number(versions[0]?.slice(8)??(history?166:155));
  if(versions.length>1 || !Number.isSafeInteger(rules) || rules<155 || rules>168)throw Error('Expected --rules from 155 to 168');
  const [dir,s,z,t,interval='3000',resume,x,y,mode='normal']=args.filter(x=>!x.startsWith('--rules='));
  const [scale,seed,ticks,every]=[s,z,t,interval].map(Number);
  const idA=x==null?null:Number(x), idB=y==null?null:Number(y);
  if(!dir||![scale,seed,ticks,every].every(Number.isSafeInteger)||ticks<1||every<1||
     !['normal','closed','touch','apart','unclean','tether'].includes(mode)||
     ((mode!=='normal'||x!=null) && (!resume||![idA,idB].every(Number.isSafeInteger)||idA===idB)))
    throw Error('Expected DIR SCALE SEED END_TICK [SAVE_EVERY] [RESUME] [A B MODE]');
  if(history && (rules<166 || resume || mode!=='normal' || every%600 || ticks%600))
    throw Error('Full histories require a fresh R166+ run with end tick and save interval divisible by 600');
  await mkdir(dir);
  const host=await launch({scale,seed,habitat:'archipelago',controller:'adaptive',rules,resume},{intervene:observe});
  try {
    if(host.tick>=ticks || host.scale!==scale || host.seed!==seed || host.rules!==rules ||
       host.habitat!=='archipelago' || host.controller!=='adaptive') throw Error('Wrong experiment or end tick');
    let tick=host.tick;
    while(tick<ticks){
      const step=Math.min(600,ticks-tick,every-tick%every);
      const remember=history && ((tick+step)%every===0 || tick+step===ticks);
      const row=await host.intervene({ticks:step,mode,idA,idB,history,remember});
      const line=JSON.stringify(row);
      emit(line);
      witness?.add(line+'\n');
      tick=row.tick;
      if(idA==null && (!(tick%every)||tick===ticks||!row.n)) {
        const path=dir+'/tick-'+tick+'.ngz';
        await pipeline(host.stream(true),createWriteStream(path+'.partial',{flags:'wx'}));
        await rename(path+'.partial',path);
        await witness?.publish(path,row);
      }
      if(!row.n)break;
    }
  } finally {await host.dispose()}
}
