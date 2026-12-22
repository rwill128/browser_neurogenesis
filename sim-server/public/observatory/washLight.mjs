// Install in a private stepped world. The caller restores descriptors.
// Hooks read actual payments and light; no inferred gains from contacts.
import config from '../full-sim/js/config.js';
import {NodeType} from '../full-sim/js/classes/constants.js';
import {feedingActivity} from '../full-sim/js/classes/dyeChemistry.mjs';
import {lastCellMeal} from '../full-sim/js/classes/uptake.mjs';
import {tissueName} from './tissues.mjs';

export function washLight(w,idA,idB,hook){
  const grid=w.state.spatialGrid,from=w.tick;
  const a=w.living.get(idA),b=w.living.get(idB);
  if(!a||!b||a===b||!(w.rules>=166))throw Error('Choose two living R166+ animals');
  const tally=()=>({contacts:0,sent:0,received:0,otherSent:0,otherReceived:0,pairCost:0,otherCost:0,
    payments:0,washes:0,removed:0,dye:0,venom:0,toxin:0,mucus:0,gain:0,basal:0,renewal:0,photoCost:0});
  const people=new Map(), routes=new Map();
  let last=from,contacts=0,ticks=0,first=null,latest=null,firstPaid=null;
  for(const body of [a,b]){
    const report={id:body.id,opening:body.creatureEnergy,closing:body.creatureEnergy,death:null,
      ...tally(),light:0,lost:0,usable:0,clippedTicks:0,food:0,prey:0,firstPaid:null,sites:[]};
    const s={report,body,points:new Map(),light:body.energyGainedFromPhotosynthesis,
      food:body.energyGainedFromEating,prey:body.energyGainedFromPredation,gross:0,overflow:0};
    people.set(body,s);
    for(const p of body.massPoints)site(s,p);
  }
  function site(s,p){
    let r=s.points.get(p);
    if(!r){
      const sites=s.report.sites;
      const data={i:sites.length,origin:p.policyOrigin??null,role:tissueName(p),first:w.tick,gone:null,
        reserve:p.localReserve??null,endReserve:p.localReserve??null,...tally(),
        light:0,usableMin:0,usableMax:0,intake:0,harvests:0,activity:0,
        nextHarvests:0,nextLight:0,nextActivity:0};
      sites.push(data);
      r={data,gross:0,lastWash:null};
      s.points.set(p,r);
    }
    return r;
  }
  function watch(name,observe){
    const prior=grid[name];
    hook(name,!prior?observe:function(...args){
      observe(...args);
      return prior.apply(this,args);
    });
  }
  const prior=grid.renewalTrial;
  hook('renewalTrial',{...prior,light(body,p,n){
    prior?.light?.(body,p,n);
    const s=people.get(body);
    if(!s)return;
    const r=site(s,p),d=r.data,activity=feedingActivity(p);
    r.gross+=n;s.gross+=n;d.harvests++;d.activity+=activity;
    // SoftBody harvests before the contact pass. A wash cannot change
    // light already received this tick. Count only the immediate next step.
    if(r.lastWash===w.tick-1){
      d.nextHarvests++;d.nextLight+=n;d.nextActivity+=activity;
      for(const x of people.values()){
        const e=x.report.firstPaid;
        if(e?.tick===r.lastWash&&e.target===body.id&&e.j===d.i)e.next={tick:w.tick,activity,light:n};
      }
    }
  }});
  watch('observeLightLoss',(body,n)=>{
    const s=people.get(body);
    if(s)s.overflow+=n;
  });
  watch('observeRecycling',(body,p,trait,opening,closing,dt,used,price,billed,raw,share,index,material,work)=>{
    const s=people.get(body);
    if(!s)return;
    const d=site(s,p).data;
    d.basal+=billed*dt; // includes renewal, excludes cleaning and protection
    d.renewal+=(work??0)*dt;
    if(p.nodeType===NodeType.PHOTOSYNTHETIC)d.photoCost+=config.PHOTOSYNTHETIC_NODE_ENERGY_COST*price*dt;
  });
  watch('observeSurfacePulse',(x,p,y,q,added,removed,venom,detail,before,after)=>{
    if(!(removed>0))return; // A thorn depositing venom uses the same hook.
    const payer=people.get(x), target=people.get(y);
    if(!payer)return;
    const d=site(payer,p).data;
    if(!target){d.otherCost+=detail.cost;return}
    const r=site(target,q),z=r.data;
    d.pairCost+=detail.cost;d.payments++;
    const dye=detail.dyeBefore-detail.dyeAfter;
    z.washes++;z.removed+=removed;z.venom+=venom;z.dye+=dye;
    z.mucus+=detail.mucus;z.toxin+=detail.toxin;z.gain+=after-before;
    r.lastWash=w.tick;
    if(!payer.report.firstPaid){
      const e={tick:w.tick,payer:x.id,i:d.i,target:y.id,j:z.i,cost:detail.cost,removed,
        dye,venom,toxin:detail.toxin,mucus:detail.mucus,before,after};
      payer.report.firstPaid=e;
      firstPaid??=e;
    }
  });
  watch('observeClasp',(row,x,p,y,q)=>{
    const left=people.get(x),right=people.get(y);
    if(!left&&!right)return;
    const u=left&&site(left,p).data,v=right&&site(right,q).data;
    if(!u||!v){
      const d=u??v,n=u?row.flow:-row.flow;
      d.otherSent+=Math.max(0,n);d.otherReceived+=Math.max(0,-n);
      return;
    }
    u.contacts++;v.contacts++;contacts++;
    u.sent+=Math.max(0,row.flow);v.received+=Math.max(0,row.flow);
    v.sent+=Math.max(0,-row.flow);u.received+=Math.max(0,-row.flow);
    if(latest!==w.tick){latest=w.tick;ticks++}
    first??=w.tick;
    const i=x===a?u.i:v.i,j=x===a?v.i:u.i,key=i+'/'+j;
    const route=routes.get(key)??{i,j,first:w.tick,contacts:0};
    route.last=w.tick;route.contacts++;
    routes.set(key,route);
  });
  function sample(){
    if(w.tick!==last+1)throw Error('Missed wash observation');
    last=w.tick;
    for(const s of people.values()){
      const {body,report:r}=s;
      if(r.death!=null)continue;
      const live=w.living.get(body.id)===body;
      if(live)for(const p of body.massPoints)site(s,p);
      else r.death=last;
      r.closing=live?body.creatureEnergy:null;
      r.food=body.energyGainedFromEating-s.food;
      r.prey=body.energyGainedFromPredation-s.prey;
      r.light+=s.gross;r.lost+=s.overflow;r.usable=r.light-r.lost;
      if(s.overflow>0)r.clippedTicks++;
      for(const [p,v] of s.points){
        const d=v.data;
        if(d.gone!=null)continue;
        if(p.intakeLastTick>0&&lastCellMeal(p)?.tick===last)d.intake+=p.intakeLastTick;
        d.light+=v.gross;
        // Overflow is a single whole-body receipt. Bound the possible
        // credit to each site before summing across time; never allocate it.
        d.usableMin+=Math.max(0,v.gross-s.overflow);
        d.usableMax+=Math.min(v.gross,Math.max(0,s.gross-s.overflow));
        v.gross=0;
        if(!live||p.detached||!body.massPoints.includes(p)){d.gone=last;d.endReserve=null}
        else d.endReserve=p.localReserve??null;
      }
      s.gross=0;s.overflow=0;
      if(Math.abs(body.energyGainedFromPhotosynthesis-s.light-r.light)>1e-6||r.lost>r.light+1e-8)
        throw Error('Light receipt mismatch for #'+body.id);
    }
  }
  function total(body){
    const r=people.get(body).report,all=tally();
    for(const k of Object.keys(all))for(const d of r.sites)all[k]+=d[k];
    return {...r,...all};
  }
  function summary(){
    if(w.tick!==last)throw Error('Observe the final step first');
    return structuredClone({from,to:last,contacts,ticks,first,latest,firstPaid,routes:[...routes.values()],a:total(a),b:total(b)});
  }
  return {sample,summary};
}
