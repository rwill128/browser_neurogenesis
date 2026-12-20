import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_SLOT, traceAt, traceResponse, traceUpkeep } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { membraneUpkeep } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { FOOD_YIELD } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { releaseFoodTrace } from '../../sim-server/public/observatory/foodTrace.mjs';
import { membraneSignals } from '../../sim-server/public/observatory/membraneSampleView.mjs';
import { inspectView, packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const near = (x,y) => assert.ok(Math.abs(x-y) < 1e-7, x+' vs '+y);
const start = async (t, rules=131) => {
  const w = await createBasin({ rules, seed:5417, habitat:'archipelago', scale:1, gpu:false });
  t.after(() => w.dispose());
  return w;
};

test('remaining edible stock releases one passive trace across both seams without spending food', () => {
  const a = new Float32Array(12);
  const water = {scaleX:2,scaleY:3,foodTrace:a,IX:(x,y) => (x+8)%4+4*((y+6)%3)};
  const p = {pos:{x:0,y:0},life:1,planktonEnergy:FOOD_YIELD,foodFraction:.25};
  const q = {pos:{x:8,y:9},life:2,detritusEnergy:.75*FOOD_YIELD,foodFraction:.5};
  const food = [p,q,{...p,life:0},{...q,isEaten:true},{...p,foodFraction:0}];
  const keep = structuredClone(food);
  releaseFoodTrace(water,food);
  assert.deepEqual(food,keep);
  for(const [i,v] of a.entries()) near(v,[0,3,8,11].includes(i) ? .01 : 0);
  near(traceAt(water,-1,-1.5),.01);
  near(traceAt(water,8,9),.01);
  near(traceAt(water,2,1.5),.005);
  near(traceAt(water,4,5),0);
  a.fill(0);
  releaseFoodTrace(water,[{...q,pos:{x:1,y:1.5},detritusEnergy:1e6}]);
  assert.equal(a[0],1);
  assert.equal(a.slice(1).reduce((x,y)=>x+y),0);
});

test('receptors have a maintenance cost, saturate and are shielded by coating', () => {
  const g = {breadth:.7,plasticity:.4};
  assert.equal(membraneUpkeep({...g,chemoreception:0}),membraneUpkeep(g));
  for(const d of [.1,.5,1]) near(membraneUpkeep({...g,chemoreception:d})-membraneUpkeep(g),traceUpkeep(d));
  assert.equal(traceUpkeep(1),.06);
  assert.equal(traceResponse(1,0,0),0);
  assert.equal(traceResponse(0,1,0),0);
  near(traceResponse(.024,.5,0),.5);
  near(traceResponse(.024,.5,1),1/6);
  assert.ok(traceResponse(1,1,0)-traceResponse(.99,1,0)<traceResponse(.01,1,0));
});

test('the measured trace is the pre-motion input. A new film cannot invent it from the water', async t => {
  const w = await start(t), b = w.living.get(3);
  const water = w.fluid.foodTrace;
  for(let i=0;i<water.length;i++) water[i] = (i%17)/120;
  const before = b.massPoints.map(p=>[traceAt(w.fluid,p.pos.x,p.pos.y),p.shell ?? 0]);
  const opening = packView(w,3).packet;
  assert.equal(opening.traceBodies,undefined);
  w.step();
  const packet = packView(w,3).packet;
  const sample = packet.detail.development.membraneSample;
  const input = b.brain.brainNode.neuronData.pendingState;
  const {cells,density} = sample.trace;
  assert.equal(density,b.surfaceGenes.chemoreception);
  for (const [i,row] of cells.entries()) {
    if (sample.cells[i][0] === NodeType.EYE) assert.equal(row,null);
    else {
      const expected = input[input.length - (cells.length-i)*ORGAN_INPUTS + TRACE_SLOT];
      assert.deepEqual(row,[expected,...before[i]]);
      assert.equal(expected,traceResponse(before[i][0],density,before[i][1]));
    }
  }
  const spans = w.population.flatMap(body => {
    const sample = inspectView(w,body.id).development.membraneSample;
    if(!sample?.trace) return [];
    const v = sample.trace.cells.filter(Boolean).map(a=>a[0]);
    return [[body.id, Math.max(...v)-Math.min(...v)]];
  }).filter(([,d])=>d>=.01).sort((a,b)=>b[1]-a[1]).slice(0,12);
  assert.ok(spans.length);
  assert.deepEqual(packet.traceBodies,spans.map(([id])=>id));
  const v = unpackView(packet);
  assert.deepEqual(v.traceBodies,packet.traceBodies);
  assert.equal(unpackView(opening,v).traceBodies,undefined);
  for(const bad of [null,[],[1,1],[-1],['3'],Array(13).fill(1)]) {
    assert.throws(()=>unpackView({...packet,traceBodies:bad}),/Invalid food trace/);
  }
  water.fill(0);
  assert.deepEqual(inspectView(w,3).development.membraneSample,sample);
  const render = data => membraneSignals(data,131,w.tick,3).html;
  assert.match(render(sample),/Receptor density/);
  assert.match(render(sample),/Show on map/);
  for(const trace of [{cells,density:NaN},{cells:[],density},{cells:cells.map(()=>['<img>',0,0]),density}]) {
    const html = render({...sample,trace});
    assert.doesNotMatch(html,/Receptor density|<img>/);
    assert.match(html,/Nutrients/);
  }
});

for (const rules of [130,131]) test('R'+rules+' resumes immediately before a fluid step and rejects corrupt trace planes', async t => {
  const w = await start(t,rules);
  for (let i=0;i<11;i++) w.step();
  const q = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>q.dispose());
  assert.equal(await digest(q),await digest(w));
  if (rules===131) {
    assert.ok(w.fluid.foodTrace.some(v=>v>0));
    assert.deepEqual(q.fluid.foodTrace,w.fluid.foodTrace);
    assert.equal(packView(q,3).packet.traceBodies,undefined);
  } else {
    assert.equal(q.fluid.foodTrace,undefined);
    assert.equal(q.population[0].surfaceGenes.chemoreception,undefined);
  }
  for(let i=0;i<17;i++) { w.step(); q.step(); }
  assert.equal(await digest(q),await digest(w));
  if(rules===131) for(const bad of [NaN,Infinity,-.0001,1.01]) {
    q.fluid.foodTrace[2] = bad;
    await assert.rejects(loadFrames(checkpointFrames(q),undefined,{gpu:false}),/Invalid/);
  }
});
