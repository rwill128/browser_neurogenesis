// One unmodified Archipelago or a matched replay of one pair.
// node scripts/clasp-evolution.mjs DIR SCALE SEED END_TICK [SAVE_EVERY] [RESUME] [A B MODE] [--rules=165]
// MODE normal, closed, touch, apart, unclean or tether. Controls never produce saves.
import { mkdir, rename } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { startChrome } from './webgpu-world.mjs';

async function observe(w,{ticks,mode,idA,idB}) {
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
  const family=b=>({id:b.id,parent:b.observation.parent,donor:b.observation.donor,
    root:b.lineageRootId,ancestors:b.observation.ancestors.map(x=>x.id)});
  const begin=performance.now(), pairs=new Map(), examples={};
  // Ownership belongs to this observer. On resume older fragments still
  // feed animals, but we cannot assign them to the original wound.
  const debris={trackedAfter:w.gripStudy.start,shed:0,stock:0,capped:0,mouth:0,filter:0,
    wounder:0,victim:0,other:0,expired:0,finished:0};
  const events={starts:0,siteTicks:0,flowTicks:0,energy:0,cleanTicks:0,clean:0,harden:0,cost:0};
  function example(key,value,row) {
    if(value>0 && !(examples[key]?.value>=value)) examples[key]={value,tick:w.tick,...row};
  }
  grid.observeClasp=(r,a,p,b,q)=>{
    events.siteTicks++;
    if(r.age===1)events.starts++;
    const amount=Math.abs(r.flow),clean=r.scrubA+r.scrubB;
    if(amount>0){events.flowTicks++;events.energy+=amount}
    if(clean>0){events.cleanTicks++;events.clean+=clean}
    const lo=Math.min(r.a,r.b),hi=Math.max(r.a,r.b),key=lo+'/'+hi;
    let row=pairs.get(key);
    if(!row) pairs.set(key,row={a:lo,b:hi,first:w.tick,last:-1,ticks:0,age:0,ab:0,ba:0,clean:0});
    if(row.last!==w.tick){row.ticks++;row.last=w.tick}
    row.age=Math.max(row.age,r.age);
    const signed=r.a===lo?r.flow:-r.flow;
    if(signed>0)row.ab+=signed;
    else row.ba-=signed;
    row.clean+=clean;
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
  return {tick:w.tick,seed:w.seed,scale:w.scale,rules:w.rules,mode,n:w.population.length,births:w.births,supports,mounts,
    returns:returns&&[...returns.values()],
    deaths:w.deaths,generation:w.maxGeneration,size,maxError,events,examples,debris,drifting:pieces.size,
    live:w.clasps.map(r=>({...r})),pairs:[...pairs.values()],frames,
    family:a?[family(a),family(b)]:undefined,elapsed:(performance.now()-begin)/1000};
}

const args=process.argv.slice(2);
const versions=args.filter(x=>x.startsWith('--rules='));
const rules=Number(versions[0]?.slice(8)??155);
if(versions.length>1 || ![155,156,157,158,159,160,161,162,163,164,165].includes(rules))throw Error('Expected --rules from 155 to 165');
const [dir,s,z,t,interval='3000',resume,x,y,mode='normal']=args.filter(x=>!x.startsWith('--rules='));
const [scale,seed,ticks,every]=[s,z,t,interval].map(Number);
const idA=x==null?null:Number(x), idB=y==null?null:Number(y);
if(!dir||![scale,seed,ticks,every].every(Number.isSafeInteger)||ticks<1||every<1||
   !['normal','closed','touch','apart','unclean','tether'].includes(mode)||
   ((mode!=='normal'||x!=null) && (!resume||![idA,idB].every(Number.isSafeInteger)||idA===idB)))
  throw Error('Expected DIR SCALE SEED END_TICK [SAVE_EVERY] [RESUME] [A B MODE]');
await mkdir(dir);
const host=await startChrome({scale,seed,habitat:'archipelago',controller:'adaptive',rules,resume},{intervene:observe});
try {
  if(host.tick>=ticks || host.scale!==scale || host.seed!==seed || host.rules!==rules ||
     host.habitat!=='archipelago' || host.controller!=='adaptive') throw Error('Wrong experiment or end tick');
  let tick=host.tick;
  while(tick<ticks){
    const row=await host.intervene({ticks:Math.min(600,ticks-tick,every-tick%every),mode,idA,idB});
    console.log(JSON.stringify(row));
    tick=row.tick;
    if(idA==null && (!(tick%every)||tick===ticks||!row.n)) {
      const path=dir+'/tick-'+tick+'.ngz';
      await pipeline(host.stream(true),createWriteStream(path+'.partial',{flags:'wx'}));
      await rename(path+'.partial',path);
    }
    if(!row.n)break;
  }
} finally {await host.dispose()}
