// node scripts/replay-renewal.mjs [output.html] [--save <an earlier run's tick 2760 .ngz>]
// Continue the same full native world. Suppression acts on expression in a
// single living animal. Its genes, its offspring and every other cell keep
// their own renewal settings. All bodies and the entire ocean keep moving.
import {readFile,writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {inspectArms,armSite} from '../sim-server/public/observatory/frameArms.mjs';
import {tissueColor,nodeNames} from '../sim-server/public/observatory/tissues.mjs';
import {nativeFlowProvider} from './native-flow.mjs';
import {readWorld} from './run-world.mjs';
import {advance,digest} from './replay-world.mjs';
import {loadFrames,checkpointFrames} from '../sim-server/public/observatory/checkpoints.mjs';

const {values,positionals}=parseArgs({allowPositionals:true,options:{save:{type:'string'}}});
const output=positionals[0]??'docs/renewal.html';
const cases=[
  {id:85,stop:6300,focus:5250,loss:[5379,4654]},
  {id:53,stop:6300,focus:5700,loss:[6159,4825]},
  {id:205,stop:7350,focus:7035,loss:[7145,6938]},
];
const round=x=>Math.round(1000*x)/1000;

function capture(b, tick, identities) {
  const {massPoints:points,springs}=b;
  const pos=b.getAveragePosition();
  const cells=points.map((p,i)=>{
    if(!identities.has(p)) identities.set(p,identities.size);
    return [round(p.pos.x-pos.x),round(p.pos.y-pos.y),round(p.radius),p.nodeType,
      identities.get(p),armSite(b.blueprintPoints,p,i)??null,p.ageTicks,p.maxAgeTicks,round(p.renewedTicks??0)];
  });
  return {tick,cells,links:springs.map(s=>[points.indexOf(s.p1),points.indexOf(s.p2)]),
    arms:inspectArms(b)?.linked??0,energy:round(b.creatureEnergy),cost:round(b.energyCostFromRenewal??0)};
}

function sample(tick, loss) {
  return tick % 15 === 0 || loss.some(t => t === tick || t - 1 === tick);
}

async function simulate(w, {id,stop,loss}, off) {
  try {
    assert.ok(w.rules===143 && w.tick===2760 && w.seed===1321 && w.scale===4 && w.habitat==='archipelago');
    const b=w.living.get(id), frames=[], identities=new Map(), losses=[];
    assert.ok(b && !b.energyCostFromRenewal && b.massPoints.every(p=>!p.renewedTicks),'Select a living, untreated animal');
    const gene=b.surfaceGenes.renewal;
    const start=await digest(w);
    if(off) Object.defineProperty(w.state.spatialGrid,'expressRenewal',{value:(body,g)=>body===b?0:g});
    let birthCount=0, lastBirth=w.births, death=null;
    frames.push(capture(b,w.tick,identities));
    while(w.tick<stop){
      const points=b.massPoints;
      // Assign identities to new tissue before a possible loss.
      if(!death) for(const p of points) if(!identities.has(p)) identities.set(p,identities.size);
      await advance(w,true);
      if(w.births!==lastBirth){
        for(const child of w.population) if(child.observation.tick===w.tick && child.parentBodyId===b.id)birthCount++;
        lastBirth=w.births;
      }
      if(death)continue;
      if(!w.living.has(id)){death=w.tick;continue}
      if(points!==b.massPoints){
        const removed=points.filter(p=>!b.massPoints.includes(p));
        losses.push({tick:w.tick,expired:removed.filter(p=>p.ageTicks-(p.renewedTicks??0)>=p.maxAgeTicks).map(p=>identities.get(p)),
          lost:removed.map(p=>identities.get(p))});
      }
      if(sample(w.tick,loss)) frames.push(capture(b,w.tick,identities));
    }
    assert.equal(gene,b.surfaceGenes.renewal);
    if(off)assert.ok(!b.energyCostFromRenewal);
    const hash=await digest(w);
    console.log(JSON.stringify({id,off,start,hash,death,birthCount,gene,losses,cost:frames.at(-1).cost}));
    return {start,hash,gene,frames,losses,death,birthCount};
  } finally { w.dispose() }
}

// A warm start is an optimization only. Check both the starting digest
// and the events named in the viewer before overwriting a recording.
async function record() {
  const gpu=await nativeFlowProvider();
  const initial=values.save ? await readWorld(values.save,undefined,{gpu}) :
    await createBasin({seed:1321,scale:4,habitat:'archipelago',rules:143,gpu});
  let bytes;
  try{
    while(initial.tick<2760)await advance(initial,true);
    bytes=await new Response(checkpointFrames(initial)).blob();
  }finally{initial.dispose()}
  const open=()=>loadFrames(bytes.stream(),undefined,{gpu});
  for(const job of cases){
    job.actual=await simulate(await open(),job,false);
    job.control=await simulate(await open(),job,true);
  }
}
await record();
for(const {actual,control,stop,loss} of cases){
  assert.equal(actual.start,cases[0].actual.start);
  assert.equal(actual.start,control.start);
  assert.deepEqual(actual.frames[0],control.frames[0]);
  assert.equal(actual.gene,control.gene);
  assert.deepEqual([actual.losses[0].tick,control.losses[0].tick],loss);
  const ticks=[];
  for(let t=2760;t<=stop;t++) if(sample(t,loss)) ticks.push(t);
  for(const r of [actual,control]){
    assert.equal(r.death,null);
    assert.deepEqual(r.frames.map(f=>f.tick),ticks);
    const event=r.losses[0], i=ticks.indexOf(event.tick);
    const ids=f=>f.cells.map(p=>p[4]);
    const before=ids(r.frames[i-1]), after=ids(r.frames[i]);
    assert.deepEqual(before.filter(id=>!after.includes(id)),event.lost);
    assert.deepEqual(event.expired, [stop===7350?2:0]);
  }
}
assert.equal(cases[0].actual.hash,cases[1].actual.hash);
// The captions name specific events and cells. Do not silently keep old
// captions if a different device or a later engine changes their story.
assert.deepEqual(cases.map(({actual,control,focus})=>[actual,control].map(r=>{
  const f=r.frames.find(f=>f.tick===focus);
  return [f.cells.length, f.arms, r.losses[0].lost.length, r.birthCount];
})), [
  [[14,5,1,2],[4,0,1,2]],
  [[10,3,1,1],[2,0,1,0]],
  [[24,2,12,3],[6,0,11,4]],
]);
const json=JSON.stringify({cases,names:nodeNames,colors:nodeNames.map((_,i)=>tissueColor(i))});
const template=await readFile(new URL('renewal.html',import.meta.url),'utf8');
await writeFile(output,template.replace('/*RECORDING*/',json));
