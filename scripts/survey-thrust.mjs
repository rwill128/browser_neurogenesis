// Matched, single-body shutoffs in full CPU worlds. The untreated run
// supplies the complete eligible population and an ordered random sample.
// Position is the center of mobile mass. Bodies may change shape or grow.
// All draws, contacts and subsequent decisions continue in each copy.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { motionPhenotype } from '../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { TRIAL } from '../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { browserScales, CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';

function center(body) {
  let x=0, y=0, mass=0;
  for (const p of body.massPoints) if (!p.isFixed && p.invMass>0 && !p.detached) {
    x+=p.pos.x*p.mass;
    y+=p.pos.y*p.mass;
    mass+=p.mass;
  }
  return mass ? {x:x/mass,y:y/mass} : body.getAveragePosition();
}

function tracker(w,b) {
  const start=center(b), f=w.fluid;
  let last=start, x=0, y=0, path=0, sx=0, sy=0, total=0, pushes=0, first=null;
  const depth=w.state.depthField[f.IX(Math.floor(start.x/f.scaleX),Math.floor(start.y/f.scaleY))];
  const size=2*Math.max(...b.massPoints.map(p=>Math.hypot(p.pos.x-start.x,p.pos.y-start.y)+p.radius));
  const {sweep,jetOffset,motionGain}=motionPhenotype(b.motionGene);
  const fang=b.massPoints.some(p=>p.nodeType===NodeType.PREDATOR&&!p.thorn);
  const opening={fang,sweep,jetOffset,motionGain,id:b.id,x:start.x,y:start.y,energy:b.creatureEnergy,cells:b.massPoints.length,
    depth,size,jets:b.numJetNodes,swimmers:b.numSwimmerNodes,water:b.waterCoupling};
  const points=[];
  let bx=0, by=0, past=0;
  return { opening, points, get first(){return first;}, get owner(){return b;},
    push(dx,dy) {
      first??=w.tick;
      pushes++;
      sx+=dx; sy+=dy; bx+=dx; by+=dy; total+=Math.hypot(dx,dy);
    },
    record() {
      const c=center(b);
      const dx=wrapDelta(c.x-last.x,w.width), dy=wrapDelta(c.y-last.y,w.height);
      x+=dx; y+=dy; path+=Math.hypot(dx,dy); last=c;
      const blockImpulse=past+Math.hypot(bx,by);
      if (w.tick%60===0) {past=blockImpulse; bx=by=0;}
      points.push({x,y,path,blockImpulse,range:Math.hypot(x,y),pushes,
        impulse:total,netImpulse:Math.hypot(sx,sy),reserve:b.creatureEnergy,
        cost:b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes,
        food:b.energyGainedFromEating,prey:b.energyGainedFromPredation});
    }};
}

async function run(settings,ticks,blocked) {
  const w=await createBasin({...settings,gpu:false,controller:'adaptive'});
  try {
    const traces=new Map();
    for (const body of w.population) {
      if (blocked!==undefined ? body.id!==blocked : !(body.numJetNodes||body.numSwimmerNodes)) continue;
      traces.set(body,tracker(w,body));
    }
    const population=w.population.length;
    const paths=Array.from(traces.values());
    let withheld=0;
    if (blocked!==undefined) {
      assert.equal(paths.length,1);
      paths[0].owner[TRIAL]={block(){withheld++;}};
    }
    w.state.spatialGrid.observeRecoil=(b,p,x,y)=>traces.get(b)?.push(x,y);
    for (let i=0;i<ticks;i++) {
      w.step();
      for (const [b,s] of traces) {
        if (w.living.get(b.id)===b) s.record();
        else traces.delete(b);
      }
      if (!traces.size) break;
    }
    return {population,withheld,paths:paths.map(({opening,first,points})=>({opening,first,points}))};
  } finally {w.dispose();}
}

export function pairedMotion(a,b) {
  assert.deepEqual(a.opening,b.opening);
  const ticks=Math.min(a.points.length,b.points.length);
  assert.ok(ticks>0 && a.first && !b.first);
  if (a.first>1) assert.deepEqual(a.points[a.first-2],b.points[a.first-2]);
  const live=a.points[ticks-1], off=b.points[ticks-1];
  const gap=Math.hypot(live.x-off.x,live.y-off.y);
  let differencePath=0, x=0, y=0;
  for(let i=0;i<ticks;i++) {
    const dx=a.points[i].x-b.points[i].x, dy=a.points[i].y-b.points[i].y;
    differencePath+=Math.hypot(dx-x,dy-y);
    x=dx; y=dy;
  }
  return {ticks,liveTicks:a.points.length,offTicks:b.points.length,first:a.first,opening:a.opening,live,off,gap,differencePath};
}

export async function surveyThrust(settings,{ticks,count,offset=0,ids}) {
  const {population,paths}=await run(settings,ticks);
  const active=paths.filter(a=>a.first && a.first<=Math.min(ticks,120) && a.points.length>=a.first);
  const draw=mulberry32(settings.seed^0x4174bd12);
  for (let i=active.length-1;i>0;i--) {
    const j=Math.floor(draw()*(i+1));
    [active[i],active[j]]=[active[j],active[i]];
  }
  const sample=[];
  const selected=ids ? ids.map(id=>paths.find(a=>a.opening.id===id)) : active.slice(offset,offset+count);
  for (const a of selected) {
    assert.ok(a?.first && a.points.length>=a.first,'Requested body must have fired and survived its first stroke');
    const control=await run(settings,ticks,a.opening.id);
    assert.ok(control.withheld>0);
    sample.push(pairedMotion(a,control.paths[0]));
  }
  const cohort=paths.map(a=>({...a.opening,first:a.first,ticks:a.points.length,end:a.points.at(-1)}));
  return {...settings,ticks,population,eligible:active.length,cohort,sample};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const defaults={seed:'1321',scale:'4',habitat:'tidelands',rules:String(CURRENT_RULES),ticks:'600',count:'12',offset:'0',ids:''};
  const {values:v}=parseArgs({options:Object.fromEntries(Object.entries(defaults).map(([k,value])=>[k,{type:'string',default:value}]))});
  const {habitat}=v;
  const [seed,scale,rules,ticks,count,offset]=['seed','scale','rules','ticks','count','offset'].map(k=>Number(v[k]));
  assert.ok([seed,scale,rules,ticks,count,offset].every(n=>Number.isSafeInteger(n)&&n>=0)
    &&seed<=0xffffffff && rules>=194 && rules<=CURRENT_RULES && ticks>0 && browserScales(habitat).includes(scale));
  const ids=v.ids ? v.ids.split(',').map(Number) : undefined;
  console.log(JSON.stringify(await surveyThrust({seed,scale,habitat,rules},{ticks,count,offset,ids})));
}
