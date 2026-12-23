// Natural R198 Tidelands runs. Keep a rolling window of intact, fully
// grounded animals. Measure net displacement, including drift from
// collisions. Use the paired replay to attribute any particular trip.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

const seed=Number(process.argv[2]??1321), ticks=Number(process.argv[3]??6000);
assert.ok([seed,ticks].every(x=>Number.isSafeInteger(x)&&x>=0)&&seed<=0xffffffff&&ticks>0);
const settings={seed,scale:4,habitat:'tidelands',controller:'adaptive',rules:198};
const host=await startChrome(settings,{
  async intervene(w,steps) {
    if(!w.footSurvey){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {groundAt}=await import('./full-sim/js/engine/land.mjs');
      const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
      const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Missing workers');
      const records=new Map(), windows=new WeakMap(), span=240;
      const delta=(a,b)=>Math.hypot(wrapDelta(a.x-b.x,w.width),wrapDelta(a.y-b.y,w.height));
      function sample(){
        for(const b of w.population){
          const pts=b.massPoints, n=pts.length;
          const center=b.getAveragePosition();
          if(!Number.isFinite(center.x+center.y+b.creatureEnergy))throw Error('Nonfinite body');
          let r=records.get(b.id);
          if(!r)records.set(b.id,r={id:b.id,gen:b.generation,parent:b.parentBodyId,born:w.tick,pushes:0});
          let feet=0, active=false, dry=n>=2;
          for(const p of pts){
            if(p.nodeType===N.FOOT){
              feet++;
              if(!(p.footActuation?.magnitude>=0&&p.footActuation.magnitude<=1.00001))throw Error('Invalid foot');
              active ||= p.footActuation.magnitude>0;
            }
            if(dry && groundAt(w.fluid,p.pos.x,p.pos.y)<.9)dry=false;
          }
          if(feet!==b.numFootNodes)throw Error('Stale foot count on '+b.id);
          if(feet)r.feet=true;
          if(active)r.pushes++;
          if(!dry || !feet){windows.delete(b);continue}
          let win=windows.get(b);
          if(!win||win.pts.length!==n||win.pts.some((p,i)=>pts[i]!==p)){
            let diameter=0;
            for(const a of pts)for(const c of pts)diameter=Math.max(diameter,delta(a.pos,c.pos)+a.radius+c.radius);
            win={pts:pts.slice(),diameter,queue:[],index:0};
            windows.set(b,win);
          }
          const {x,y}=center, prev=win.queue[win.index];
          const cost=b.energyCostFromFootNodes??0;
          win.queue[win.index]={x,y,pushes:r.pushes,cost};
          win.index=(win.index+1)%span;
          if(!prev)continue;
          r.grounded=true;
          if(prev.pushes===r.pushes)continue;
          const distance=delta(center,prev);
          if(distance>=win.diameter)r.crossed=true;
          if(!r.best||distance>r.best.distance)r.best={from:w.tick-span,to:w.tick,n,feet,
            distance,diameter:win.diameter,pushTicks:r.pushes-prev.pushes,spent:cost-prev.cost};
        }
      }
      function report(){
        function group(descendants){
          const rows=[...records.values()].filter(r=>(r.born>0)===descendants);
          const powered=rows.filter(r=>r.best).sort((a,b)=>b.best.distance-a.best.distance);
          return {seen:rows.length,feet:rows.filter(r=>r.feet).length,pushed:rows.filter(r=>r.pushes).length,
            grounded:rows.filter(r=>r.grounded).length,groundedPowered:powered.length,
            overOneDiameter:powered.filter(r=>r.crossed).length,
            longest:powered.slice(0,5)};
        }
        return {tick:w.tick,population:w.population.length,span,founders:group(false),descendants:group(true)};
      }
      sample();
      w.footSurvey={sample,report};
    }
    for(let i=0;i<steps;i++){
      w.step();await w.fluid.settled();
      if(!w.fluid.solver)throw Error('Lost WebGPU');
      w.footSurvey.sample();
    }
    return w.footSurvey.report();
  },
});
try{
  for(let i=0;i<ticks;i+=1000)console.log(JSON.stringify({seed,...await host.intervene(Math.min(ticks-i,1000))}));
}finally{await host.dispose()}
