// Isolate the mechanical effect of one animal's feet in a live R198
// world. Take the impulse away after normal command formation and local
// billing. A change in motion can still change later actions and costs.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {startChrome} from './webgpu-world.mjs';

const {values:v}=parseArgs({options:{
  seed:{type:'string',default:'1321'}, from:{type:'string'}, id:{type:'string'},
  ticks:{type:'string',default:'240'}, resume:{type:'string'}, save:{type:'string'},
}});
const settings={seed:Number(v.seed),controller:'adaptive',habitat:'tidelands',scale:4,rules:198};
const from=Number(v.from), id=Number(v.id), ticks=Number(v.ticks);
assert.ok([settings.seed,from,id,ticks].every(x=>Number.isSafeInteger(x)&&x>=0) && ticks>0);
assert.ok(settings.seed<=0xffffffff && !!v.resume!==!!v.save,'Specify --save FILE or --resume FILE');

const driver={
  async intervene(w,{from,id,arm,ticks}) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
    const {groundAt}=await import('./full-sim/js/engine/land.mjs');
    const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Missing workers');
    async function step(){
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
    }
    if(!arm){
      while(w.tick<from)await step();
      if(!w.living.has(id))throw Error('Subject absent at tick '+from);
      return;
    }
    if(w.tick!==from)throw Error('Unexpected starting tick');
    const b=w.living.get(id), f=w.fluid, start=b.getAveragePosition(), frames=[];
    const initial=b.massPoints.slice(), spent=b.energyCostFromFootNodes??0;
    if(!b.numFootNodes)throw Error('Subject has no feet');
    const open={x:start.x,y:start.y,generation:b.generation,parent:b.parentBodyId,energy:b.creatureEnergy,
      feet:b.numFootNodes, cells:initial.length, cost:spent};
    const prepare=b._prepareMotion;
    let count=0,paidTicks=0,impulses=0;
    Object.defineProperty(b,'_prepareMotion',{value:function(...args){
      const out=prepare.apply(this,args);
      count++;
      let paid=false;
      for(const p of this.massPoints)if(p.nodeType===N.FOOT && p.footActuation.magnitude){
        paid=true;
        if(arm==='no-push')p.footActuation.magnitude=0;
        else impulses++;
      }
      if(paid)paidTicks++;
      return out;
    }});
    const round=x=>Math.round(1000*x)/1000;
    let x=0,y=0,prev=start,died=null,minGround=1,intact=true;
    for(let t=0;t<=ticks;t++){
      if(t)await step();
      if(w.living.get(id)!==b){died=w.tick;break}
      const c=b.getAveragePosition(), pts=b.massPoints;
      x+=wrapDelta(c.x-prev.x,w.width);
      y+=wrapDelta(c.y-prev.y,w.height);
      prev=c;
      intact &&= pts.length===initial.length && pts.every((p,i)=>p===initial[i]);
      const cells=pts.map(p=>{
        minGround=Math.min(minGround,groundAt(f,p.pos.x,p.pos.y));
        const a=p.footActuation;
        return [round(wrapDelta(p.pos.x-c.x,w.width)),round(wrapDelta(p.pos.y-c.y,w.height)),
          round(p.radius),p.nodeType,...(a?[round(a.magnitude),round(a.angle)]:[])];
      });
      const links=b.springs.map(s=>[pts.indexOf(s.p1),pts.indexOf(s.p2)]);
      frames.push({tick:w.tick,x:round(x),y:round(y),cells,links});
    }
    if(!count)throw Error('Missed commands');
    return {arm,open,count,paidTicks,impulses,minGround,intact,died,cost:(b.energyCostFromFootNodes??0)-spent,
      distance:Math.hypot(x,y),frames};
  }
};
async function withWorld(resume,fn){
  const host=await startChrome({...settings,resume},driver);
  try{
    for(const k of Object.keys(settings))assert.equal(host[k],settings[k]);
    return await fn(host);
  }finally{await host.dispose()}
}
if(v.save)await withWorld(undefined,async host=>{
  await host.intervene({from,id});
  await pipeline(host.stream(true),createWriteStream(v.save,{flags:'wx'}));
});
const rows=[];
for(const arm of ['live','no-push']){
  const row=await withWorld(v.resume??v.save,host=>host.intervene({from,id,arm,ticks}));
  if(rows.length){
    assert.deepEqual(row.open,rows[0].open);
    assert.deepEqual(row.frames[0],rows[0].frames[0]);
  }
  rows.push(row);
  const {frames,...summary}=row;
  console.error(JSON.stringify(summary));
}
console.log(JSON.stringify({settings,id,from,ticks,rows}));
