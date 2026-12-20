// Compare ordinary expression, original expression, and expression fixed
// at the split for one sensory history. In every case training continues.
// node scripts/replay-opening-cue.mjs [--native-gpu] SAVE.ngz ID CUE OUT.html
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { readFile,writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { pairedTrial } from '../sim-server/public/observatory/pairedTrial.mjs';
import { historyGroups,receiptCorrection } from '../sim-server/public/observatory/historyCues.mjs';
import { historyTreatment } from '../sim-server/public/observatory/trialView.mjs';
import { approachWindow } from '../sim-server/public/observatory/trialApproach.mjs';
import { trialPage } from '../sim-server/public/observatory/trialExport.mjs';
import { openingFood } from '../sim-server/public/observatory/bearingPursuit.mjs';
import { icon } from '../sim-server/public/observatory/icons.mjs';
import { TRIAL } from '../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';

const {values,positionals}=parseArgs({allowPositionals:true,options:{'native-gpu':{type:'boolean'}}});
const [file,number,cue,output]=positionals, id=Number(number), ticks=120;
assert.ok(output && cue!=='fang' && Number.isSafeInteger(id) && id>=0,
  'Supply [--native-gpu] SAVE.ngz ID CUE OUT.html for a loose-food encounter');
const gpu=values['native-gpu'] ? await nativeFlowProvider() : false;

async function follow(mode) {
  const w=await readWorld(file,undefined,{gpu});
  try {
    const body=w.living.get(id), start=w.tick;
    const brain=body?.brain?.brainNode?.neuronData, state=brain?.temporal;
    const columns=brain && historyGroups(brain).get(cue);
    assert.ok(state?.received!==undefined && columns?.length,'Missing cue or its initial weights');
    const target=openingFood(w,body);
    assert.ok(target,'No intact loose food in the original cue trial radius');
    const particle=w.state.particles[target.index], updates=brain.temporalUpdates;
    const plan=brain.policyLayout, cells=body.massPoints.slice();
    const fixed=mode==='opening' ? state.weights.slice() : state.received;
    const contacts=[], trajectory=[];
    const grid=w.state.spatialGrid;
    assert.ok(!body[TRIAL] && !grid.observeFood);
    if (mode!=='ordinary') body[TRIAL]={project(nd,outputs) {
      const deltas=receiptCorrection({...nd.temporal,received:fixed},columns);
      if (deltas) for (let j=0;j<deltas.length;j++) outputs[2*j]+=deltas[j];
    }};
    let loose=0;
    grid.observeFood={sight(){},contact(){},bite(owner,mouth,p,amount) {
      if (owner!==body || !(amount>0)) return;
      loose+=amount;
      if (p===particle && p.walkKey===target.key && p.walkAge>=target.age)
        contacts.push({tick:w.tick,cell:cells.indexOf(mouth)+1,amount});
    }};
    for (let i=1;i<=ticks;i++) {
      await advance(w,gpu);
      // Fixed coefficients require an unchanged interpretation of slots.
      assert.ok(w.living.get(id)===body && body.brain?.brainNode?.neuronData===brain &&
        brain.temporal===state && brain.policyLayout===plan && body.massPoints.length===cells.length &&
        cells.every((p,j)=>body.massPoints[j]===p),'Controller or anatomy changed during comparison');
      const {x,y}=body.getAveragePosition();
      trajectory.push([x,y,body.creatureEnergy]);
    }
    return {mode,start,target,trajectory,updates:brain.temporalUpdates-updates,contacts,loose};
  } finally { w.dispose(); }
}

const ordinary=await follow('ordinary');
const result=await pairedTrial(await openAsBlob(file),{id,start:ordinary.start,ticks,mode:'receipt',cue},null,gpu);
for (const row of [ordinary,await follow('original'),await follow('opening')]) {
  const {mode,trajectory,target,...summary}=row;
  assert.deepEqual(target,ordinary.target);
  if (mode!=='opening') {
    const arm=result.arms[Number(mode==='original')];
    assert.deepEqual(arm.pursuit.target,target);
    assert.deepEqual(trajectory,arm.frames.slice(1).map(f=>[f.pose.x,f.pose.y,f.reserve]));
    assert.equal(row.contacts[0]?.tick??null,arm.pursuit.caught);
    assert.ok(Math.abs(row.loose-arm.frames.at(-1).loose)<1e-7);
  }
  console.log(JSON.stringify({mode,particle:target.index+1,...summary}));
}
const style=await readFile(new URL('../sim-server/public/observatory/trial.css',import.meta.url),'utf8');
const assets={N,icons:{play:icon('play'),pause:icon('pause')},approach:approachWindow(result),treatment:historyTreatment(cue,true)};
await writeFile(output,trialPage(result,assets,style));
