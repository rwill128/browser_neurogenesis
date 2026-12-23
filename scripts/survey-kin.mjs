// Each pair is directed (attacker, victim). Repeated contacts, including
// contacts with relatives that never would have paid, are not meals saved.
// all.other and all.nonkin keep the encounter survey's pedigree definition,
// including similar strangers. relations.other excludes those strangers.
// A 'similar' result alone does not establish relatedness. The self row
// counts spared contacts only. Damaging self strikes have no paid victim.
import {pathToFileURL} from 'node:url';
import {observeEncounters} from './survey-encounters.mjs';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {NodeType as N} from '../sim-server/public/full-sim/js/classes/constants.js';
import {kinReason} from '../sim-server/public/full-sim/js/engine/kinRecognition.mjs';

const census=()=>({carriers:0,any:0,mixed:0,fangs:0,spareFangs:0});
function countGenes(c,b){
  let n=0,on=0;
  for(const p of b.massPoints){
    if(p.nodeType!==N.PREDATOR || p.thorn || p.detached)continue;
    n++;
    if(p.spareKin)on++;
  }
  if(!n)return;
  c.carriers++;
  if(on)c.any++;
  if(on&&on<n)c.mixed++;
  c.fangs+=n;
  c.spareFangs+=on;
}
function population(bodies){
  const c=census();
  for(const b of bodies)countGenes(c,b);
  return c;
}
const reasons=['parent','child','sibling','similar','other','self'];
const arms=['normal','on','off','family'];
export function observeKin(w,arm='normal'){
  const grid=w.state.spatialGrid;
  if(!arms.includes(arm)||'observeSpared' in grid||'spareKinOverride' in grid||'allowSelfStrike' in grid)
    throw Error('Expected an unobserved kin treatment');
  const study=observeEncounters(w);
  const exchange=grid.observeExchange,strike=grid.observeSelfStrike;
  if(arm!=='normal')grid.spareKinOverride=arm!=='off';
  // 'family' spares recognized neighbors, including similar strangers,
  // but the tooth can still strike its own animal.
  if(arm==='family')grid.allowSelfStrike=true;
  const founders=population(w.population),newborns=census();
  const byReason=new Map(reasons.map(key=>[key,{
    draws:0,energy:0,paid:new Set(),spared:0,withheld:new Set()
  }]));
  let selfHits=0,selfLoss=0;
  grid.observeSpared=(a,b,fang,tooth,reason)=>{
    const r=byReason.get(reason);
    if(!r||reason==='other')throw Error('Unknown reason for kin restraint');
    r.spared++;
    r.withheld.add(a.id+'/'+b.id);
  };
  grid.observeExchange=(a,b,n,...args)=>{
    exchange(a,b,n,...args);
    const r=byReason.get(kinReason(a,b)??'other');
    r.draws++;
    r.energy+=n;
    r.paid.add(a.id+'/'+b.id);
  };
  grid.observeSelfStrike=(a,p,q,t,l,x,y,n)=>{
    strike(a,p,q,t,l,x,y,n);
    if(!p.thorn && n>0){selfHits++;selfLoss+=n;}
  };
  function step(){
    const first=w.state.nextSoftBodyId;
    study.step();
    for(let i=first;i<w.state.nextSoftBodyId;i++){
      const b=w.living.get(i);
      if(b)countGenes(newborns,b);
    }
  }
  function report(){
    const q=study.report();
    const relations=Object.fromEntries([...byReason].map(([key,r])=>[key,{
      draws:r.draws,energy:r.energy,pairs:r.paid.size,spared:r.spared,sparedPairs:r.withheld.size
    }]));
    const receipts=Object.values(relations).reduce((n,r)=>n+r.energy,0);
    const outsideFamily=relations.similar.energy+relations.other.energy;
    if(!(Math.abs(receipts-q.pred)<1e-6 && Math.abs(selfLoss-q.all.self)<1e-6 &&
         Math.abs(outsideFamily-q.all.other)<1e-6)||
       newborns.carriers!==q.fangBirths.n)throw Error('Unmatched kin census');
    return {...q,arm,relations,selfHits,selfLoss,genes:{founders:{...founders},
      births:{...newborns},living:population(w.population)}};
  }
  function close(){
    study.close();
    delete grid.observeSpared;
    delete grid.spareKinOverride;
    delete grid.allowSelfStrike;
  }
  return {step,report,close};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const seed=Number(process.argv[2]),ticks=Number(process.argv[3]),arm=process.argv[4]??'normal';
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!Number.isSafeInteger(ticks)||ticks<1||
     !arms.includes(arm))throw Error('Expected SEED TICKS [normal|on|off|family]');
  const w=await createBasin({seed,rules:192,scale:4,controller:'adaptive',habitat:'tidelands',gpu:false});
  try{
    const study=observeKin(w,arm);
    for(let t=1;t<=ticks;t++){
      study.step();
      if(t%1200===0||t===ticks)console.log(JSON.stringify(study.report()));
    }
  }finally{w.dispose()}
}
