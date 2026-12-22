import { expressedRenewal } from '../full-sim/js/classes/renewal.mjs';
// Observer for a private restoration. Stable site indices never follow a
// new cell into a slot vacated by a split. Positions are in world units.
import {pointColor,tissueName} from './tissues.mjs';
import {motorFlow} from '../full-sim/js/classes/motorFlow.mjs';
import {lastCellMeal,feeder} from '../full-sim/js/classes/uptake.mjs';
import {tissueActivity} from '../full-sim/js/classes/dyeChemistry.mjs';

export function traceChoices(w,id,allocation,hook) {
  const b=w.living.get(id),grid=w.state.spatialGrid,start=w.tick;
  const tags=new Map(),sites=[],frames=[],losses=[],cuts=[],meals=[],grips=[],strikes=[],washes=[];
  const fields=['i','x','y','radius','reserve','age','renewed','power','saw','pushX','pushY',
    'activity','senescence','reclaim','dye','shell','expression','renewalStep','renewalCost',
    'light','intake','gripped','exertion'];
  function site(p) {
    let k=tags.get(p);
    if(k===undefined) {
      k=sites.length;
      tags.set(p,k);
      sites.push({i:k,origin:p.policyOrigin??null,role:tissueName(p),color:pointColor(p),
        life:p.maxAgeTicks,first:w.tick,lost:null,renewalCost:0,light:0,intake:0});
    }
    return k;
  }
  const live=()=>w.living.get(id)===b;
  const round=n=>Math.round(n*1e6)/1e6;
  function cell(p) {
    const i=site(p),s=sites[i],flow=motorFlow(p);
    return [i,round(p.pos.x),round(p.pos.y),p.radius,p.localReserve??null,p.ageTicks,p.renewedTicks??0,
      p.localPower??1,+!!p.seesTarget,flow?.x??0,flow?.y??0,tissueActivity(p),p.senescenceScale??1,
      p.reclaim??0,p.dyeLoad??0,p.shell??0,allocation.get(p)??expressedRenewal(b.surfaceGenes.renewal,p.renewalBias??0),
      p.renewalStep??0,s.renewalCost,s.light,s.intake,+!!p.reefContact?.gripped,p.currentExertionLevel??0];
  }
  function pose(){
    const alive=live();
    return {t:w.tick,energy:alive?b.creatureEnergy:null,cap:alive?b.currentMaxEnergy:0,
      kids:b.observation.offspring,cost:(b.energyCostFromRenewal??0)-priorCost,
      cells:alive?b.massPoints.map(cell):[],links:alive?b.springs.map(s=>[site(s.p1),site(s.p2),s.restLength]):[]};
  }
  // A cut is observed after the debit and before any spring or point is
  // discarded. This exact geometry differs from the prior completed tick.
  function cut(body,removed,expired,energy){
    if(body!==b)return;
    const indices=[...removed].map(site);
    const {cells,links}=pose();
    cuts.push({t:w.tick,expired:indices.slice(0,expired),shed:indices.slice(expired),energy,cells,links});
  }
  const priorCost=b.energyCostFromRenewal??0;
  let prev=pose();
  function save(f){if(frames.at(-1)?.t!==f.t)frames.push(f)}
  save(prev);
  grid.renewalTrial.light=(body,p,n)=>{if(body===b)sites[site(p)].light+=n};
  if(grid.observeRecycling||grid.observeStrike)throw Error('Conflicting receipt observer');
  hook('observeRecycling',(body,p,trait,opening,closing,dt,used,price,billed,raw,share,index,material,work)=>{
    if(body===b&&work>0)sites[site(p)].renewalCost+=work*dt;
  });
  const endpoint=(body,p)=>[body.id,body===b?site(p):p.policyOrigin,tissueName(p),p.pos.x,p.pos.y,p.radius];
  const prior=grid.observeSurfacePulse;
  hook('observeSurfacePulse',(a,p,z,q,load,amount,venom,actual,opening,after)=>{
    prior?.(a,p,z,q,load,amount,venom,actual,opening,after);
    if((a===b||z===b)&&amount>0)washes.push({t:w.tick,from:endpoint(a,p),to:endpoint(z,q),
      amount,venom,...actual,opening,after});
  });
  hook('observeStrike',(a,z,p,q,paid,before,after)=>{
    if(a===b||z===b)strikes.push({t:w.tick,from:endpoint(a,p),to:endpoint(z,q),paid,before,after});
  });
  function sample(){
    const t=w.tick;
    if(t!==prev.t+1)throw Error('Missed recorder step');
    const alive=live();
    if(alive)for(const p of b.massPoints)site(p);
    const gone=[],added=[];
    let event=cuts.at(-1)?.t===t||strikes.at(-1)?.t===t||washes.at(-1)?.t===t;
    for(const [p,i] of tags){
      const s=sites[i];
      if(s.lost!==null)continue;
      if(t===s.first)added.push(i);
      if(feeder(p.nodeType)&&p.intakeLastTick>0){
        const meal=lastCellMeal(p);
        if(meal?.tick===t){
          meals.push({t,i,amount:p.intakeLastTick,...meal});
          s.intake+=p.intakeLastTick;
          event=true;
        }
      }
      if(!alive||!b.massPoints.includes(p)){
        s.lost=t;
        s.reason=p.ageTicks-(p.renewedTicks??0)>=p.maxAgeTicks?'wear':p.detached?'shed':'death';
        gone.push(i);
      }
    }
    for(const {a,p,b:z,q,row} of w.state.claspPass.links){
      if(a!==b&&z!==b)continue;
      const self=a===b,other=self?z:a,partner=self?q:p;
      grips.push({t,i:site(self?p:q),partner:endpoint(other,partner),owner:a.id,
        age:row.age,flow:self?row.flow:-row.flow,washed:self?row.scrubB:row.scrubA,
        cleanedBy:self?row.scrubA:row.scrubB});
      event=true;
    }
    const f=pose();
    if(gone.length||added.length||prev.kids!==f.kids){
      if(gone.length)losses.push({t,gone,expired:gone.filter(i=>sites[i].reason==='wear'),
        shed:gone.filter(i=>sites[i].reason==='shed'),dead:!alive});
      save(prev);event=true;
    }
    if(event||(t-start)%5===0)save(f);
    prev=f;
  }
  function finish(){
    save(prev);
    return {id,width:w.width,height:w.height,fields,sites,frames,losses,cuts,meals,grips,strikes,washes};
  }
  return {sample,cut,finish};
}
