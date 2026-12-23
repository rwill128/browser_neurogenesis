// Rewind one real excursion. Only the chosen body's sensory response
// during command formation changes. Use the same saved world for each arm.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { startChrome } from './webgpu-world.mjs';

const {values:v}=parseArgs({options:{
  seed:{type:'string',default:'1323'}, from:{type:'string'}, id:{type:'string'},
  ticks:{type:'string',default:'480'}, resume:{type:'string'}, save:{type:'string'},
  priorDrive:{type:'string'}, record:{type:'boolean'}, arms:{type:'string',default:'live,aim-off,reverse,trend-off,off'},
}});
const settings={seed:Number(v.seed),controller:'adaptive',habitat:'tidelands',scale:4,rules:197};
const arms=v.arms.split(','), from=Number(v.from), id=Number(v.id), ticks=Number(v.ticks);
assert.ok([settings.seed,from,id,ticks].every(x=>Number.isSafeInteger(x)&&x>=0) && ticks>0);
assert.ok(settings.seed<=0xffffffff && !!v.resume!==!!v.save,'Specify --save FILE or --resume FILE');
assert.ok(arms.every(a=>['live','aim-off','reverse','trend-off','gradient-off','off','prior-drive'].includes(a)));
const priorDrive=Number(v.priorDrive);
if(arms.includes('prior-drive'))assert.ok(Math.abs(priorDrive)<=1,'--priorDrive must be between -1 and 1');

const driver={
  async intervene(w,{from,id,arm,ticks,priorDrive,record}) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    const {motorDepth,motionPhenotype}=await import('./full-sim/js/classes/geneticMotion.mjs');
    const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
    const {groundAt}=await import('./full-sim/js/engine/land.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Missing workers');
    async function step(){
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
    }
    if(!arm) {
      while(w.tick<from)await step();
      if(!w.living.has(id))throw Error('Subject absent at tick '+from);
      return;
    }
    if(w.tick!==from)throw Error('Unexpected starting tick');
    const b=w.living.get(id), gene=b.motionGene, g=motionPhenotype(gene);
    const f=w.fluid, start=b.getAveragePosition(), frames=[], children=[];
    let births=w.births;
    const cost=()=>b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes+
      (b.energyCostFromMuscleWork??0)+(b.energyCostFromMuscleTension??0);
    const spent=cost(), light=b.energyGainedFromPhotosynthesis;
    const open={x:start.x,y:start.y,z:motorDepth(f,{pos:start}),gen:b.generation,
      parent:b.parentBodyId,energy:b.creatureEnergy,sample:b.depthSense && {...b.depthSense},g};
    // Intervene on motor commands only. Preserve the genes passed to
    // offspring, the held commands, metabolism and all neural inputs.
    const altered={...gene};
    if(arm==='prior-drive')altered.trendDrive=(priorDrive+1)/2;
    if(arm==='reverse')altered.gradientTurn=1-gene.gradientTurn;
    if(arm==='aim-off')altered.gradientTurn=.5;
    if(arm==='gradient-off'||arm==='off')altered.gradientTurn=altered.gradientDrive=.5;
    if(arm==='trend-off'||arm==='off')altered.trendTurn=altered.trendDrive=.5;
    const prepare=b._prepareMotion;
    let count=0;
    Object.defineProperty(b,'_prepareMotion',{value:function(...args){
      count++;
      this.motionGene=altered;
      try{return prepare.apply(this,args)}
      finally{this.motionGene=gene}
    }});
    const round=x=>Math.round(1000*x)/1000;
    let x=0,y=0,prev=start,consecutive=0,first=null,stayed=null,shallow=0,died=null,last,terrain;
    if(record && arm==='live'){
      const ox=Math.floor((start.x-550)/f.scaleX),oy=Math.floor((start.y-550)/f.scaleY);
      terrain={x:f.scaleX*ox-start.x,y:f.scaleY*oy-start.y,sx:f.scaleX,sy:f.scaleY,
        z:Array.from({length:Math.ceil(1100/f.scaleY)},(_,j)=>
          Array.from({length:Math.ceil(1100/f.scaleX)},(_,i)=>Math.round(1000*f.depthField[f.IX(ox+i,oy+j)])))};
    }
    for(let t=0;t<=ticks;t++){
      if(t)await step();
      if(w.births!==births){
        births=w.births;
        for(const child of w.population)if(child.observation.tick===w.tick &&
            child.parentBodyId===id && child.pollenParentId==null)
          children.push({id:child.id,tick:w.tick});
      }
      if(w.living.get(id)!==b){died=w.tick;break}
      const c=b.getAveragePosition(), z=motorDepth(f,{pos:c});
      x+=wrapDelta(c.x-prev.x,w.width);
      y+=wrapDelta(c.y-prev.y,w.height);
      prev=c;
      if(z<=Math.fround(.47)&&groundAt(f,c.x,c.y)<.5){
        first??=w.tick;
        shallow++;
        if(++consecutive===30)stayed??=w.tick;
      }else consecutive=0;
      last={tick:w.tick,x:round(x),y:round(y),z:round(z),cost:round(cost()-spent),light:round(b.energyGainedFromPhotosynthesis-light),energy:round(b.creatureEnergy)};
      if(record && (t%3===0||t===ticks)){
        const mesh=body=>({
          cells:body.massPoints.map(p=>[round(wrapDelta(p.pos.x-c.x,w.width)),round(wrapDelta(p.pos.y-c.y,w.height)),
            round(p.radius),p.nodeType,round(p.currentExertionLevel||0)]),
          links:body.springs.map(s=>[body.massPoints.indexOf(s.p1),body.massPoints.indexOf(s.p2)])
        });
        const brood=children.filter(ch=>w.living.has(ch.id)).map(ch=>({id:ch.id,...mesh(w.living.get(ch.id))}));
        frames.push({...last,...mesh(b),brood,s:b.depthSense && {...b.depthSense}});
      }
    }
    if(!count||b.motionGene!==gene)throw Error('Intervention was not isolated');
    return {arm,open,first,stayed,shallow,died,last,children,...record&&{frames,terrain}};
  }
};

async function withWorld(resume,fn) {
  const w=await startChrome({...settings,resume},driver);
  try {
    for(const k of Object.keys(settings))assert.equal(w[k],settings[k]);
    return await fn(w);
  } finally {await w.dispose()}
}

if(v.save)await withWorld(undefined,async w=>{
  await w.intervene({from,id});
  await pipeline(w.stream(true),createWriteStream(v.save,{flags:'wx'}));
});
const rows=[];
for(const arm of arms){
  const row=await withWorld(v.resume??v.save,w=>w.intervene({from,id,arm,ticks,priorDrive,record:v.record}));
  if(rows.length)assert.deepEqual(row.open,rows[0].open);
  rows.push(row);
  console.error(arm,row.first,row.stayed,row.shallow,row.last.z,row.last.cost,row.last.light,row.children);
}
console.log(JSON.stringify({settings,id,from,ticks,priorDrive:v.priorDrive,rows}));
