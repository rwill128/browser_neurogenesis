// What would have happened without ONE applied motor impulse? Re-run the
// complete world from before first sight, with ordinary training throughout.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { trialRun } from './replay-foraging.mjs';
import { trackEncounter } from './audit-acquisition.mjs';
import { reversedInput } from '../sim-server/public/observatory/foodBearing.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { BODY_MAP_RULES } from '../sim-server/public/full-sim/js/classes/bodyMap.mjs';

const motor = p => p.nodeType === N.JET || p.nodeType === N.SWIMMER;
const port = p => p.policyOrigin+'/'+p.nodeType+(p.nodeType===N.JET?'/JET/0':'/SWIMMER/0');

// An inherited command may already be active at the fork. Mark its
// issuance unknown, and follow the same physical cell until its next draw.
function watch(w,b,item,mode,pulse,film) {
  const grid=w.state.spatialGrid, first=item.first;
  const witness=trackEncounter(first,film), {input,bite}=witness;
  const draws=new WeakMap(), eyes=new Set(), pushes=[], seen=[], omitted=[];
  let sightTick=-1, object, chosen, mouth, poseTicks=0;
  const cell=p=>b.massPoints.indexOf(p)+1;
  const observer={
    bite(){},
    sight(body,eye,particle) {
      if (body!==b) return;
      if (w.tick!==sightTick) { eyes.clear(); sightTick=w.tick; }
      if (w.tick===first.tick && cell(eye)===first.cell) object=particle;
      if (object===particle) eyes.add(eye);
    },
    decision(brain,values) {
      if (brain.softBody!==b) return;
      const nd=brain.brainNode.neuronData;
      if (mode==='pose' && nd.bodyMapWidth) {
        for (let j=nd.motionStart-nd.bodyMapWidth;j<nd.motionStart;j++)
          if (nd.policyLayout.inputs[j].startsWith('pose/')) values[j]=0;
        poseTicks++;
      }
      if (mode==='reversed' && eyes.size && sightTick===w.tick) {
        const changed=reversedInput(brain,values,[...eyes]);
        assert.ok(changed);
        for(let j=0;j<values.length;j++) values[j]=changed[j];
      }
      return ()=>{
        for (const a of nd.currentFrameActionDetails) {
          const name=nd.policyLayout.outputs[a.outputIndex];
          if (!name.endsWith('/JET/0') && !name.endsWith('/SWIMMER/0')) continue;
          const p=b.massPoints.find(p=>motor(p) && port(p)===name);
          assert.ok(p);
          draws.set(p,w.tick);
        }
      };
    },
  };
  witness.input=(world,body)=>{
    input(world,body);
    assert.equal(witness.particle,object,'Enrollment did not reproduce the exact sighting');
    if (sightTick===w.tick && eyes.size) seen.push({tick:w.tick,eyes:[...eyes].map(cell)});
  };
  witness.selectEye=p=>sightTick===w.tick && eyes.has(p);
  witness.bite=(world,p,particle,amount)=>{
    if (particle===object && mouth===undefined) mouth=cell(p);
    bite(world,p,particle,amount);
  };
  witness.omitPush=(world,body,p)=>{
    if (!pulse || w.tick<pulse.tick) return false;
    if (w.tick===pulse.tick && cell(p)===pulse.cell) {
      chosen=p;
      assert.equal(draws.get(p)??null,pulse.draw,'Different command at intervention');
    }
    if (chosen!==p || (mode==='single' && w.tick!==pulse.tick) || (draws.get(p)??null)!==pulse.draw)
      return false;
    omitted.push(w.tick);
    return true;
  };
  const observeRecoil=(body,p,x,y,turn)=>{
    if (body===b) pushes.push({tick:w.tick,cell:cell(p),draw:draws.get(p)??null,jet:p.nodeType===N.JET,
      locus:p.policyOrigin,x,y,turn});
  };
  assert.ok(!('observeFood' in grid) && !('observeRecoil' in grid));
  Object.defineProperties(grid,{observeFood:{value:observer,configurable:true},
    observeRecoil:{value:observeRecoil,configurable:true}});
  return {witness,finish:()=>({pushes,seen,omitted,mouth,poseTicks,target:witness.record})};
}

