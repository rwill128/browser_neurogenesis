import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { feedingTestMask, feedingTests } from '../../sim-server/public/observatory/historyCues.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function start(t,seed=7) {
  const w=await createBasin({seed,rules:139,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  while (w.tick<10) w.step();
  return w;
}

test('feeding tests require attached organs and a mobile propulsor even for a silent controller',async t=>{
  const w=await start(t), b=w.living.get(2);
  const nd=b.brain.brainNode.neuronData;
  assert.equal(feedingTestMask(b),5);
  const parts=[...b.massPoints], masses=parts.map(p=>p.invMass);
  for (const p of parts) if (p.nodeType===N.EATER) p.detached=true;
  assert.equal(feedingTestMask(b),4);
  for (const p of parts) if (p.nodeType===N.JET || p.nodeType===N.SWIMMER) p.invMass=0;
  assert.equal(feedingTestMask(b),0);
  for (const [i,p] of parts.entries()) {p.invMass=masses[i]; p.detached=false;}
  nd.temporal.weights.fill(0);
  assert.equal(feedingTestMask(b),5);
  delete nd.temporal.received;
  assert.equal(feedingTestMask(b),0);
});

test('live, recorded and resumed finders agree without reading recorded geometry',async t=>{
  for (const seed of [7,15]) {
    const w=await start(t,seed), {packet}=packView(w,null);
    const view=unpackDisplay(packet), recording=unpackRecording(packet);
    for (const [key,label,,bit] of feedingTests) {
      assert.ok(filterGroups.some(([group,options])=>group==='Learning' && options.some(([k,v])=>k===key && v===label)));
      const expected=w.population.filter(b=>feedingTestMask(b)&bit);
      for (const world of [w,view,recording]) {
        const matches=observeLife(world,key);
        assert.equal(matches.count,expected.length);
        if (matches.count) assert.ok(expected.some(b=>b.id===matches.body.id));
      }
    }
    assert.ok(recording.population.every(b=>b.shape===null));
    assert.ok(packet.feedingTests.length>0);
    unpackDisplay({...packet,feedingTests:undefined},view);
    assert.equal(view.hasFeedingTests,false);
    assert.ok(view.population.every(b=>!b.feedingTests));
    for (const feedingTests of [[8],[1,1],[9,1],[1,2],[-1],[.5],['1'],null,{},[8*w.population.length+1]])
      assert.throws(()=>unpackRecording({...packet,feedingTests}),/feeding response roster/);
  }
});
