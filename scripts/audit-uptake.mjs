// Compare local receipts at a real decision, then follow individual animals
// chosen by earlier diet and anatomy in independent complete worlds.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { eligible, matchesDiet } from './audit-acquisition.mjs';
import { trialRun } from './replay-foraging.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { compareThrust, previewOutputs } from '../sim-server/public/observatory/foodBearing.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { UPTAKE_RULES, UPTAKE_SLOT, feeder, uptakeSignal } from '../sim-server/public/full-sim/js/classes/uptake.mjs';

export function receipts(brain,input) {
  const body = brain.softBody, names = brain.brainNode.neuronData.policyLayout.inputs, cells = [];
  for (const [i,p] of body.massPoints.entries()) {
    if (!feeder(p.nodeType)) continue;
    const j = input.length - (body.massPoints.length - i)*ORGAN_INPUTS + UPTAKE_SLOT;
    assert.equal(names[j], 'organ/'+p.policyOrigin+'/'+p.nodeType+'/Uptake');
    const amount = p.intakeLastTick ?? 0;
    assert.equal(input[j], uptakeSignal(amount));
    cells.push({cell:i+1, fang:p.nodeType===N.PREDATOR, j, amount, signal:input[j]});
  }
  return cells;
}

// Cyclic reassignment within each tissue class keeps exactly the same
// readings and their sum. A single mouth cannot participate in a swap.
export function intervene(input,cells,mode) {
  let changed = false;
  assert.ok(mode==='mute' || mode==='rotate');
  for (const fang of [false,true]) {
    const group = cells.filter(c=>c.fang===fang);
    for (const [i,c] of group.entries()) {
      const value = mode==='mute' ? 0 : group[(i+1)%group.length].signal;
      if (input[c.j] !== value) changed = true;
      input[c.j] = value;
    }
  }
  return changed;
}

function counter() {
  return {samples:0, decisions:0, changed:0, substantial:0, examples:[]};
}
function probe(brain,input,cells,tick,mode,count) {
  const copy=input.slice();
  if (!intervene(copy,cells,mode)) return;
  count.samples++;
  return compareThrust(brain,copy,event=>{
    const {shift, reversed, reversedAngle, ...rest}=event;
    count.decisions++;
    if (shift>1e-9) count.changed++;
    if (shift>=.05) count.substantial++;
    if (!shift || (count.examples.length===5 && shift<=count.examples.at(-1).shift)) return;
    const id=brain.softBody.id, index=count.examples.findIndex(e=>e.id===id);
    if (index>=0) {
      if (count.examples[index].shift>=shift) return;
      count.examples.splice(index,1);
    }
    count.examples.push({tick,id,cells,shift,control:reversed,controlAngle:reversedAngle,...rest});
    count.examples.sort((a,b)=>b.shift-a.shift);
    if(count.examples.length>5)count.examples.pop();
  });
}

function observer(w,decision) {
  const grid=w.state.spatialGrid;
  assert.ok(!('observeFood' in grid),'Use a dedicated replay world');
  Object.defineProperty(grid,'observeFood',{configurable:true,value:{sight(){},bite(){},decision}});
  return ()=>{delete grid.observeFood};
}

export async function auditUptake(w,ticks,blocks) {
  assert.ok(w.rules>=UPTAKE_RULES && Number.isSafeInteger(ticks) && ticks>0 && Number.isSafeInteger(w.tick+ticks));
  const initial=await digest(w,blocks), start=w.tick;
  const cohort=w.population.filter(b=>eligible(b,{diet:'majority'})).map(b=>({
    id:b.id,exclusive:matchesDiet(b,'exclusive'),reserve:b.creatureEnergy,capacity:b.currentMaxEnergy,
  }));
  const mute=counter(),rotate=counter();
  let mouths=0,fangs=0,contactOnly=0;
  const restore=observer(w,(brain,input)=>{
    const body=brain.softBody;
    let any=false;
    for (const p of body.massPoints) {
      if (p.intakeLastTick>0) {
        any=true;
        if (p.nodeType===N.EATER) mouths++;
        else fangs++;
      } else if (p.feedingContact) contactOnly++;
    }
    if (!any) return;
    const cells=receipts(brain,input), nd=brain.brainNode.neuronData;
    const original=previewOutputs(nd,input);
    const a=probe(brain,input,cells,w.tick,'mute',mute), b=probe(brain,input,cells,w.tick,'rotate',rotate);
    return ()=>{
      assert.deepEqual(nd.rawOutputs,original,'Unchanged preview differed from live decision');
      a(); b?.();
    };
  });
  try {
    for (let i=0;i<ticks;i++) await advance(w,!!w.fluid.solver);
  } finally { restore(); }
  return {seed:w.seed,scale:w.scale,rules:w.rules,start,ticks,initial,end:await digest(w),
    mouths,fangs,contactOnly,mute,rotate,cohort};
}

// An altered branch changes only this individual's incoming readings.
// Leave the physical meal, local touch, energy and training path intact.
export async function followUptake(blocks,study,id,gpu=false) {
  assert.ok(study.cohort.some(c=>c.id===id));
  const arms={};
  for (const mode of ['live','mute','rotate']) {
    let interventions=0;
    const open=async()=>{
      const w=await loadFrames(ReadableStream.from(blocks),undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
      if(mode!=='live') observer(w,(brain,input)=>{
        if(brain.softBody.id!==id) return;
        if(intervene(input,receipts(brain,input),mode)) interventions++;
      });
      return w;
    };
    const row=await trialRun(open,{id,ticks:study.ticks,gpu},
      {policy:'online',vision:'accurate',key:study.seed},null,study);
    if(!interventions) assert.equal(row.endHash,study.end,'Unaltered continuation diverged');
    arms[mode]={...row,interventions};
  }
  return {id,arms};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{resume:{type:'string'},ticks:{type:'string'},'native-gpu':{type:'boolean'},
    follow:{type:'boolean'},expect:{type:'string'},help:{type:'boolean'}}});
  if(!v.resume || v.help) {
    console.log('node scripts/audit-uptake.mjs --resume WORLD.ngz [--native-gpu --ticks 240 --follow --expect END_DIGEST]');
    if(!v.help)process.exitCode=1;
  } else {
    const gpu=v['native-gpu']?await nativeFlowProvider():false,blocks=v.follow?[]:undefined;
    const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    let study;
    try {
      assert.equal(!!w.fluid.solver,!!gpu);
      study=await auditUptake(w,Number(v.ticks??240),blocks);
      if(v.expect)assert.equal(study.end,v.expect);
      console.log(JSON.stringify(study));
    } finally { w.dispose(); }
    if (v.follow) for (const {id} of study.cohort)
      console.log(JSON.stringify(await followUptake(blocks,study,id,gpu)));
  }
}
