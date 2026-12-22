import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { TOUCH_RULES as rules } from '../../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import { inspectMotors, motorPanel } from '../../sim-server/public/observatory/motorView.mjs';
import { inspectMotorReach } from '../../sim-server/public/observatory/motorReach.mjs';

const find=w=>observeLife(w,'oppositeTouch');
const jets=b=>b.massPoints.filter(p=>p.nodeType===N.JET);
const fins=b=>b.massPoints.filter(p=>p.nodeType===N.SWIMMER);

test('opposite local touch responses require living motors of the same type and survive backward seeks',async t=>{
  const w=await createBasin({seed:1339,scale:1,habitat:'archipelago',rules,controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const dir=await mkdtemp(join(tmpdir(),'touch-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'motor.ngv'),writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  const b=w.population.find(b=>jets(b).length>=2||fins(b).length>=2);
  assert.ok(b);
  const [a,c]=jets(b).length>=2?jets(b):fins(b);
  const set=(p,n)=>b.blueprintPoints.find(q=>q.policyLocus===p.policyOrigin).touchBias=p.touchBias=n;
  await writer.capture(w);
  const empty=packView(w).packet;
  assert.equal(find(w).count,0);
  w.step();
  set(a,1);set(c,-1);
  await writer.capture(w);await writer.finish();
  const {packet}=packView(w);
  assert.deepEqual(packet.oppositeTouch,[w.population.indexOf(b)]);
  const display=unpackDisplay(empty);
  for(const v of [w,unpackRecording(packet),unpackDisplay(packet,display)]){
    assert.equal(find(v).count,1);
    assert.equal(find(v).body.id,b.id);
  }
  assert.equal(find(unpackDisplay(empty,display)).count,0);
  const movie=await openReview(new Blob([await readFile(file)]));
  for(const i of [1,0,1]){
    const {view,detail}=await movie.frame(i);
    assert.equal(find(view).count,i);
    const data=(await detail(b.id)).development;
    const values=data.motors.map(r=>r.touch);
    const html=motorPanel(data.motors,null,rules,data.motorReach);
    if(i){
      assert.ok(values.includes(-1)&&values.includes(1));
      assert.match(html,/Touch −1.000/);
      assert.match(html,/Touch \+1.000/);
    }else assert.equal(new Set(values).size,1);
  }
  for(const oppositeTouch of [[0,0],[-1],['0'],null,[1,0],[w.population.length]])
    assert.throws(()=>unpackRecording({...packet,oppositeTouch}),/Invalid touch response/);
  assert.equal(inspectMotorReach(b,rules).touch,1);
  for(const p of b.massPoints)set(p,-1);
  assert.equal(inspectMotorReach(b,rules).touch,0);
  assert.equal(find(w).count,0);
  assert.equal(inspectMotorReach(b,rules-1).touch,Math.max(0,2*b.motionGene.touch-1));
  const rows=inspectMotors(b);
  assert.doesNotMatch(motorPanel(rows,null,rules-1),/motor-touch/);
  assert.doesNotMatch(motorPanel([{...rows[0],touch:'<script>'}],null,rules),/script/);
});

import { noteTouch, lastTouch } from '../../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import { touchSample } from '../../sim-server/public/observatory/motorView.mjs';

test('a sampled command follows the physical motor and a recording keeps the original observation',async t=>{
  const w=await createBasin({seed:1339,scale:1,habitat:'archipelago',rules,controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const b=w.population.find(b=>fins(b).length);
  const p=fins(b)[0];
  b.motionGene.touch=.75;
  b.blueprintPoints.find(q=>q.policyLocus===p.policyOrigin).touchBias=p.touchBias=-.5;
  w.step();
  noteTouch(p,w.tick,.25,.5,-.5,0);
  assert.equal(lastTouch({...p}),undefined);
  const sample=lastTouch(p);
  const row=inspectMotors(b).find(r=>r.index===b.massPoints.indexOf(p));
  assert.equal(row.touch,-.5);
  const html=touchSample(row,w.tick);
  assert.match(html,/Contact at tick 1/);
  assert.match(html,/Actual command.*0.0%/);
  assert.match(html,/Shared response.*63.5%/);
  assert.match(html,/No local touch.*24.5%/);
  const dir=await mkdtemp(join(tmpdir(),'sample-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'touch.ngv'),writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  await writer.capture(w);await writer.finish();
  noteTouch(p,2,0,.5,-.5,0);
  assert.equal(sample.tick,2);
  assert.equal(row.contact.tick,1);
  const movie=await openReview(new Blob([await readFile(file)]));
  const {detail}=await movie.frame(0);
  const recorded=(await detail(b.id)).development.motors.find(r=>r.index===row.index);
  assert.deepEqual(recorded.contact,row.contact);
  assert.equal(touchSample(recorded,1),html);
  for(const change of [{tick:0},{tick:2},{other:'<svg>'},{reference:0},{command:1},{touch:1},{without:NaN}])
    assert.equal(touchSample({...row,contact:{...row.contact,...change}},1),'');
});
