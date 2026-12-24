import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture, issue } from './fixtures/eyeSwimmer.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { inspectEyeResponses, seedEyeResponses } from '../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { eyeResponsePanel } from '../../sim-server/public/observatory/eyeResponseView.mjs';
import { inspectMotorReach, motorReachPanel } from '../../sim-server/public/observatory/motorReach.mjs';
import { motorPanel } from '../../sim-server/public/observatory/motorView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('each eye has its own direction relative to its sighting, distinct from neural changes', () => {
  const body = {massPoints:[{nodeType:N.EYE}, {nodeType:N.EYE}]};
  const old = {index:0, target:'food', signal:0, drive:.7, steer:Math.PI/2, learned:null, inherited:null};
  const a = {...old, radial:.5, lateral:-.5};
  const b = {...old, index:1, target:'body', radial:-.6, lateral:.001, learned:Array(6).fill(.1)};
  const html = eyeResponsePanel(body,[a,b]);
  assert.match(html,/1 · Food[\s\S]*0%[\s\S]*rotate\(-45 12 12\)[\s\S]*Toward \+0.50[\s\S]*Left −0.50/);
  assert.match(html,/2 · Body[\s\S]*Change since birth[\s\S]*Away −0.60[\s\S]*Right \+0.001/);
  assert.match(eyeResponsePanel(body,[{...a, radial:0, lateral:0}]),/Along 0[\s\S]*Across 0/);
  assert.doesNotMatch(eyeResponsePanel(body,[old]),/eye-thrust|Mint/);
  for (const bad of [{radial:1.001},{lateral:NaN},{lateral:'<i>'},{radial:undefined}])
    assert.equal(eyeResponsePanel(body,[{...a,...bad}]),'');
  assert.equal(eyeResponsePanel(body,[old,b]),'');
});

test('a quiet rhythm cannot rule out a stroke from an eye', t => {
  const b = fixture(t,false,false,204);
  seedEyeResponses(b,mulberry32(3),true);
  for (const r of b.dyeReceptors) r.enabled=false;
  Object.assign(b.motionGene,{drive:.25,jetOffset:.5,motionGain:.5,depthDrive:.5,depthMemory:.5,
    trendDrive:.5,trendTurn:.5,gradientDrive:.5,gradientTurn:.5});
  for (const r of b.eyeResponses) Object.assign(r,{radial:0,lateral:0});
  const report = () => inspectMotorReach(b,204);
  assert.ok(report().blocked);
  b.eyeResponses[1].lateral=-.5;
  assert.equal(report().upper,-.5);
  assert.equal(report().blocked,false);
  assert.match(motorReachPanel(report()), /An eye can start/);
  issue(b,0,1);
  assert.ok(b.massPoints[2].currentExertionLevel>0);
  assert.equal(motorReachPanel({...report(),blocked:true}),'');
  assert.equal(motorReachPanel({...report(),bearing:'true'}),'');
  b.eyeResponses[1].lateral=0;
  b.massPoints[2].bodyGain=.9;
  assert.equal(report().blocked,false);
  assert.match(motorReachPanel(report()),/Local sight/);
  b.massPoints[1].detached=true;
  assert.ok(report().blocked);
});

test('touch and local sight comparisons describe rhythm effort before adding the eye push', () => {
  const row={key:'motor-1',index:0,flow:null,command:.4,touch:0,
    contact:{base:0,other:0,command:0,reference:0,without:0,touch:0,tick:1},
    local:{foodGain:.5,bodyGain:0,foldGain:0,sample:{tick:1,command:.3,reference:0,sight:.4,fold:0}}};
  const show = rules => motorPanel([row],row.key,rules,null,2);
  assert.match(show(203),/Actual command/);
  assert.doesNotMatch(show(204),/Actual command|Only the first command/);
  assert.equal(show(204).match(/Rhythm effort/g).length,2);
});

test('the same eye rows survive live detail and recording packets with legacy and new rules', async t => {
  for (const rules of [203,204]) {
    const w=await createBasin({rules,scale:1,seed:1321,habitat:'tidelands',controller:'adaptive',gpu:false});
    t.after(()=>w.dispose());
    w.step();
    const b=w.population.find(b=>b.eyeResponses?.length);
    assert.ok(b);
    const rows=inspectEyeResponses(b);
    const {packet,transfer}=packView(w,b.id);
    const recording=unpackRecording(structuredClone(packet));
    const live=unpackDisplay(structuredClone(packet,{transfer}));
    for (const view of [recording,live]) {
      const {eyeResponses}=view.development;
      assert.deepEqual(eyeResponses,rows);
      const html=eyeResponsePanel(view.living.get(b.id),eyeResponses);
      assert.match(html,/Eye responses/);
      assert.equal(html.includes('eye-thrust'),rules===204);
    }
  }
});
