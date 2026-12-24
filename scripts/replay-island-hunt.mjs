#!/usr/bin/env node
// Re-run a selected journey and verify it against observed positions,
// reserves and income. Save physical links every tick and meshes at 4 Hz.
import {startChrome} from './webgpu-world.mjs';
import {readHunt} from './report-island-hunts.mjs';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

const [dir,out,...args]=process.argv.slice(2);
const [start,stop,...ids]=args.map(Number);
assert.ok(dir&&out&&ids.length&&stop>start&&[start,stop,...ids].every(x=>Number.isSafeInteger(x)&&x>=0),
  'Usage: node scripts/replay-island-hunt.mjs RUN_DIR NEW_FILE.gz CHECKPOINT_TICK END_TICK ID ...');
const {lives,end}=readHunt(dir);
assert.ok(end.tick>=stop);
const {seed,rules,scale,habitat,controller}=end;
const settings={seed,rules,scale,habitat,controller,resume:start?dir+'/'+start+'.ngz':undefined};
const samples=new Map();
for(const id of ids){
  const b=lives.get(id);
  assert.ok(b&&b.born<=stop&&b.last>start,'Subject outside the replay window');
  samples.set(id,new Map(b.path.map(p=>[p.t,p])));
}
const host=await startChrome(settings,{
  async intervene(w,{ids,steps,special}){
    const round=v=>Math.round(v*10);
    if(!w.framesReady){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
      const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
      const {default:config}=await import('./full-sim/js/config.js');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      // Geometry at the end of the tick, for inspecting the next pose.
      // Actual strikes and withdrawals are counted by the event recorder.
      w.tipFrames=b=>b.massPoints.flatMap((p,i)=>{
        if(p.nodeType!==0||p.thorn||p.detached||!tissueActivity(p))return [];
        const tip=projectFang(b,p,config);
        return tip?[[i,round(tip.ux*tip.length),round(tip.uy*tip.length),round(tip.tip)]]:[];
      });
      w.framesReady=true;
    }
    const ticks=new Set(special),frames=[],grips=[];
    for(let i=0;i<steps;i++){
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
      for(const {a,b,p,q,row} of w.state.claspPass.links){
        if(ids.includes(a.id)||ids.includes(b.id))
          grips.push([w.tick,a.id,b.id,row.flow,a.massPoints.indexOf(p),b.massPoints.indexOf(q)]);
      }
      if(w.tick%15&&!ticks.has(w.tick))continue;
      for(const id of ids){
        const b=w.living.get(id);
        if(!b)continue;
        const {x,y}=b.getAveragePosition(),f=w.fluid;
        frames.push({id,t:w.tick,x,y,z:f.depthField[f.IX(Math.floor(x/f.scaleX),Math.floor(y/f.scaleY))],
          prey:b.energyGainedFromPredation,food:b.energyGainedFromEating,
          light:b.energyGainedFromPhotosynthesis,energy:b.creatureEnergy,
          tips:w.tipFrames(b),
          cells:b.massPoints.map(p=>[round(p.pos.x-x),round(p.pos.y-y),round(p.radius),
            p.nodeType===0&&p.thorn?11:p.nodeType]),
          links:b.springs.map(s=>[b.massPoints.indexOf(s.p1),b.massPoints.indexOf(s.p2)])});
      }
    }
    return {frames,grips};
  }
});
const meshes=[],contacts=[];
let checks=0,maxDelta=0;
try{
  assert.equal(host.tick,start);
  for(let t=start;t<stop;t+=1500){
    const steps=Math.min(1500,stop-t),special=new Set();
    for(const id of ids){
      const r=lives.get(id);
      const include=v=>{if(v>t&&v<=t+steps)special.add(v)};
      for(const at of samples.get(id).keys())include(at);
      include(r.last);
      for(const child of r.children)include(child.at);
    }
    const {frames,grips}=await host.intervene({ids,steps,special:[...special]});
    const remaining=new Map(ids.map(id=>[id,new Set([...samples.get(id).keys()].filter(v=>v>t&&v<=t+steps))]));
    for(const f of frames){
      const r=lives.get(f.id);
      assert.ok(f.t>=r.born&&f.t<=r.last,'Lifespan differs');
      const p=samples.get(f.id).get(f.t);
      if(p){
        remaining.get(f.id).delete(f.t);
        checks++;
        assert.equal(f.cells.length,p.cells);
        for(const k of ['x','y','z','energy','light','prey','food']){
          maxDelta=Math.max(maxDelta,Math.abs(f[k]-p[k]));
          assert.ok(maxDelta<=1e-5,'Divergence at '+f.t+' on #'+f.id+' '+k+' '+f[k]+' vs '+p[k]);
        }
      }
    }
    for(const missing of remaining.values())assert.equal(missing.size,0);
    meshes.push(...frames);
    contacts.push(...grips);
    console.log(JSON.stringify({seed,tick:t+steps,checks,maxDelta}));
  }
  assert.ok(checks>0);
  writeFileSync(out,gzipSync(JSON.stringify({settings,start,stop,ids,checks,maxDelta,meshes,contacts})),{flag:'wx'});
}finally{await host.dispose()}
