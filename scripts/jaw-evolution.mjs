// Run matched, full-physics worlds. Never promote a control save to a
// normal-world result. A save does not contain the experimental override.
// node scripts/jaw-evolution.mjs OUTPUT SCALE SEED END_TICK [MODE] [SAVE_EVERY] [RESUME] [--rules=154]
// R154 adds straight (zero angle), sheathed (no spine contacts) and dry (no venom binding).
import { mkdir, rename } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { startChrome } from './webgpu-world.mjs';

async function observe(w,{ticks,mode}) {
  const grid=w.state.spatialGrid;
  if (!w.supportedParents) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
    if(mode==='unstressed') grid.omitRootStrain=()=>true;
    if(mode==='straight')grid.straightWeapon=()=>true;
    if(mode==='sheathed')grid.omitThorn=()=>true;
    if(mode==='dry')grid.omitVenom=()=>true;
    w.supportedParents=new Set();
    w.catches=new WeakMap();
    w.preyPairs=new WeakMap();
  }
  const begin=performance.now();
  const events={hits:0,work:0,shock:0,wear:0,strain:0,meals:0,energy:0,
    self:0,wounds:0,lost:0,web:0,ownWeb:0,doses:0,toxin:0,pairs:0,opposed:0,closing:0,facing:0,clamping:0};
  // Compare the best and worst examples, rather than keeping a reference
  // to every animal that has ever made contact.
  const examples={};
  const weapons=w.rules>=154?{spines:0,bearers:0,venomous:0,mixed:0,angled:0,near:0,stalks:0,
    hits:0,injuries:0,lost:0,selfHits:0,selfLost:0,poisoned:0,selfDoses:0,dose:0,stalkHits:0,stalkLost:0}:null;
  const {projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
  const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  const {default:config}=await import('./full-sim/js/config.js');
  // A lone link at least 1.5 touching distances long. Measure the
  // extended living shape and ignore branches already lost to injury.
  function stalk(b,p){
    let reach=0;
    for(const s of b.springs){
      const q=s.p1===p?s.p2:s.p2===p?s.p1:null;
      if(!q||q.detached||s.detached)continue;
      if(reach)return false;
      reach=Math.hypot(q.pos.x-p.pos.x,q.pos.y-p.pos.y)/(p.radius+q.radius);
    }
    return reach>=1.5;
  }
  if(weapons){
    grid.observeThorn=(b,v,p,q,t,l,before,after,lost)=>{
      if(b===v){weapons.selfHits++;weapons.selfLost+=lost;return}
      weapons.hits++;
      if(!(lost>0))return;
      weapons.injuries++;weapons.lost+=lost;
      const extra={angle:p.fangAngle,venom:p.venom,target:v.massPoints.indexOf(q)+1,role:q.nodeType};
      example('thorn',lost,b,v,p,extra);
      if(stalk(b,p)){
        weapons.stalkHits++;weapons.stalkLost+=lost;
        example('stalk',lost,b,v,p,extra);
      }
    };
    grid.observeVenom=(b,v,p,q,released,added)=>{
      if(b===v){weapons.selfDoses++;return}
      if(added>0){
        weapons.poisoned++;weapons.dose+=added;
        example('venom',added,b,v,p,{released,target:v.massPoints.indexOf(q)+1,role:q.nodeType});
      }
    };
  }
  function example(key,value,b,prey,p,extra) {
    if (!(value>0) || examples[key]?.value>=value) return;
    examples[key]={value,tick:w.tick,id:b.id,prey:prey.id,g:b.generation,n:b.massPoints.length,
      cell:b.massPoints.indexOf(p)+1,...extra};
  }
  grid.observeFangStress=(b,p,t,l,shock,flex,strain,wear)=>{
    events.hits++;events.work+=l.work;events.shock+=shock;events.strain+=strain;events.wear+=wear;
    example('strain',strain,b,t.item.bodyRef,p,{shock,flex,work:l.work});
  };
  grid.observeSelfStrike=(b,p,q,t,l,a,z,lost)=>{
    events.self++;
    if(lost>0){events.wounds++;events.lost+=lost;example('wound',lost,b,b,p,{target:b.massPoints.indexOf(q)+1})}
  };
  grid.observeFilterCut=(b,v)=>{events.web++;if(b===v)events.ownWeb++};
  grid.observeFangToxin=(b,v,p,q,r,dose)=>{
    if(dose>0){events.doses++;events.toxin+=dose;example('toxin',dose,b,v,p,{released:r})}
  };
  const paidNow=new Map();
  grid.observeLoad=(b,v,p,q,t,l,a,z,paid)=>{
    if(!(paid>0))return;
    events.meals++;events.energy+=paid;
    example('meal',paid,b,v,p,{});
    let hits=paidNow.get(b);
    if(!hits)paidNow.set(b,hits=[]);
    for(const old of hits) {
      if(old.v!==v || old.p===p)continue;
      events.pairs++;
      const dx=p.pos.x-old.p.pos.x,dy=p.pos.y-old.p.pos.y;
      // A pair of inward contact normals can come from curved prey
      // surfaces even if both teeth point forward. Test each separately.
      const facing=t.ux*old.ux+t.uy*old.uy<=-.5 && dx*t.ux+dy*t.uy<0 && dx*old.ux+dy*old.uy>0;
      if(facing)events.facing++;
      // Distinct roots straddling the bite. Both contact normals must
      // point inwards, at least 120 degrees apart in the same pose.
      if(l.nx*old.nx+l.ny*old.ny>-.5 || dx*l.nx+dy*l.ny>=0 ||
        dx*old.nx+dy*old.ny<=0)continue;
      events.opposed++;
      const value=paid+old.paid, gap=Math.hypot(dx,dy);
      const history=w.preyPairs.get(p)?.get(old.p)??w.preyPairs.get(old.p)?.get(p);
      const closed=history?.tick===w.tick-1 ? history.gap-gap : 0;
      const extra={facing,axisDot:t.ux*old.ux+t.uy*old.uy,second:b.massPoints.indexOf(old.p)+1,paid,other:old.paid,gap,closed};
      example('opposed',value,b,v,p,extra);
      // A measured narrowing between the two bases. This can be passive.
      if(closed>0) {
        events.closing++;
        example('closing',value,b,v,p,extra);
        if(facing){
          events.clamping++;
          example('clamping',value,b,v,p,extra);
          w.catches.set(b,(w.catches.get(b)??0)+1);
        }
      }
    }
    hits.push({v,p,paid,ux:t.ux,uy:t.uy,nx:l.nx,ny:l.ny});
  };
  for(let i=0;i<ticks;i++){
    paidNow.clear();
    for(const b of w.population){
      const cells=b.massPoints;
      for(let j=0;j<cells.length;j++){
        const p=cells[j];
        if(p.nodeType!==0 || p.thorn || p.detached)continue;
        for(let k=0;k<j;k++) {
          const q=cells[k];
          if(q.nodeType!==0 || q.thorn || q.detached)continue;
          let map=w.preyPairs.get(p);
          if(!map)w.preyPairs.set(p,map=new WeakMap());
          let row=map.get(q);
          if(!row)map.set(q,row={});
          row.gap=Math.hypot(p.pos.x-q.pos.x,p.pos.y-q.pos.y);
          row.tick=w.tick;
        }
      }
    }
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver) throw Error('WebGPU lost');
  }
  function triangle(point,links) {
    const ends=new Set();
    for(const [a,b] of links) {
      if(a===point)ends.add(b);
      if(b===point)ends.add(a);
    }
    return links.some(([a,b])=>ends.has(a)&&ends.has(b));
  }
  const size={}, parents=[], candidates=[];
  let armed=0,paired=0,braced=0,plans=0,inherited=0,consumers=0,large=0,withdrawn=0,
    teeth=0,maxError=0;
  for(const b of w.population){
    const n=b.massPoints.length, o=b.observation;
    size[n]=(size[n]??0)+1;
    if(n>=8)large++;
    if(b.massPoints[0]?.localReserve!==undefined){
      const total=b.massPoints.reduce((s,p)=>s+(p.localReserve??0),0);
      maxError=Math.max(maxError,Math.abs(total-b.creatureEnergy));
    }
    const genes=b.blueprintSprings.map(s=>[s.p1Index,s.p2Index]);
    const linked=b.blueprintPoints.some((p,i)=>p.nodeType===0&&!p.thorn&&triangle(i,genes));
    if(b.blueprintPoints.some(p=>p.nodeType===0&&!p.thorn))plans++;
    if(linked)inherited++;
    const fang=b.massPoints.filter(p=>p.nodeType===0&&!p.thorn&&!p.detached);
    if(weapons){
      const spines=b.massPoints.filter(p=>p.nodeType===0&&p.thorn&&!p.detached);
      weapons.spines+=spines.length;
      if(spines.length)weapons.bearers++;
      if(spines.length&&fang.length)weapons.mixed++;
      weapons.venomous+=spines.filter(p=>p.venom>0).length;
      weapons.stalks+=spines.filter(p=>stalk(b,p)).length;
      weapons.angled+=fang.filter(p=>Math.abs(p.fangAngle)>Math.PI/4).length;
      const tips=[];
      for(const p of fang){
        const t=projectFang(b,p,config);
        if(!t||!tissueActivity(p))continue;
        for(const {q,u} of tips){
          const dx=q.pos.x-p.pos.x,dy=q.pos.y-p.pos.y;
          if(t.ux*u.ux+t.uy*u.uy>-.5 || dx*t.ux+dy*t.uy<=0 || dx*u.ux+dy*u.uy>=0)continue;
          const opening=Math.hypot(dx+u.ux*u.length-t.ux*t.length,dy+u.uy*u.length-t.uy*t.length)-u.tip-t.tip;
          if(opening<0||opening>p.radius+q.radius)continue;
          weapons.near++;
          example('near',1/(1+opening),b,b,p,{opening,other:b.massPoints.indexOf(q)+1,angles:[p.fangAngle,q.fangAngle]});
        }
        tips.push({q:p,u:t});
      }
    }
    if(!fang.length)continue;
    armed++;teeth+=fang.length;
    if(fang.length>=2)paired++;
    withdrawn+=fang.filter(p=>p.fangExtension===0).length;
    const live=b.springs.filter(s=>!s.detached&&!s.p1.detached&&!s.p2.detached).map(s=>[s.p1,s.p2]);
    const brace=fang.some(p=>triangle(p,live));
    if(brace)braced++;
    const energy=b.energyGainedFromPredation;
    if(energy>0)consumers++;
    const row={id:b.id,n,g:b.generation,kids:o.offspring,region:o.regionId,energy,
      light:b.energyGainedFromPhotosynthesis,fangs:fang.length,linked,brace,clamping:w.catches.get(b)??0};
    if(row.clamping)candidates.push(row);
    if(linked && brace && energy>=50 && o.offspring) {
      w.supportedParents.add(b.id);
      parents.push(row);
    }
  }
  for(const r of parents){
    r.chain=[r.id];
    for(const p of [...w.living.get(r.id).observation.ancestors].reverse()){
      if(!w.supportedParents.has(p.id))break;
      r.chain.unshift(p.id);
    }
  }
  if(!(maxError<1e-6))throw Error('Reserve mismatch '+maxError);
  return {tick:w.tick,seed:w.seed,scale:w.scale,rules:w.rules,mode,n:w.population.length,births:w.births,
    deaths:w.deaths,generation:w.maxGeneration,size,large,armed,paired,braced,plans,inherited,consumers,
    teeth,withdrawn,maxError,events,examples,...(weapons&&{weapons}),qualified:parents.length,
    family:parents.sort((a,b)=>b.chain.length-a.chain.length || b.energy-a.energy)[0],
    candidates:candidates.sort((a,b)=>b.clamping-a.clamping).slice(0,5),elapsed:(performance.now()-begin)/1000};
}

