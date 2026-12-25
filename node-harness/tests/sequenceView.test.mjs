import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { inspectSequences } from '../../sim-server/public/observatory/sequenceView.mjs';
import { inspectSites, selectSite } from '../../sim-server/public/observatory/growthSites.mjs';
import { bodyComparison, developmentPanel } from '../../sim-server/public/observatory/development.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

function sample() {
  const stage = (age, from, role) => ({age, from, role, angle:0, length:7, scale:1, rigidLink:false});
  const sequence = {
    stages:[stage(85,-1,N.EYE),stage(230,0,N.EATER),stage(560,0,N.PREDATOR)],
    plastic:false, spread:0, offset:.23, copies:4,
  };
  const id='site-17-0';
  const cell = (site,build,index) => ({
    nodeType: N.EYE, policyOrigin:'dev/'+site+'/'+build+'/'+index+'/0/tip/1/locus',
  });
  const body = {
    absoluteAgeTicks:300, growthEventsCompleted:1,
    growthGenome:{growthProgram:[{op:'GROW',site:{id,sequence}}]},
    growthProgramState:{siteUses:new Map([[id,1]])},
    massPoints:[cell(id,0,0),cell(id,0,1),cell('site-17-01',0,2)], springs:[],
  };
  const data = () => {
    const sites = inspectSites(body);
    sites[0].factor=1;
    return {sequences:inspectSequences(body), sites, rateProfile:{base:.002},
      stage:0,windows:[[0,499],[500,1000]],minEnergy:.6,added:3,lost:0,energy:14};
  };
  return {body, data, sequence, id};
}

const draw = (body, data, pin=null, alive=true) => developmentPanel(body, data, () => '', pin, alive);

test('the sequence displays intended tissues separately from paid steps and surviving cells',()=>{
  const {body,data}=sample(), d=data();
  const key='growth-site-17-0/1', html=draw(body,d,key);
  assert.match(html,/1 of 3 funded/);
  assert.match(html,/2 living/);
  assert.match(html,/Step 2 next/);
  assert.match(html,/Mouth.*Age 230\+ · From step 1/);
  assert.match(html,/Waiting/);
  assert.match(html,/Scheduled/);
  assert.match(html,/Fang or thorn/);
  assert.match(html,/Target of 4 copies/);
  assert.match(html,/data-site="growth-site-17-0\/1" aria-pressed="true"/);
  assert.deepEqual(selectSite(d.sites,key).cells,[0,1]);
  assert.doesNotMatch(html,/per funded attempt|data-site="growth-site-17-0\/2"/);
  assert.equal(d.sites[0].factor,1);
  assert.doesNotMatch(draw(body,d,key,false),/data-site=|2 living/);
  body.massPoints.splice(0,2);
  const after=draw(body,data());
  assert.match(after,/1 of 3 funded/);
  assert.match(after,/0 living/);
  assert.doesNotMatch(after,/data-site="growth-site-17-0\/1"/);
  body.growthProgramState.siteUses.set('site-17-0',3);
  const done=draw(body,{...data(),halted:true});
  assert.match(done,/Growth sequence complete/);
  assert.doesNotMatch(done,/Repeats|One try per visit/);
});

test('random growth rate returns only after a plastic sequence has been funded',()=>{
  const {body,data,sequence,id}=sample();
  sequence.plastic=true;
  sequence.spread=.04;
  const d=data();
  assert.match(draw(body,d),/Turns can vary/);
  assert.doesNotMatch(draw(body,d),/per funded attempt/);
  body.growthProgramState.siteUses.set(id,5);
  sequence.stages[0].role=N.NEURON;
  assert.equal(d.sequences[0].steps[0][2],N.EYE);
  const html=draw(body,data(),'growth-site-17-0/1');
  assert.match(html,/3 of 3 funded/);
  assert.match(html,/per funded attempt/);
  assert.match(html,/Build 1<br>Sequence/);
  d.sequences[0].steps[0][1]='<img>';
  assert.doesNotMatch(draw(body,d),/<img>|Inherited sequence/);
});

test('live worker frames retain the selected sequence and clear it when switching organisms',async t=>{
  const w=await createBasin({seed:1321,scale:1,gpu:false,rules:213,controller:'adaptive'});
  t.after(()=>w.dispose());
  const [first,second]=w.population;
  first.growthGenome.growthProgram[0].site.sequence=sample().sequence;
  delete second.growthGenome.growthProgram[0].site.sequence;
  function viewOf(b,prior){
    const {packet,transfer}=packView(w,b.id,prior?.buffers);
    return unpackView(structuredClone(packet,{transfer}),prior);
  }
  const v=viewOf(first), b=v.living.get(first.id);
  assert.equal(b.growthGenome,undefined);
  assert.match(draw(b,v.development),/0 of 3 funded/);
  assert.match(bodyComparison(b,v.development,nodeNames,true),/birth plan/);
  const next=viewOf(second,v);
  assert.match(draw(next.living.get(second.id),next.development),/growth probabilities/);
  assert.deepEqual(next.development.sequences,[]);
  delete next.development.sequences;
  assert.doesNotMatch(draw(next.living.get(second.id),next.development),/growth probabilities/);
});
