// Test one actual motor decision. Replay the entire environment for each
// condition and compare the preview in the inspector with the real command.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { BEARING_RULES, PRESSURE_FORWARD } from '../sim-server/public/full-sim/js/classes/pressureBearing.mjs';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { thrustEffort } from '../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { comparePressure } from '../sim-server/public/observatory/foodHistory.mjs';
import { startRecoilHistory, inspectRecoil } from '../sim-server/public/observatory/recoilHistory.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

// Undo just the within-life changes to two direct history inputs. Keep
// inherited weights, recurrent connections, products and traces intact.
// Restore the array before this tick's physical consequences are resolved.
function restoreDirect(nd, first) {
  const s=nd.temporal;
  if (s?.received===undefined) return;
  const n=s.slots.length, a=s.slots.indexOf(first), b=s.slots.indexOf(first+1);
  if (a<0 || b<0) return;
  const weights=s.weights;
  const copy=weights.slice();
  let changed=0;
  for (let i=0; i<nd.policyLayout.outputs.length/2; i++) for (const j of [a,b]) {
    const k=i*n+j;
    copy[k]=s.received?.[k] ?? 0;
    if (copy[k]!==weights[k]) changed++;
  }
  s.weights=copy;
  return {changed, finish(){s.weights=weights;}};
}

function pose(w,b,origin) {
  if (!b || !w.living.has(b.id)) return {tick:w.tick,dead:true};
  const p=b.getAveragePosition();
  return {tick:w.tick, x:wrapDelta(p.x-origin.x,w.width), y:wrapDelta(p.y-origin.y,w.height),
    energy:b.creatureEnergy, prey:b.energyGainedFromPredation, food:b.energyGainedFromEating,
    light:b.energyGainedFromPhotosynthesis, reproductiveEvents:b.reproductionEventsCompleted,
    offspring:b.observation.offspring};
}

async function branch(w,id,tick,until,mode,reference) {
  const b=w.living.get(id), grid=w.state.spatialGrid;
  assert.ok(b && !('observeFood' in grid) && startRecoilHistory(w),'Choose a living animal');
  const origin={...b.getAveragePosition()}, row={path:[pose(w,b,origin)]};
  const reset=mode==='received' || mode==='receivedReverse';
  let event;
  function decision(brain,input) {
    if (brain.softBody!==b || w.tick!==tick) return;
    assert.ok(!event);
    const nd=brain.brainNode.neuronData;
    const probe=reference?.event;
    const finish=probe ? undefined : comparePressure(brain,input,result=>{event=result;});
    if (!probe) assert.ok(finish,'No directional input on this decision');
    let saved;
    if (probe) {
      const j=input.length-(b.massPoints.length-probe.source+1)*ORGAN_INPUTS+PRESSURE_FORWARD;
      assert.deepEqual([input[j],input[j+1],input[j-2],brain.heading],
        [probe.forward,probe.lateral,probe.pressure,probe.heading]);
      if (reset) {
        saved=restoreDirect(nd,j);
        assert.ok(saved,'No direct receipt for this input');
        row.changedLinks=saved.changed;
      }
      if (mode==='reverse' || mode==='receivedReverse') {
        input[j]*=-1;
        input[j+1]*=-1;
      } else if (mode==='mute') input[j]=input[j+1]=0;
    }
    return ()=>{
      finish?.();
      saved?.finish();
      event??=probe;
      assert.ok(event,'No fresh thrust command');
      const motor=b.massPoints[event.cell-1];
      const port=motor.policyOrigin+'/'+motor.nodeType+(event.jet?'/JET/0':'/SWIMMER/0');
      const i=nd.policyLayout.outputs.indexOf(port);
      assert.ok(i>=0);
      const action=nd.currentFrameActionDetails.find(a=>a.outputIndex===i);
      const yaw=nd.currentFrameActionDetails.find(a=>a.outputIndex===i+2);
      assert.ok(action && yaw);
      row.command={effort:thrustEffort(nd,action.sampledAction),angle:yaw.sampledAction+brain.heading};
      if (mode==='live') {
        const tissue=b.massPoints[event.source-1];
        row.event={...event,tick,origin:tissue.policyOrigin,type:tissue.nodeType,age:b.absoluteAgeTicks,
          generation:b.generation,updates:nd.learningUpdates,historyUpdates:nd.temporalUpdates};
        assert.deepEqual(row.command,{effort:event.actual,angle:event.angle});
        row.direct=nd.temporal?.received!==undefined && nd.temporal.slots.includes(
          input.length-(b.massPoints.length-event.source+1)*ORGAN_INPUTS+PRESSURE_FORWARD);
      } else if (mode==='reverse') {
        assert.deepEqual(row.command,{effort:event.reversed,angle:event.reversedAngle});
      }
    };
  }
  Object.defineProperty(grid,'observeFood',{configurable:true,value:{sight(){},bite(){},decision}});
  try { await advance(w,!!w.fluid.solver); }
  finally { delete grid.observeFood; }
  assert.ok(event && w.tick===tick,'Decision missing');
  row.recoil=inspectRecoil(b)?.pushes.find(p=>p.cell===event.cell) ?? null;
  row.path.push(pose(w,b,origin));
  while (w.tick<until) {
    await advance(w,!!w.fluid.solver);
    row.path.push(pose(w,b,origin));
  }
  row.end=await digest(w);
  return row;
}

export async function replayPressureBearing({source,gpu=false,id,tick,until}) {
  assert.ok([tick,until,id].every(Number.isSafeInteger) && id>=0 && until>=tick);
  const settings={gpu,maxScale:MAX_HEADLESS_SCALE}, blocks=[];
  const w=await readWorld(source,undefined,settings);
  const report={seed:w.seed,scale:w.scale,rules:w.rules,id,tick,until,arms:{}};
  try {
    assert.ok(w.rules>=BEARING_RULES && w.tick<tick,'Start before the decision under rules 126 or later');
    assert.equal(!!w.fluid.solver,!!gpu);
    while(w.tick<tick-1) await advance(w,gpu);
    report.initial=await digest(w,blocks);
    while(w.tick<until) await advance(w,gpu);
    report.untouched=await digest(w);
  } finally {w.dispose();}
  for (const mode of ['live','reverse','mute','received','receivedReverse']) {
    if (mode.startsWith('received') && !report.arms.live.direct) continue;
    const copy=await loadFrames(ReadableStream.from(blocks),undefined,settings);
    try {
      assert.equal(await digest(copy),report.initial);
      const row=await branch(copy,id,tick,until,mode,report.arms.live);
      if(mode==='live') assert.equal(row.end,report.untouched,'Observer changed the world');
      report.arms[mode]=row;
    } finally {copy.dispose();}
  }
  return report;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{resume:{type:'string'},id:{type:'string'},tick:{type:'string'},
    until:{type:'string'},'native-gpu':{type:'boolean'},help:{type:'boolean'}}});
  if(v.help || !v.resume || !v.tick || !v.id) {
    console.error('node scripts/replay-pressure-bearing.mjs --resume BEFORE.ngz --id ID --tick DECISION [--until END --native-gpu]');
    if(!v.help) process.exitCode=1;
  } else console.log(JSON.stringify(await replayPressureBearing({source:v.resume,id:Number(v.id),tick:Number(v.tick),
    until:Number(v.until??v.tick),gpu:v['native-gpu'] ? await nativeFlowProvider() : false})));
}
