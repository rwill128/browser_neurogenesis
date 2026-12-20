import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, inspectView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { traceTurnPanel } from '../../sim-server/public/observatory/traceTurnView.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function basin(t, seed=5417) {
  const w = await createBasin({ seed, scale:1, habitat:'archipelago', rules:131, gpu:false });
  t.after(()=>w.dispose());
  return w;
}

// Independent interventions through the real controller. Preserve the
// pre-action state, take the same fresh draw, then read the actual actuator.
async function actual(t, seed, id, tick, cell, average, initial) {
  const w = await basin(t,seed);
  while(w.tick < tick-1) w.step();
  const b=w.living.get(id), grid=w.state.spatialGrid;
  let fired=false;
  Object.defineProperty(grid,'observeFood',{configurable:true,value:{
    sight(){}, bite(){}, decision(brain,input){
      if (brain.softBody!==b) return;
      fired=true;
      const nd=brain.brainNode.neuronData, s=nd.temporal;
      if (average) {
        const columns=[];
        for (const [k,p] of b.massPoints.entries()) if (p.nodeType!==N.EYE)
          columns.push(input.length-(b.massPoints.length-k)*ORGAN_INPUTS+TRACE_SLOT);
        const mean=columns.reduce((v,j)=>v+input[j],0)/columns.length;
        for(const j of columns) input[j]=mean;
      }
      if (initial) {
        assert.notEqual(s.received,undefined);
        s.weights=s.received?.slice() ?? new Float64Array(s.weights.length);
      }
    }
  }});
  w.step();
  assert.ok(fired);
  const p=b.massPoints[cell-1];
  return [p.currentExertionLevel,p.nodeType===N.JET?p.jetData.currentAngle:p.swimmerActuation.angle];
}

for(const [seed,id,tick,jet] of [[5417,3,19,true],[7243,1,35,false]]) {
  test('the four history previews equal issued commands in separate '+(jet?'jet':'swimmer')+' worlds',async t=>{
    const w=await basin(t,seed);
    packView(w);
    while(w.tick<tick) w.step();
    const packet=packView(w,id).packet;
    assert.ok(packet.traceTurns.includes(id));
    const turn=packet.detail.development.membraneSample.turn;
    assert.equal(turn.tick,tick);
    assert.equal(turn.jet,jet);
    assert.equal(turn.cells[turn.cell-1][0],jet?N.JET:N.SWIMMER);
    const reference=await digest(w);
    for (const initial of [false,true]) for(const average of [false,true]){
      const command=await actual(t,seed,id,tick,turn.cell,average,initial);
      assert.deepEqual((initial?turn.received:turn.live)[Number(average)],command);
    }
    const plain=await basin(t,seed);
    while(plain.tick<tick) plain.step();
    assert.equal(await digest(plain),reference);
    assert.equal(inspectView(plain,id).development.membraneSample,undefined);
    const frozen=structuredClone(turn);
    for(let k=0;k<10;k++)w.step();
    assert.deepEqual(turn,frozen);
  });
}

test('old, impossible or mismatched values never draw a turn or contribute markup',async t=>{
  const w=await basin(t);
  packView(w);for(let i=0;i<19;i++)w.step();
  const turn=inspectView(w,3).development.membraneSample.turn;
  const panel=(a,now=19,rules=131)=>traceTurnPanel(a,rules,now);
  assert.match(panel(turn).html,/Initial links/);
  assert.match(panel(turn).html,/opposite the exhaust/);
  assert.ok(panel(turn,198));
  assert.equal(panel(turn,199),undefined);
  assert.equal(panel(turn,18),undefined);
  assert.equal(panel(turn,19,130),undefined);
  assert.doesNotMatch(panel({...turn,received:undefined}).html,/Initial links/);
  for(const patch of [{cell:0},{jet:false},{mean:1},{shift:0},{links:[[0,999]]},
    {cells:[]},{live:[[1,1],[1,1]]},{received:[[1,0],[0,NaN]]},{tick:'<img>'}])
    assert.equal(panel({...turn,...patch}),undefined);
  for(const [i,v] of [[0,'x'],[1,Infinity],[2,NaN],[3,-1],[4,'<img>']]){
    const bad=structuredClone(turn);
    bad.cells[0][i]=v;
    assert.equal(panel(bad),undefined);
  }
});

test('turn finder and its own earlier pose survive view recycling and recorded seeks',async t=>{
  const w=await basin(t), id=3;
  const dir=await mkdtemp(join(tmpdir(),'ng-turn-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'trace.ngv'), writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  const first=packView(w,id).packet;
  await writer.capture(w);
  while(w.tick<19)w.step();
  const packed=packView(w,id).packet, display=unpackDisplay(packed);
  assert.deepEqual(display.traceTurns,[id]);
  for(const ids of [[id,id],[9999999],[],null,['3']])
    assert.throws(()=>unpackDisplay({...packed,traceTurns:ids}),/Invalid food trace/);
  assert.equal(unpackDisplay(first,display).traceTurns,undefined);
  await writer.capture(w);
  const original=structuredClone(packed.detail.development.membraneSample.turn);
  w.step();await writer.capture(w);
  await writer.finish();
  const review=await openReview(new Blob([await readFile(file)]));
  for(const index of [2,0,1,0,2]){
    const {view,detail}=await review.frame(index);
    const target=await detail(id);
    assert.equal(view.traceTurns?.includes(id)??false,index!==0);
    const reading=target.development.membraneSample;
    if(index)assert.deepEqual(reading.turn,original);
    else assert.equal(reading,undefined);
  }
});
