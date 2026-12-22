// node scripts/wash-placebo.mjs SAVE A B TICKS NEW_DIR
// node scripts/wash-placebo.mjs --report FOCAL_DIR CONTROL_DIR
// Choose disjoint pairs from a separate one-tick run before seeing any
// subsequent contacts. Never compare descendant IDs across branches.
import assert from 'node:assert/strict';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startChrome } from './webgpu-world.mjs';
import { observe } from './clasp-evolution.mjs';
import { replayWorld } from './grip-exposure.mjs';
import { familyArms,pairReport } from '../node-harness/familyWash.mjs';
import { gripTrial } from '../node-harness/gripTrial.mjs';

function centers(w){
  return {tick:w.tick,width:w.width,height:w.height,sites:w.population.map(b=>{
    const {x,y}=b.getAveragePosition();
    return [b.id,x,y];
  })};
}

export function chooseWashes({tick,width,height,sites},payments,focus){
  const byId=new Map(sites.map(([id,x,y])=>[id,{x,y}]));
  assert(focus.length===2 && focus[0]<focus[1] && focus.every(id=>byId.has(id)));
  const gap=(a,b,size)=>a-b-size*Math.round((a-b)/size);
  const distance=(a,b)=>{
    const p=byId.get(a),q=byId.get(b);
    return Math.hypot(gap(p.x,q.x,width),gap(p.y,q.y,height));
  };
  const all=new Map();
  for(const [time,x,,y,,cost] of payments){
    assert.equal(time,tick+1);
    assert(Number.isFinite(cost)&&cost>0&&x!==y);
    const ids=[x,y].sort((a,b)=>a-b),key=ids.join('/');
    if(!ids.every(id=>byId.has(id)))continue;
    if(!all.has(key))all.set(key,{ids,cost:0,distance:Math.min(...ids.flatMap(a=>focus.map(b=>distance(a,b))))});
    all.get(key).cost+=cost;
  }
  const focal=all.get(focus.join('/'));
  assert(focal,'Both subjects must share a paid wash on the next tick');
  const others=[...all.values()].filter(p=>p.ids.every(id=>!focus.includes(id)));
  others.sort((a,b)=>a.ids[0]-b.ids[0]||a.ids[1]-b.ids[1]);
  assert(others.length,'No other pair washed on this tick');
  const nearest=others.reduce((best,p)=>p.distance<best.distance?p:best);
  const farthest=others.reduce((best,p)=>p.distance>best.distance?p:best);
  const choices={nearest};
  if(nearest!==farthest)choices.farthest=farthest;
  return {tick,alternatives:others.length,focal,choices};
}

async function report(dir,controlDir){
  const read=async (folder,name)=>JSON.parse(await readFile(join(folder,name+'.json'),'utf8'));
  const selection=await read(controlDir,'selection');
  const trials=[];
  for(const mode of familyArms){
    const r=await read(dir,mode);
    assert.equal(r.mode,mode);
    assert(!r.control);
    trials.push(r);
  }
  for(const [name,choice] of Object.entries(selection.choices)){
    assert(['nearest','farthest'].includes(name));
    const r=await read(controlDir,name);
    assert.deepEqual(r.control,choice.ids);
    trials.push(r);
  }
  assert(selection.choices.nearest);
  const result=pairReport(trials);
  assert.deepEqual(result.ids,selection.focal.ids);
  assert.equal(result.firstWash,selection.tick+1);
  assert.equal(result.from,selection.tick);
  for(const r of trials.filter(t=>t.mode==='normal'||t.control)){
    let cost=0;
    for (const {tick,row,radiusP,radiusQ} of r.measure.links) {
      if(tick>result.firstWash)break;
      cost+=2*(row.scrubA*radiusP**2+row.scrubB*radiusQ**2);
    }
    assert(Math.abs(cost-selection.focal.cost)<1e-9,'Different opening payment');
  }
  console.log(JSON.stringify({...result,selection},null,2));
}

export async function run([resume,left,right,count,dir,...extra]){
  if(resume==='--report' && left && right && !count)return report(left,right);
  const ticks=Number(count),focus=[Number(left),Number(right)];
  assert(dir&&!extra.length&&Number.isSafeInteger(ticks)&&ticks>0&&focus.every(Number.isSafeInteger));
  await mkdir(dir);
  const save=(name,data)=>writeFile(join(dir,name+'.json'),JSON.stringify(data),{flag:'wx'});
  const h=await startChrome({resume},{census:centers,intervene:observe});
  let selection;
  try{
    const opening=await h.census();
    const {transfers}=JSON.parse(await h.intervene({ticks:1,history:true,mode:'normal',trace:true}));
    selection=chooseWashes(opening,transfers.payments,focus);
    await save('selection',selection);
    console.log(JSON.stringify(selection));
  }finally{await h.dispose()}
  for(const [name,{ids:control}] of Object.entries(selection.choices)){
    const result=await replayWorld(resume,gripTrial,{focus,control,ticks,measure:ticks,mode:'unclean'});
    assert.equal(result.from,selection.tick);
  for(const r of trials.filter(t=>t.mode==='normal'||t.control)){
    let cost=0;
    for (const {tick,row,radiusP,radiusQ} of r.measure.links) {
      if(tick>result.firstWash)break;
      cost+=2*(row.scrubA*radiusP**2+row.scrubB*radiusQ**2);
    }
    assert(Math.abs(cost-selection.focal.cost)<1e-9,'Different opening payment');
  }
    assert.equal(result.results[0].first,selection.tick+1);
    assert(result.affected>0);
    await save(name,result);
    console.log(name,result.affected);
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run(process.argv.slice(2));