const args=process.argv.slice(2);
const rules=args.includes('--rules=154')?154:153;
const [dir,s,z,t,mode='normal',interval='3000',resume]=args.filter(x=>x!=='--rules=154');
const modes=rules===153?['normal','unstressed']:['normal','unstressed','straight','sheathed','dry'];
const [scale,seed,ticks,every]=[s,z,t,interval].map(Number);
if(!dir||![scale,seed,ticks,every].every(Number.isSafeInteger)||ticks<1||every<1||
  !modes.includes(mode)) throw Error('Expected OUTPUT SCALE SEED END_TICK [MODE] [SAVE_EVERY] [RESUME]');
await mkdir(dir);
const host=await startChrome({scale,seed,habitat:'archipelago',controller:'adaptive',rules,resume},{intervene:observe});
try {
  if(host.tick>=ticks || host.scale!==scale || host.seed!==seed || host.rules!==rules ||
     host.habitat!=='archipelago' || host.controller!=='adaptive') throw Error('Wrong experiment or end tick');
  let tick=host.tick;
  while(tick<ticks){
    const row=await host.intervene({ticks:Math.min(600,ticks-tick,every-tick%every),mode});
    console.log(JSON.stringify(row));
    tick=row.tick;
    if(!(tick%every)||tick===ticks||!row.n) {
      const path=dir+'/tick-'+tick+'.ngz';
      await pipeline(host.stream(true),createWriteStream(path+'.partial',{flags:'wx'}));
      await rename(path+'.partial',path);
    }
    if(!row.n)break;
  }
} finally {await host.dispose()}
