import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { responseShift, screenResponses, replayResponse, summarizeResponses } from '../../scripts/replay-bite-response.mjs';

test('response compares matched propulsion vectors, preserving idle draws and unmatched schedules',()=>{
  const a={tick:50,motors:[{origin:'site',jet:true,z:1,yaw:2,effort:0,angle:0}]};
  const b=structuredClone(a);
  b.motors[0].angle=Math.PI;
  assert.equal(responseShift(a,b),0);
  a.motors[0].effort=.5;
  b.motors[0].effort=.7;
  assert.equal(responseShift(a,b),1.2);
  b.motors[0].yaw=1;
  assert.equal(responseShift(a,b),null);
  assert.equal(responseShift(a,{...a,tick:51}),null);
  assert.equal(responseShift(a,null),null);
});

test('one impact, both roles, one silenced pass with an intact physical receipt and renewed sensing',async t=>{
  const open=async()=>{
    const w=await createBasin({seed:7319,rules:136,scale:1,habitat:'basin',gpu:false});
    t.after(()=>w.dispose());
    return w;
  };
  const natural=await open(),w=await open(),checkpoints=[];
  for(let i=0;i<65;i++) natural.step();
  const expected=await digest(natural);
  const {header,rows}=await screenResponses(w,{search:63,ticks:2,checkpoints,expect:expected});
  assert.equal(header.end,expected);
  assert.deepEqual(rows.map(r=>[r.event.tick,r.event.subject,r.event.role]),[[62,8,'attacker'],[62,13,'defender']]);
  assert.equal(header.counts.loaded,2);
  assert.equal(rows[0].event.paid,rows[1].event.paid);
  assert.ok(rows[0].event.paid>0);
  const fork=checkpoints.findLast(c=>c.tick<62);
  for (const row of rows) {
    const {event,ordinary,opening}=row;
    const attacking=event.role==='attacker',origin=attacking?event.fangOrigin:event.targetOrigin;
    for (const mode of attacking?['direction','uptake']:['direction']) {
      const branch=await loadFrames(ReadableStream.from(fork.blocks),undefined,{gpu:false});
      try {
        const r=await replayResponse(branch,fork,row,mode,2);
        assert.ok(r.changed);
        assert.equal(r.read.tick,63);
        assert.deepEqual(r.draw,ordinary.draw);
        assert.equal(r.pair.payments,2);
        assert.ok(r.pair.amount>0);
        const nd=branch.living.get(event.subject).brain.brainNode.neuronData;
        const names=nd.policyLayout.inputs;
        const changed=names.filter((name,i)=>nd.experienceBuffer.at(-1).state[i]!==opening.input[i]);
        const expected=mode==='uptake'?['Uptake']:['Pressure forward','Pressure lateral'];
        assert.deepEqual(changed.map(name=>name.split('/').at(-1)),expected);
        for(const name of changed) {
          assert.ok(name.startsWith('organ/'+origin+'/'));
          assert.equal(nd.experienceBuffer.at(-1).state[names.indexOf(name)],0);
          assert.notEqual(nd.pendingState[names.indexOf(name)],0,'Second contact remains readable');
        }
        for(const key of ['observeFood','observeLoad','observeRecoil']) assert.ok(!(key in branch.state.spatialGrid));
      } finally {branch.dispose();}
    }
  }
});

test('summary retains a blank intervention and excludes unavailable motion and ending reserves',()=>{
  const outcome={pair:{contacts:1,payments:0,amount:0},cell:{contacts:1},death:null,reserve:99,
    read:{tick:9,reading:{vector:null}},motion:null};
  const first={event:{role:'defender'},ordinary:outcome,direction:{...outcome,changed:false,shift:null}};
  const second={event:first.event,ordinary:{...outcome,read:null},
    direction:{...outcome,changed:true,shift:.2,death:17,reserve:null}};
  const result=summarizeResponses([first,second,{event:{role:'attacker'}}],'defender','direction');
  assert.equal(result.n,2);
  assert.equal(result.noDirection,1);
  assert.equal(result.comparable,1);
  assert.equal(result.maxShift,.2);
  assert.equal(result.aliveBoth,1);
  assert.deepEqual(result.survived,[2,1]);
  assert.equal(result.maxReserveChange,0);
});
