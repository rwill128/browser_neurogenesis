// Count fresh commands at the actual motor sampling point. The second
// command is a same-input calculation. It does not enter the solver.
import { startChrome } from './webgpu-world.mjs';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export async function strokes(w, {ticks,track=[]}) {
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  const {motorFlow}=await import('./full-sim/js/classes/motorFlow.mjs');
  const {expressedTouch}=await import('./full-sim/js/classes/touchResponse.mjs');
  const grid=w.state.spatialGrid;
  if(grid.observeMotorContact||w.rules!==168||!Number.isSafeInteger(ticks)||ticks<1)throw Error('Expected fresh R168 study');
  const from=w.tick, tracked=new Set(track), seen=new Set(), changed=new Set();
  const empty=()=>({contact:0,biased:0,reversed:0,different:0,starts:0,stops:0,water:0});
  const totals=empty(), people=new Map(), trace=[], pending=[];
  const effort=n=>Math.max(0,Math.tanh(n));
  const sign=(b,p)=>expressedTouch(b,p.touchBias);
  function observe(body,p,other,base,touch,command){
    seen.add(body.id);
    totals.contact++;
    if(touch===base&&!tracked.has(body.id))return;
    const reference=effort(other+base);
    if(command!==effort(other+touch)||touch!==sign(base,p))throw Error('Command mismatch');
    let record=people.get(body.id);
    if(!record)people.set(body.id,record={id:body.id,...empty()});
    record.contact++;
    const bump=key=>{record[key]++;totals[key]++};
    if(touch!==base)bump('biased');
    if(touch*base<0)bump('reversed');
    if(command!==reference){
      bump('different');
      changed.add(body.id);
      if(command===0)bump('stops');
      if(reference===0)bump('starts');
    }
    let event;
    if(tracked.has(body.id)||command!==reference&&touch*base<0){
      const opposite=body.massPoints.find(q=>!q.detached&&q.nodeType===p.nodeType&&touch*sign(base,q)<0);
      event={tick:w.tick,id:body.id,slot:body.massPoints.indexOf(p),locus:p.policyOrigin,role:p.nodeType,base,touch,other,
        shell:p.shellHit!=null&&w.tick-p.shellHit<=1,pressure:p.impactLoad,reef:!!p.reefContact,food:!!p.feedingContact,
        command,reference,without:effort(other),opposite:opposite&&[body.massPoints.indexOf(opposite),opposite.policyOrigin,sign(base,opposite)]};
      trace.push(event);
    }
    if(event||command!==reference)pending.push({p,record,event,altered:command!==reference});
  }
  grid.observeMotorContact=observe;
  try{
    for(let i=0;i<ticks;i++){
      w.step();await w.fluid.settled();
      if(!w.fluid.solver)throw Error('Lost GPU');
      for(const {p,record,event,altered} of pending){
        const flow=motorFlow(p);
        if(event)event.flow=flow?{...flow}:null;
        if(altered&&flow&&(flow.x||flow.y)){record.water++;totals.water++}
      }
      pending.length=0;
    }
    return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,totals,seen:seen.size,changed:changed.size,
      tracked:track.map(id=>people.get(id)??{id,...empty()}),trace};
  } finally {delete grid.observeMotorContact}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [resume,n,output,...ids]=process.argv.slice(2);
  const host=await startChrome({resume},{intervene:strokes});
  try{
    const d=await host.intervene({ticks:Number(n),track:ids.map(Number)});
    const hash=createHash('sha256');
    for await(const buf of host.stream(false))hash.update(buf);
    d.digest=hash.digest('hex');
    await writeFile(output,JSON.stringify(d),{flag:'wx'});
    console.log(d.totals,d.seen,d.changed,d.tracked,d.digest);
  }finally{await host.dispose()}
}
