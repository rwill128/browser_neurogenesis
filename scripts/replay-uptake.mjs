// Re-run a single decision three ways in complete worlds. The separate
// link comparisons are previews only and never enter the learning history.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { intervene, receipts } from './audit-uptake.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { UPTAKE_RULES } from '../sim-server/public/full-sim/js/classes/uptake.mjs';
import { compareThrust } from '../sim-server/public/observatory/foodBearing.mjs';
import { startRecoilHistory, inspectRecoil } from '../sim-server/public/observatory/recoilHistory.mjs';

function compareLinks(brain, input, cells, group, publish) {
  const nd = brain.brainNode.neuronData, copy = Object.create(nd);
  const columns = new Set(cells.map(c => c.j));
  if (group === 'core') {
    // Innate core excludes inherited changes acquired by a parent too.
    copy.weightsIH = nd.weightsIH.map((row,h) =>
      row.map((x,i) => columns.has(i) ? nd.innatePolicy.weightsIH[h][i] : x));
  } else {
    // Put only direct history links back at their post-transmission
    // values. Keep every mixed link, running average and current input.
    const s = nd.temporal;
    if (!s?.slots.some(i => columns.has(i)) || s.received === undefined) return;
    const weights = s.weights.slice();
    const stop = s.slots.length * nd.policyLayout.outputs.length / 2;
    for (const [j,i] of s.slots.entries()) if (columns.has(i))
      for (let k=j; k<stop; k+=s.slots.length) weights[k] = s.received?.[k] ?? 0;
    copy.temporal = { ...s, products:s.products, weights };
  }
  // The callback reads the live newly drawn motor samples after the pass.
  const observer = Object.create(brain);
  observer.brainNode = { neuronData:copy };
  return compareThrust(observer,input,publish);
}

function position(w,id) {
  const b = w.living.get(id);
  if (!b) return {tick:w.tick,alive:false};
  const {x,y} = b.getAveragePosition();
  return {tick:w.tick,alive:true,x,y,reserve:b.creatureEnergy,
    eating:b.energyGainedFromEating,prey:b.energyGainedFromPredation,
    motor:b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes};
}

export async function replayMeal(open,{id,tick,ticks,expect}) {
  assert.ok(Number.isSafeInteger(id) && id>=0 && Number.isSafeInteger(tick));
  assert.ok(Number.isSafeInteger(ticks) && ticks>0);
  const result = {id,tick,ticks,arms:{}};
  for (const mode of ['live','rotate','mute']) {
    const w = await open();
    try {
      const stop = w.tick+ticks, grid = w.state.spatialGrid;
      assert.ok(w.rules>=UPTAKE_RULES && Number.isSafeInteger(stop) && w.tick<tick && tick<=stop);
      const initial = await digest(w);
      result.initial ??= initial;
      assert.equal(initial,result.initial);
      assert.ok(!('observeFood' in grid) && startRecoilHistory(w));
      const row = result.arms[mode] = {states:[]};
      const compare = mode==='live';
      let seen = false;
      const decision = (brain,input) => {
        if (brain.softBody.id!==id || w.tick!==tick) return;
        assert.equal(seen,false);
        seen = true;
        const cells = receipts(brain,input);
        assert.ok(cells.some(c=>c.amount>0),'No meal signal at this decision');
        result.cells ??= cells;
        assert.deepEqual(cells,result.cells);
        if (!compare) {
          row.changed = intervene(input,cells,mode);
          return;
        }
        const nd = brain.brainNode.neuronData;
        result.updates = {core:nd.learningUpdates,temporal:nd.temporalUpdates};
        const controls = result.controls = {};
        const callbacks = ['core','direct'].map(key =>
          compareLinks(brain,input,cells,key,event=>{controls[key]=event}));
        for (const key of ['rotate','mute']) {
          const copy = input.slice();
          if (intervene(copy,cells,key))
            callbacks.push(compareThrust(brain,copy,event=>{controls[key]=event}));
        }
        return () => { for (const finish of callbacks) finish?.(); };
      };
      Object.defineProperty(grid,'observeFood',{configurable:true,value:{sight(){},bite(){},decision}});
      while (w.tick<stop) {
        await advance(w,!!w.fluid.solver);
        if (w.tick===tick) {
          assert.ok(seen,'No decision for this animal at the chosen tick');
          const b = w.living.get(id);
          row.pushes = b ? inspectRecoil(b)?.pushes ?? [] : null;
        }
        if ([tick-1,tick,tick+20,stop].includes(w.tick)) row.states.push(position(w,id));
      }
      row.end = await digest(w);
      if (compare && expect) assert.equal(row.end,expect);
      if (!compare && !row.changed) assert.equal(row.end,result.arms.live.end);
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v} = parseArgs({options:{resume:{type:'string'},id:{type:'string'},tick:{type:'string'},
    ticks:{type:'string'},expect:{type:'string'},'native-gpu':{type:'boolean'},help:{type:'boolean'}}});
  if (v.help || !v.resume || !v.id || !v.tick) {
    console.log('node scripts/replay-uptake.mjs --resume WORLD.ngz --id ID --tick DECISION_TICK [--ticks 240 --native-gpu --expect END_DIGEST]');
    if (!v.help) process.exitCode=1;
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const open = () => readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    console.log(JSON.stringify(await replayMeal(open,{id:Number(v.id),tick:Number(v.tick),
      ticks:Number(v.ticks??240),expect:v.expect})));
  }
}
