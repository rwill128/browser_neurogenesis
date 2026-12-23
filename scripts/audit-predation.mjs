// Replay a mature checkpoint on the same hardware solver. Count gross gains
// through death, and follow individual fangs from nearby prey to a paid bite.
import {startChrome} from './webgpu-world.mjs';

async function trial(w,{end,arm,follow}) {
  if (!w.predationProbe) {
    if(arm!=='saved' && (!(w.rules>=187 && w.rules<190)||!['genetic','adaptive'].includes(w.controller)))
      throw Error('The motor controls require a rhythms world from rules 187–189');
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    const {default:config}=await import('./full-sim/js/config.js');
    const {FangPass,projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
    const {TOOTH_REACH}=await import('./full-sim/js/classes/livingSurface.mjs');
    const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
    const {tissueName}=await import('./observatory/tissues.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Parallel helpers unavailable');
    const grid=w.state.spatialGrid;
    // These controls change the tonic input only, even if other rules
    // have changed since the save. One fixed draw per organ identity.
    if(arm==='neutral') grid.trialFangBias=()=>0;
    if(arm==='local'){
      const {mulberry32}=await import('./full-sim/js/engine/random.mjs');
      const sites=new Map();
      grid.trialFangBias=(b,p)=>{
        if(!sites.has(p.policyOrigin)){
          let seed=w.seed^0x46524553;
          for(const c of p.policyOrigin)seed=Math.imul(seed^c.charCodeAt(0),16777619);
          sites.set(p.policyOrigin,2*mulberry32(seed)()-1);
        }
        return sites.get(p.policyOrigin);
      };
    }
    const green=b=>b.blueprintPoints.length===3&&b.blueprintPoints.filter(p=>p.nodeType===2).length>=2;
    const fang=p=>p.nodeType===0&&!p.thorn&&!p.detached;
    const armed=b=>b.massPoints.some(fang);
    const kin=(a,b)=>{
      const parents=c=>[c.parentBodyId,c.pollenParentId].filter(i=>Number.isSafeInteger(i)&&i>=0);
      const bp=parents(b);
      return bp.includes(a.id)||parents(a).some(i=>i===b.id||bp.includes(i));
    };
    const gross=()=>{
      const {photosynthesis,eating,predation}=w.state.globalEnergyGains;
      const e=[photosynthesis,eating,predation];
      for(const b of w.population){
        e[0]+=b.energyGainedFromPhotosynthesis;
        e[1]+=b.energyGainedFromEating;
        e[2]+=b.energyGainedFromPredation;
      }
      return e;
    };
    const start=w.tick, initial=gross(), births=w.births, physics=w.state.instabilityTelemetry.totalPhysicsRemoved;
    const events=[],actors=new Map(),cohort=new Map(),due=new Map();
    const describe=b=>({green:green(b),armed:b.blueprintPoints.some(fang)});
    // Include parents that later die. An old seed may have no known
    // living parent at the start, so missing pedigrees remain unknown.
    const plans=new Map(w.population.map(b=>[b.id,describe(b)]));
    // An optional family starts with a resident or a future birth. Keep
    // the last live reading and record death separately from a lost fang.
    const family=new Map();
    function watch(b){
      family.set(b.id,{id:b.id,born:b.observation.tick,parent:b.parentBodyId,pollen:b.pollenParentId,
        plan:b.blueprintPoints.map(tissueName),samples:[]});
    }
    if(follow!=null && w.living.has(follow))watch(w.living.get(follow));
    function readFamily(){
      for(const row of family.values()){
        if(row.died)continue;
        const b=w.living.get(row.id);
        if(!b){row.died=w.tick;continue;}
        row.last={tick:w.tick,light:b.energyGainedFromPhotosynthesis,food:b.energyGainedFromEating,
          prey:b.energyGainedFromPredation,green:actors.get(b.id)?.green??0};
        if(w.tick===row.born || (w.tick-row.born)%600===0)
          row.samples.push({...row.last,live:b.massPoints.map(tissueName)});
      }
    }
    const actor=b=>{
      if(!actors.has(b.id))actors.set(b.id,{id:b.id,born:b.observation.tick,cells:b.blueprintPoints.length,
        samples:0,extends:0,canAim:0,near:0,nearGreen:0,contacts:0,loads:0,open:0,
        paid:0,green:0,related:0,targets:new Set(),children:0,self:0});
      return actors.get(b.id);
    };
    const group=()=>({contacts:0,loads:0,open:0,paidHits:0,coated:0,potential:0,pressure:0,
      draws:0,gain:0,related:0,held:0,work:0,wear:0});
    const s={all:group(),green:group(),outgoingLinks:0,ownLinks:0,selfStrikes:0,selfDamage:0,
      disabled:0,fangBirths:0,planBirths:0,reproduced:0};
    const groups=b=>green(b)?[s.all,s.green]:[s.all];
    const finish=FangPass.prototype.finish;
    FangPass.prototype.finish=function(pop,...args) {
      const result=finish.call(this,pop,...args);
      // Sample at the shared pose. A nearby cell is within the maximum
      // radius, ignoring angle and obstructions. Count once per tooth.
      if((w.tick-start)%8===0)for(let i=0;i<pop.length;i++){
        const a=pop[i];
        if(!armed(a))continue;
        const r=actor(a);
        for(const p of a.massPoints)if(fang(p)){
          r.samples++;
          r.extends+=p.fangExtension??1;
          if(!tissueActivity(p)){s.disabled++;continue;}
          if(projectFang(a,p,config))r.canAim++;
          const ns=this.neighbors[i];
          let near=false,nearGreen=false;
          for(let j=0;ns&&j<ns.length;j+=3){
            const b=pop[ns[j]];
            if(b.massPoints.some(q=>!q.detached&&(q.pos.x+ns[j+1]-p.pos.x)**2+
              (q.pos.y+ns[j+2]-p.pos.y)**2<=(q.radius+TOOTH_REACH*p.radius)**2)){
              near=true;
              if(green(b))nearGreen=true;
            }
          }
          if(near)r.near++;
          if(nearGreen)r.nearGreen++;
        }
      }
      return result;
    };
    grid.observeLoad=(a,b,p,q,t,l,before,after,paid)=>{
      const r=actor(a);
      r.contacts++;
      if(l)r.loads++;
      if(l?.cutWork>0)r.open++;
      for(const g of groups(b)){
        g.contacts++;
        if(!l)continue;
        g.loads++;
        g.pressure+=l.driveCost??0;
        g.work+=l.work;
        g.wear+=before-after;
        if(before>0)g.coated++;
        if(l.cutWork>0)g.open++;
        if(paid>0)g.paidHits++;
      }
    };
    grid.observeStrike=(a,b,p,q,paid,before,after,potential)=>{for(const g of groups(b))g.potential+=potential};
    grid.observeEmbeddedMeal=(a,b,p,q,paid)=>{for(const g of groups(b))g.held+=paid};
    grid.observeSelfStrike=(a,p,q,t,l,x,y,lost)=>{
      if(p.thorn)return;
      s.selfStrikes++;s.selfDamage+=lost;actor(a).self+=lost;
    };
    grid.observeLinkStrike=(a,p,b)=>{if(!p.thorn)s[a===b?'ownLinks':'outgoingLinks']++};
    grid.observeExchange=(a,b,n,p,q)=>{
      const r=actor(a),related=kin(a,b);
      r.targets.add(b.id);r.paid+=n;
      if(green(b))r.green+=n;
      if(related)r.related+=n;
      for(const g of groups(b)){g.draws++;g.gain+=n;if(related)g.related+=n;}
      if(!p.embedded)events.push({tick:w.tick,a:a.id,b:b.id,n,green:green(b),related,target:q.nodeType});
    };
    function admit(first){
      for(let i=first;i<w.state.nextSoftBodyId;i++){
        const b=w.living.get(i);
        if(!b)continue;
        if(i===follow || family.has(b.parentBodyId) || family.has(b.pollenParentId))watch(b);
        const plan=describe(b);
        plans.set(i,plan);
        if(w.tick-start<=900){
          const row={id:i,tick:w.tick,...plan,parent:plans.get(b.parentBodyId),pollen:plans.get(b.pollenParentId),
            atBirth:armed(b),children:0};
          cohort.set(i,row);
          for(const dt of [600,1800]){
            const t=w.tick+dt;
            if(!due.has(t))due.set(t,[]);
            due.get(t).push(row);
          }
        }
        if(armed(b))s.fangBirths++;
        if(b.blueprintPoints.some(fang))s.planBirths++;
        for(const id of new Set([b.parentBodyId,b.pollenParentId])){
          const parent=cohort.get(id);
          if(parent && w.tick-parent.tick<=1800)parent.children++;
          const r=actors.get(id);
          if(r?.paid>0){r.children++;s.reproduced++;}
        }
      }
      for(const row of due.get(w.tick)??[]){
        const b=w.living.get(row.id),r=actors.get(row.id);
        row[w.tick-row.tick]={alive:!!b,children:row.children,gain:r?.paid??0,
          green:r?.green??0,near:r?.nearGreen??0,contacts:r?.contacts??0,self:r?.self??0};
      }
      due.delete(w.tick);
      readFamily();
    }
    const census=()=>({living:w.population.length,armed:w.population.filter(armed).length,
      green:w.population.filter(green).length,majority:w.population.filter(b=>
        b.energyGainedFromPredation>b.energyGainedFromEating+b.energyGainedFromPhotosynthesis).length});
    w.predationProbe={start,initial,births,physics,actors,s,admit,gross,census,events,cohort,family,begin:census()};
  }
  const {start,initial,births,physics,actors,s,admit,gross,census,events,begin}=w.predationProbe;
  while(w.tick<end){
    const first=w.state.nextSoftBodyId;
    w.step();await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU lost');
    admit(first);
  }
  const intake=gross().map((v,i)=>v-initial[i]);
  if(Math.abs(s.all.gain-intake[2])>1e-5)throw Error('Unmatched predation');
  return {arm,seed:w.seed,rules:w.rules,start,end,begin,now:census(),births:w.births-births,
    physics:w.state.instabilityTelemetry.totalPhysicsRemoved-physics,
    intake,...s,actors:[...actors.values()].map(r=>({...r,targets:r.targets.size,alive:w.living.has(r.id)})),events,
    family:follow==null?undefined:[...w.predationProbe.family.values()],
    cohort:end-start>=2700?[...w.predationProbe.cohort.values()]:undefined};
}
const [resume,arm='saved',ticks='1200',id]=process.argv.slice(2);
const follow=id==null?undefined:Number(id);
if(!resume||!['saved','neutral','local'].includes(arm)||!Number.isSafeInteger(+ticks)||+ticks<=0||
    (follow!=null&&(!Number.isSafeInteger(follow)||follow<0)))
  throw Error('Expected WORLD.ngz saved|neutral|local [ticks] [individual ID]');
const host=await startChrome({resume},{intervene:trial});
try {
  for(let t=0;t<+ticks;t+=200){
    const end=host.tick+Math.min(+ticks,t+200);
    console.log(JSON.stringify(await host.intervene({end,arm,follow})));
  }
} finally {await host.dispose()}
