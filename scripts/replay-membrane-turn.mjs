// Replay one decision of a controller whose direct sensory history uses
// only membranes. Compare all local readings with their common mean at
// three settings of the history links. Nothing changes the actual water.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { membraneSample } from './replay-membrane-sense.mjs';
import { MEMBRANE } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { thrustEffort } from '../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { watchMembranes, lastMembraneSample, forgetMembranes } from '../sim-server/public/observatory/membraneHistory.mjs';
import { startRecoilHistory, inspectRecoil } from '../sim-server/public/observatory/recoilHistory.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

async function measure(w, id, cell, mode, equal, report) {
  const grid = w.state.spatialGrid, body = w.living.get(id);
  assert.ok(body && !('observeFood' in grid) && startRecoilHistory(w));
  const capture = watchMembranes(w);
  let command;
  function decision(brain,input) {
    if (brain.softBody !== body) return;
    const nd = brain.brainNode.neuronData, s = nd.temporal;
    assert.equal(s?.gene.mask, MEMBRANE, 'Select an animal with membrane history alone');
    assert.ok(s.received !== undefined && s.weights.length);
    const p = body.massPoints[cell-1], outputs = nd.policyLayout.outputs;
    const site = p.policyOrigin + '/' + p.nodeType;
    const index = outputs.findIndex(k => k === site+'/JET/0' || k === site+'/SWIMMER/0');
    assert.ok(index >= 0, 'Choose a jet or swimmer on this pose');
    capture(brain,input);
    const sample = lastMembraneSample(w,body);
    const stats = membraneSample(w,body,input,equal);
    const weights = s.weights;
    const inherited = s.received ?? new Float64Array(weights.length);
    if (!report.sample) {
      report.sample = sample;
      report.inputs = stats;
      report.kin = { parent:body.parentBodyId, pollen:body.pollenParentId, policyParent:body.policyParentId, generation:body.generation,
        age:body.absoluteAgeTicks, updates:nd.temporalUpdates, genes:body.surfaceGenes, tuned:body.tunedDepth };
      report.links = { total:weights.length, received:inherited.filter(x=>x!==0).length,
        changed:weights.filter((x,i)=>x!==inherited[i]).length, halfLife:s.gene.halfLife };
    } else {
      assert.deepEqual(stats,report.inputs);
      assert.deepEqual(sample,report.sample);
    }
    if (mode === 'received') s.weights = inherited;
    if (mode === 'none') s.weights = new Float64Array(weights.length);
    return () => {
      s.weights = weights;
      const take = i => {
        const a = nd.currentFrameActionDetails.find(a => a.outputIndex === i);
        assert.ok(a,'Motor is resting or holding its last command');
        const z = motorNoise(w.seed,id,body.absoluteAgeTicks,motorKeys(outputs)[i/2]);
        assert.equal(a.mean + a.stdDev*z,a.sampledAction);
        return a.sampledAction;
      };
      command = { port:outputs[index], effort:thrustEffort(nd,take(index)), angle:brain.heading + take(index+2) };
    };
  }
  Object.defineProperty(grid,'observeFood',{configurable:true,value:{decision, sight(){},bite(){}}});
  try { await advance(w,!!w.fluid.solver); }
  finally { delete grid.observeFood; forgetMembranes(grid); }
  assert.ok(command,'Animal made no decision');
  return { ...command, impulse:inspectRecoil(body)?.pushes.find(p=>p.cell===cell) ?? null };
}

export async function replayMembraneTurn({source,id,cell,tick,gpu=false}) {
  assert.ok([id,cell,tick].every(Number.isSafeInteger) && id>=0 && cell>0);
  const settings={gpu,maxScale:MAX_HEADLESS_SCALE}, frames=[];
  const w=await readWorld(source,undefined,settings);
  const report={rules:w.rules,seed:w.seed,scale:w.scale,id,tick,cell,arms:{}};
  try {
    assert.ok(w.tick < tick);
    assert.equal(!!w.fluid.solver,!!gpu);
    while (w.tick < tick-1) await advance(w,gpu);
    report.start=await digest(w,frames);
    await advance(w,gpu);
    report.end=await digest(w);
  } finally { w.dispose(); }
  for (const mode of ['live','received','none']) {
    const pair = report.arms[mode]={};
    for (const condition of ['local','equal']) {
      const copy=await loadFrames(ReadableStream.from(frames),undefined,settings);
      try {
        assert.equal(await digest(copy),report.start);
        pair[condition]=await measure(copy,id,cell,mode,condition==='equal',report);
        if (mode==='live' && condition==='local') assert.equal(await digest(copy),report.end);
      } finally { copy.dispose(); }
    }
    const {local:a,equal:b}=pair;
    pair.degrees=Math.acos(Math.cos(a.angle-b.angle))*180/Math.PI;
    pair.shift=Math.hypot(a.effort*Math.cos(a.angle)-b.effort*Math.cos(b.angle),
      a.effort*Math.sin(a.angle)-b.effort*Math.sin(b.angle));
  }
  return report;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{resume:{type:'string'},id:{type:'string'},tick:{type:'string'},
    cell:{type:'string'},'native-gpu':{type:'boolean'}}});
  assert.ok(v.resume,'Pass --resume FILE.ngz --id ID --cell NUMBER --tick T [--native-gpu]');
  console.log(JSON.stringify(await replayMembraneTurn({source:v.resume,id:Number(v.id),cell:Number(v.cell),tick:Number(v.tick),
    gpu:v['native-gpu']?await nativeFlowProvider():false})));
}
