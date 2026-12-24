#!/usr/bin/env node
// One private Chrome instance per saved interval. Read the same poses and
// events the collision and feeding solvers use. Never drive a controller.
import {mkdirSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {startChrome} from './webgpu-world.mjs';
import {readHunt,journeys,areas,at} from './report-island-hunts.mjs';

const [dir,out,...args]=process.argv.slice(2);
const [start,stop]=args.map(Number);
assert.ok(dir && out && Number.isInteger(start) && start>=0 && Number.isInteger(stop) && stop>start,
  'Usage: node scripts/replay-arrival-contacts.mjs RUN_DIR NEW_DIR START_SAVE_TICK END_TICK');
const w=readHunt(dir);
const {seed,scale,rules,habitat,controller}=w.end;
assert.ok(stop<=w.end.tick && rules===199);
const trips=journeys(w,areas(w.map).banks).filter(t=>t.deep);
const crossings=trips.filter(t=>t.outcome==='cross');
// Same-individual control for a return to the source before crossing.
const returns=trips.filter(t=>t.outcome==='return' && crossings.some(c=>
  c.id===t.id && c.depart>t.arrival && at(w.lives.get(c.id),c.arrival).prey>0));
const windows=[];
for(const t of [...crossings,...returns]){
  const r=w.lives.get(t.id);
  // For animals that ate before arriving, include the crossing itself as
  // a within-individual comparison, plus up to 600 ticks before departure.
  const first=at(r,t.arrival).prey>0 ? Math.max(r.born+1,t.depart-600) : t.arrival;
  const last=t.arrival+t.stay-1;
  if(first<=stop && last>start)windows.push([t.id,Math.max(first,start+1),Math.min(last,stop)]);
}
assert.ok(windows.length);
mkdirSync(out);
const host=await startChrome({seed,scale,rules,habitat,controller,resume:start?dir+'/'+start+'.ngz':undefined},{
  async intervene(w,{steps,windows}){
    if(!w.watch){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {EYE_REACH}=await import('./observatory/dimensions.mjs');
      const {FangPass,projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
      const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
      const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
      const {TOOTH_REACH,considerSurface}=await import('./full-sim/js/classes/livingSurface.mjs');
      const {NodeType}=await import('./full-sim/js/classes/constants.js');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      const state=w.watch={rows:[],watching:new Set(),tick:0,passes:0};
      const grid=w.state.spatialGrid,reefs=w.state.fluidField.reefs;
      const {watching}=state;
      function record(a,b,key,...values){
        if(watching.has(a.id))state.rows.push([state.tick,a.id,b.id,key,...values]);
      }
      const original=reefs.recordPair;
      reefs.recordPair=(a,b)=>{
        original?.(a,b);
        if(watching.has(a.id))record(a,b,'bump');
        if(watching.has(b.id))record(b,a,'bump');
      };
      function observe(name,callback){
        const prior=grid[name];
        grid[name]=(...args)=>{prior?.(...args);callback(...args)};
      }
      observe('observeLoad',(a,b,p,q,tooth,load,before,after,paid)=>
        record(a,b,'contact',load?.work??0,before,after,paid,load?.available??0,
          a.currentMaxEnergy-a.creatureEnergy,load?.driveCost??0,load?.cutWork??0));
      observe('observeSpared',(a,b,p,tooth,reason)=>record(a,b,'spared',reason,
        tooth.item.link?'link':tooth.item.web?'web':'cell'));
      observe('observeStrike',(a,b,p,q,paid,before,after,potential)=>record(a,b,'strike',paid,potential));
      observe('observeExchange',(a,b,paid)=>{
        record(a,b,'paid',paid);
        record(b,a,'lost',paid);
      });
      observe('observeEmbeddedPull',(a,p,b,q,hold,impulse,work,released)=>record(a,b,'pull',work,released));
      observe('observeEmbeddedMeal',(a,b,p,q,paid)=>record(a,b,'embedded',paid));
      observe('observeLinkStrike',(a,p,b)=>{if(!p.thorn)record(a,b,'link')});
      observe('observeFilterCut',(a,b,p)=>{if(!p.thorn)record(a,b,'filter')});
      observe('observeThorn',(a,b)=>record(a,b,'thorn'));
      observe('observeSelfStrike',(a,p,q,tooth,load,before,after,lost)=>{if(!p.thorn)record(a,a,'self',lost)});
      const solve=FangPass.prototype.finish;
      FangPass.prototype.finish=function(pop,config,...rest){
        state.passes++;
        // Sample after collision resolution and before any tooth or clasp
        // changes the energy or activity of the tissue facing the attacker.
        if(watching.size)for(const a of pop){
          if(!watching.has(a.id)||a.isUnstable)continue;
          const points=a.massPoints.filter(p=>!p.detached);
          const fangs=points.filter(p=>p.nodeType===NodeType.PREDATOR&&!p.thorn);
          const active=fangs.filter(p=>tissueActivity(p)>0);
          const axes=new Map();
          for(const p of active){
            const tooth=projectFang(a,p,config);
            if(tooth)axes.set(p,tooth);
          }
          record(a,a,'pose',fangs.length,active.length,axes.size,points.length,a.currentMaxEnergy-a.creatureEnergy);
          if(!points.length)continue;
          const x=points[0].pos.x,y=points[0].pos.y;
          let rx=0,ry=0;
          for(const p of points){
            const pad=Math.max(p.radius*TOOTH_REACH,EYE_REACH+p.radius);
            rx=Math.max(rx,Math.abs(p.pos.x-x)+pad);
            ry=Math.max(ry,Math.abs(p.pos.y-y)+pad);
          }
          for(const b of pop){
            if(b===a||b.isUnstable)continue;
            let gap=Infinity,range=false,powered=false,aim=false;
            for(const q of b.massPoints){
              if(q.detached)continue;
              const dx=wrapDelta(q.pos.x-x,w.width),dy=wrapDelta(q.pos.y-y,w.height);
              if(Math.abs(dx)>rx+q.radius||Math.abs(dy)>ry+q.radius)continue;
              for(const p of points){
                const u=dx-(p.pos.x-x),v=dy-(p.pos.y-y),d2=u*u+v*v;
                const radii=p.radius+q.radius;
                if(d2<=(EYE_REACH+radii)**2)gap=Math.min(gap,Math.sqrt(d2)-radii);
                if(p.nodeType!==NodeType.PREDATOR||p.thorn||d2>(p.radius*TOOTH_REACH+q.radius)**2)continue;
                range=true;
                const axis=axes.get(p);
                if(!axis)continue;
                powered=true;
                // Test this one foreign disk in isolation, before other
                // tissue, rocks and the kin switch can screen a hit.
                const test={...axis};
                considerSurface(test,{bodyRef:b,pointRef:q},u,v,d2,q.radius);
                if(test.item)aim=true;
              }
            }
            if(gap<=EYE_REACH||range)record(a,b,'near',Math.round(gap*100)/100,+range,+powered,+aim);
          }
        }
        return solve.call(this,pop,config,...rest);
      };
    }
    const s=w.watch,checks=[];
    for(let i=0;i<steps;i++){
      s.tick=w.tick+1;
      s.watching.clear();
      for(const [id,first,last] of windows)if(first<=s.tick&&s.tick<=last)s.watching.add(id);
      const old=s.passes;
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver||w.tick!==s.tick||s.passes!==old+1)throw Error('Lost GPU, fang pass or tick');
      for(const {a,b} of w.state.claspPass.links){
        if(s.watching.has(a.id))s.rows.push([w.tick,a.id,b.id,'grip']);
        if(s.watching.has(b.id))s.rows.push([w.tick,b.id,a.id,'grip']);
      }
      for(const id of s.watching){
        const b=w.living.get(id);
        if(!b)throw Error('Missing #'+id+' at '+w.tick);
        const {x,y}=b.getAveragePosition();
        checks.push([w.tick,id,x,y,b.massPoints.length,b.creatureEnergy,b.energyGainedFromPredation,
          b.energyGainedFromEating,b.energyGainedFromPhotosynthesis]);
      }
    }
    const rows=s.rows;
    s.rows=[];
    return {rows,checks,pop:w.population.length,births:w.births,deaths:w.deaths};
  }
});
let matched=0;
try{
  assert.equal(host.tick,start);
  const stats=new Map(w.stats.map(p=>[p.tick,p]));
  const samples=new Map(windows.map(([id])=>[id,new Map(w.lives.get(id).path.map(p=>[p.t,p]))]));
  for(let t=start;t<stop;t+=300){
    const steps=Math.min(stop-t,300),tick=t+steps;
    const {rows,checks,pop,births,deaths}=await host.intervene({steps,windows});
    const expected=stats.get(tick);
    if(expected)assert.deepEqual([pop,births,deaths],[expected.pop,expected.births,expected.deaths]);
    for(const [now,id,...values] of checks){
      const p=samples.get(id).get(now);
      if(!p)continue;
      matched++;
      for(const [i,k] of ['x','y','cells','energy','prey','food','light'].entries())
        assert.ok(Math.abs(p[k]-values[i])<=1e-5,'Diverged at '+now+' #'+id+' '+k);
    }
    writeFileSync(out+'/'+tick+'.gz',gzipSync(JSON.stringify({seed,tick,from:t+1,rows,checks,matched})),{flag:'wx'});
    if(expected||tick===stop)console.log({seed,tick,pop,matched});
  }
}finally{await host.dispose()}
