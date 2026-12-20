// Check every forecast against the following physical world's rewards.
// Independently age samples by simulation tick. A replaced brain, lost
// action channel or interrupted sequence cannot complete an old trial.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { HORIZON, OUTLOOK_RULES } from '../sim-server/public/full-sim/js/classes/mouthOutlook.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const names = ['zero', 'single', 'predicted', 'credit'];
function score(groups, name, sample) {
  const g = groups[name] ??= { n:0, sum:0, squares:[0,0,0,0], absolute:[0,0,0,0] };
  g.n++;
  g.sum += sample.observed;
  for (let i=0; i<names.length; i++) {
    const error = sample.observed - (sample[names[i]] ?? 0);
    g.squares[i] += error*error;
    g.absolute[i] += Math.abs(error);
  }
}

export async function auditOutlook(w, { ticks, expect }) {
  assert.ok(w.rules >= OUTLOOK_RULES && Number.isSafeInteger(ticks) && ticks > HORIZON+1);
  const start=w.tick, until=start+ticks, grid=w.state.spatialGrid;
  assert.ok(!('observeFood' in grid));
  const records=new WeakMap(), groups={};
  let issued=0, completed=0;
  const observer = { sight(){}, bite(){}, decision(brain) {
    const body=brain.softBody, nd=brain.brainNode.neuronData, e=nd.expectation, o=e?.outlook;
    if (!o || !nd.outputVectorSize) return;
    let state=records.get(nd);
    if (!state || state.at+1!==w.tick || state.n+1!==e.count) {
      state={ queue:[] };
      records.set(nd,state);
    }
    state.at=w.tick;
    state.n=e.count;
    const q=state.queue;
    for (let i=0; i<q.length; i++) {
      const trial=q[i], age=w.tick-1-trial.tick;
      if (!age) trial.fresh=!!nd.currentFrameActionDetails.length;
      else trial.observed += (nd.lastReward-nd.lastForecast) * body.temporalGene.creditDecay ** age;
    }
    if (q.length && q[0].tick+HORIZON+1===w.tick) {
      const trial=q.shift(), r=o.recent;
      // A reset drops in-flight trials even if a replacement settled in
      // time. Count those as incomplete rather than substituting a sample.
      if (r?.at===trial.at) {
        for (const key of ['signal','prior','predicted','single','credit','observed'])
          assert.equal(r[key],trial[key],key+' diverged for #'+body.id+' at '+w.tick);
        completed++;
        const slope=trial.signal-trial.prior;
        score(groups,'all',trial);
        score(groups,trial.fresh?'fresh':'held',trial);
        score(groups,slope>0?'rising':slope<0?'falling':'flat',trial);
        score(groups,trial.room>=32?'room':'limited',trial);
        if (trial.prior>0 && trial.prior<1) score(groups,'repeated',trial);
      }
    }
    if (o.pending && w.tick+HORIZON+1<=until) {
      q.push({ ...o.pending, tick:w.tick, room:e.room, observed:0 });
      issued++;
    }
  }};
  Object.defineProperty(grid,'observeFood',{ configurable:true,value:observer });
  try {
    while(w.tick<until) await advance(w,!!w.fluid.solver);
  } finally { delete grid.observeFood; }
  const end=await digest(w);
  if (expect) assert.equal(end,expect,'The observer changed the world');
  return { seed:w.seed, scale:w.scale, rules:w.rules, start, until, horizon:HORIZON,
    issued, completed, incomplete:issued-completed, names, groups, end };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const { values:v }=parseArgs({ options:{
    resume:{ type:'string' }, ticks:{ type:'string' }, expect:{ type:'string' },
    'native-gpu':{ type:'boolean' },help:{ type:'boolean' },
  } });
  if (!v.resume || v.help) {
    console.error('node scripts/audit-outlook.mjs --resume WORLD.ngz [--ticks 1800 --native-gpu --expect HASH]');
    if (!v.help) process.exitCode=1;
  } else {
    const gpu=v['native-gpu'] ? await nativeFlowProvider() : false;
    const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.equal(!!gpu,!!w.fluid.solver,'Match the checkpoint solver');
      console.log(JSON.stringify(await auditOutlook(w,{ticks:Number(v.ticks??1800),expect:v.expect})));
    } finally { w.dispose(); }
  }
}