export async function auditStrokes({source,header,gpu=false,film=false,controlsOnly=false},report) {
  const {start,ticks,origin,cohort,initial,end,seed,scale,rules}=header;
  assert.ok(rules>=111 && cohort?.length===1 && !header.screen && [origin,start,ticks].every(Number.isSafeInteger)
    && origin>=0 && start>=origin && ticks>0 && Number.isSafeInteger(start+ticks));
  const [item]=cohort, {id,first}=item;
  assert.equal(first.tick,start+1);
  const settings={gpu,maxScale:MAX_HEADLESS_SCALE};
  const original=await readWorld(source,undefined,settings), blocks=[];
  let width,height;
  try {
    assert.equal(!!original.fluid.solver,!!gpu,'Match solver to save');
    assert.deepEqual([original.seed,original.scale,original.rules,original.tick],[seed,scale,rules,origin]);
    ({width,height}=original);
    while(original.tick<start) await advance(original,gpu);
    assert.equal(await digest(original,blocks),initial,'Different world at first sight');
  } finally { original.dispose(); }
  await report({seed,scale,rules,width,height,start,ticks,initial,end,id,first,film,controlsOnly});
  async function run(mode,pulse) {
    let trace;
    const open=async()=>{
      const w=await loadFrames(ReadableStream.from(blocks),undefined,settings);
      try {
        trace=watch(w,w.living.get(id),item,mode,pulse,film);
        return w;
      } catch(e) { w.dispose(); throw e; }
    };
    const options={id,ticks,gpu,get witness(){return trace.witness;}};
    const stats=await trialRun(open,options,{key:seed,policy:'online',vision:mode==='hidden'?'blank':'accurate',
      noRecoil:mode==='drift'},null,header);
    if (mode==='live') assert.equal(stats.endHash,end,'Instrumented world diverged');
    const row={mode,pulse,stats,...trace.finish()};
    assert.equal(stats.impulses,row.pushes.length);
    if(pulse) {
      assert.equal(row.omitted[0],pulse.tick);
      assert.equal(stats.suppressed,row.omitted.length);
      if(mode==='single') assert.equal(stats.suppressed,1);
    }
    await report(row);
    return row;
  }
  const live=await run('live');
  for (const mode of ['hidden','reversed','drift']) await run(mode);
  if (rules>=BODY_MAP_RULES) await run('pose');
  if (controlsOnly) return;
  const grouped=new Map();
  for(const push of live.pushes) {
    if (live.target.caught!==null && push.tick>live.target.caught) break;
    const key=JSON.stringify([push.locus,push.jet,push.draw]);
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key).push(push);
    await run('single',push);
  }
  // A command assay removes all applications until resampling, even if
  // a delayed catch changes how many strokes the animal lives to apply.
  for (const list of grouped.values()) if (list.length>1) await run('command',list[0]);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{resume:{type:'string'},study:{type:'string'},
    'native-gpu':{type:'boolean'},film:{type:'boolean'},'controls-only':{type:'boolean'},help:{type:'boolean'}}});
  if(!v.resume || !v.study || v.help) {
    console.error('node scripts/audit-strokes.mjs --resume START.ngz --study first-SEED/ID.jsonl [--native-gpu --film --controls-only]');
    if(!v.help) process.exitCode=1;
  } else {
    const input=createReadStream(v.study);
    let header;
    try { for await (const line of createInterface({input})) {header=JSON.parse(line);break;} }
    finally { input.destroy(); }
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    await auditStrokes({source:v.resume,header,gpu,film:!!v.film,controlsOnly:!!v['controls-only']},
      row=>console.log(JSON.stringify(row)));
  }
}
