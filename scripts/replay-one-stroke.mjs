// Follow the command inspected in Archipelago 6113. Alter two motor means
// for one draw. Leave signal adaptation, action noise and future training on.
import assert from 'node:assert/strict';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { coreMean, projectedMean, inspectResponses } from '../sim-server/public/observatory/responses.mjs';
import { FLOW, MEMBRANE, temporalFamily } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { projectProducts } from '../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { thrustEffort } from '../sim-server/public/full-sim/js/classes/commandFeedback.mjs';

const gpu=await nativeFlowProvider();
const file=process.argv[2];
async function start() {
  const w=await createBasin({seed:6113,rules:139,scale:8,habitat:'archipelago',gpu});
  try {
    while (w.tick<599) await advance(w,true);
    return await new Response(saveStream(w)).blob();
  } finally { w.dispose(); }
}
const initial=file ? null : await start();
const masks = {
  actual:()=>false,
  flow:name=>temporalFamily(name)===FLOW,
  chemical:name=>temporalFamily(name)===MEMBRANE,
  both:()=>true,
  trace:name=>/\/(Food trace|Trace change)$/.test(name),
  exchange:name=>name.endsWith('/Membrane response'),
};
let reference;
for (const [name,mute] of Object.entries(masks)) {
  const w=file ? await readWorld(file,undefined,{gpu}) : await loadStream(initial.stream(),undefined,{gpu});
  try {
    assert.deepEqual([w.habitat,w.scale,w.seed,w.rules,w.tick],['archipelago',8,6113,139,599]);
    const b=w.living.get(159), brain=b.brain, nd=brain.brainNode.neuronData;
    const point=b.massPoints[10], port=point.policyOrigin+'/'+point.nodeType+'/SWIMMER/0';
    const index=nd.policyLayout.outputs.indexOf(port);
    assert.ok(index>=0 && nd.temporal.gene.mask===(FLOW|MEMBRANE));
    const forward=brain._propagateBrainOutputs;
    if (name!=='actual') brain._propagateBrainOutputs=function(...args) {
      delete this._propagateBrainOutputs;
      forward.apply(this,args);
      const s=nd.temporal, n=s.slots.length;
      const reduced={...s,products:s.products,senses:s.senses.slice()};
      for (const [j,i] of s.slots.entries())
        if (mute(nd.policyLayout.inputs[i])) reduced.senses[2*n+j]=0;
      if (s.products) projectProducts(s.products,reduced.senses,n,reduced.senses,3*n);
      for (const outputIndex of [index,index+2]) {
        const action={outputIndex}, base=coreMean(nd,action);
        assert.equal(nd.rawOutputs[outputIndex],projectedMean(s,action,base,s.weights));
        nd.rawOutputs[outputIndex]=projectedMean(reduced,action,base,s.weights);
      }
    };
    const loose=()=>b.energyGainedFromEating-(b.observation.seedIntake??0);
    const opening=loose();
    await advance(w,true);
    const find=i=>nd.currentFrameActionDetails.find(a=>a.outputIndex===i);
    const effort=thrustEffort(nd,find(index).sampledAction);
    const angle=find(index+2).sampledAction+brain.heading;
    const row={name,effort,angle,tick600:await digest(w)};
    if (!reference) {
      const reading=inspectResponses(b).rows.find(r=>r.label==='Swimmer 11').sample;
      reference={reading,positions:[]};
    }
    const r=reference.reading;
    const expected=({actual:{value:r.actual,turn:0},both:{value:r.without,turn:r.turn},
      flow:r.omissions[0],chemical:r.omissions[1]})[name];
    if (expected) {
      assert.ok(Math.abs(expected.value-effort)<1e-12);
      assert.ok(Math.abs(r.angle-expected.turn-angle)<1e-12);
    }
    row.maxCenterGap=0;
    for (;w.living.get(b.id)===b && w.tick<1200;await advance(w,true)) {
      const {x,y}=b.getAveragePosition(), j=w.tick-600;
      if (name==='actual') reference.positions.push({x,y});
      const p=reference.positions[j];
      if (p) row.maxCenterGap=Math.max(row.maxCenterGap, Math.hypot(wrapDelta(x-p.x,w.width),wrapDelta(y-p.y,w.height)));
    }
    row.lastTick=w.tick;
    row.died=w.living.get(b.id)!==b;
    row.loose=loose()-opening;
    console.log(JSON.stringify(row));
  } finally { w.dispose(); }
}
