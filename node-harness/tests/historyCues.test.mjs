import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTACT, createTemporal, driveTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { organLabels } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { cueForName, historyGroups, sampleCue, withoutCue } from '../../sim-server/public/observatory/historyCues.mjs';
import { inspectResponses, strokeForCue } from '../../sim-server/public/observatory/responses.mjs';
import { runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function start(t,seed,tick) {
  const w=await createBasin({seed,rules:139,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  while (w.tick<tick) w.step();
  return w;
}

test('same-width remodeling follows the material mouth and fang, including nested origins',()=>{
  const mouth={nodeType:1,policyOrigin:'dev/site-2/locus/7/0/1',pos:{x:11,y:12}};
  const fang={nodeType:0,policyOrigin:'locus/7/1',pos:{x:13,y:14}};
  const layout=points=>({
    inputs:['body/0',...points.flatMap(p=>organLabels(p,139).map(name=>
      'organ/'+p.policyOrigin+'/'+p.nodeType+'/'+name))],
    outputs:[0,1,2,3].map(i=>'locus/7/2/5/SWIMMER/'+i),
  });
  const previous=layout([mouth,fang]), gene={mask:CONTACT,rate:.1,halfLife:2,mix:10};
  const source=createTemporal(previous,gene), nd={temporal:source,policyLayout:previous,inputVectorSize:previous.inputs.length};
  const body={massPoints:[mouth,fang],brain:{brainNode:{neuronData:nd}}};
  const first=historyGroups(nd);
  assert.equal(historyGroups(nd),first);
  assert.equal(first.get('mouth').length,1);
  assert.equal(first.get('fang').length,1);
  const offset=2*source.slots.length;
  source.senses[offset+first.get('mouth')[0]]=-.4;
  source.senses[offset+first.get('fang')[0]]=.3;
  assert.deepEqual(sampleCue(body,'mouth',false),{peak:-.4,cell:1,x:11,y:12,signal:'Uptake'});
  assert.equal(withoutCue(source,first.get('fringe')),undefined);
  body.massPoints.reverse();
  nd.policyLayout=layout(body.massPoints);
  nd.temporal=createTemporal(nd.policyLayout,gene,{source,previous,living:true,keepWindow:true});
  assert.equal(nd.temporal.slots.length,source.slots.length);
  assert.notDeepEqual(historyGroups(nd).get('mouth'),first.get('mouth'));
  assert.deepEqual(sampleCue(body,'mouth',true),{peak:-.4,cell:2,x:11,y:12,signal:'Uptake'});
  assert.deepEqual(sampleCue(body,'mouth',false),{peak:0});
  assert.deepEqual(sampleCue(body,'fang',false),{peak:.3,cell:1,x:13,y:14,signal:'Uptake'});
  assert.equal(source.senses[offset+first.get('mouth')[0]],-.4);
  assert.equal(sampleCue(body,'exchange',true),null);
  assert.equal(historyGroups({temporal:createTemporal({...previous,outputs:[]},gene),policyLayout:previous}).size,0);
  for (const name of ['organ/locus/1/1/1/Eye proximity','cmd/locus/1/2/1/Uptake','organ/locus/1/0/11/Uptake'])
    assert.equal(cueForName(name),undefined);
});

// Replay the real forward pass starting from the previous sensory means and
// powers. Identify the omitted slots independently of the inspector's groups.
function forward(nd,before,pattern) {
  const s=nd.temporal, trial={...s,products:s.products,senses:before.slice()};
  const output=nd.weightsHO.map((row,i)=>row.reduce((a,v,j)=>a+v*nd.hiddenState[j],0)+nd.biasesO[i]);
  driveTemporal(trial,nd.pendingState,output,()=>{
    for (const [j,slot] of s.slots.entries())
      if (pattern?.test(nd.policyLayout.inputs[slot])) trial.senses[2*s.slots.length+j]=0;
  });
  return output;
}

for (const [seed,id,parts] of [
  [7,8,{fringe:/\/Mouth fringe$/,mouth:/\/1\/Uptake$/,fang:/\/0\/Uptake$/,
    touch:/\/Contact$/,pressure:/\/(Pressure forward|Pressure lateral|Contact pressure)$/}],
  [15,5,{trace:/\/(Trace change|Food trace)$/,exchange:/\/Membrane response$/}],
]) test('each displayed omission matches an independent mixed forward pass for #'+id,async t=>{
  const w=await start(t,seed,16), b=w.living.get(id), n=b.brain.brainNode.neuronData, s=n.temporal;
  // Give even the quiet channels a prior contrast and distinct coefficients.
  // The sampled inputs, product wiring and all motor draws are the live ones.
  s.senses.fill(.37,0,s.slots.length);
  for (let i=0;i<s.weights.length;i++) s.weights[i]=((i*43)%31-15)/90;
  const before=s.senses.slice();
  w.step();
  const saved=structuredClone(n);
  const info=inspectResponses(b);
  assert.deepEqual(structuredClone(n),saved);
  assert.deepEqual(info.cues,id===5?[...Object.keys(parts),'flow']:Object.keys(parts));
  assert.equal(info.products,8);
  assert.deepEqual(forward(n,before),n.rawOutputs);
  const active=info.rows.filter(row=>row.sample);
  assert.ok(active.some(row=>row.sample.angle!==null && row.sample.interaction>0));
  const actions=new Map(n.currentFrameActionDetails.map(a=>[a.outputIndex,a]));
  for (const [j,pattern] of Object.values(parts).entries()) {
    const outputs=forward(n,before,pattern);
    const draw=i=>{
      const a=actions.get(i);
      return a.sampledAction+(outputs[i]-a.mean);
    };
    for (const {key,sample} of active) {
      assert.equal(sample.parts.length,Object.keys(parts).length);
      const i=n.policyLayout.outputs.indexOf(decodeURIComponent(key.slice('response-'.length)));
      const vector=sample.angle!==null;
      const value=vector?Math.max(0,Math.tanh(draw(i))):1/(1+Math.exp(-draw(i)));
      const turn=vector?actions.get(i+2).sampledAction-draw(i+2):0;
      const shift=turn?Math.hypot(sample.actual-value*Math.cos(turn),value*Math.sin(turn)):Math.abs(sample.actual-value);
      assert.deepEqual(sample.parts[j],{value,turn,shift});
    }
  }
  if (id===8) assert.notDeepEqual(active[0].sample.parts[1],active[0].sample.parts[2]);
});

test('branches record the strongest fresh motor at its decision pose and follow its material key',async t=>{
  const w=await start(t,7,12), other=await start(t,7,12), b=w.living.get(4);
  const {x,y}=b.massPoints[2].pos;
  const ref=await runArm(w,4,1,'ordinary',undefined,true,{cue:'fringe'});
  const alt=await runArm(other,4,1,'history',undefined,true,{cue:'fringe',referenceArm:ref});
  const a=ref.frames[1].stroke, matched=alt.frames[1].stroke;
  const info=inspectResponses(b), [swimmer,jet]=info.rows.filter(row=>row.sample?.angle!=null);
  const part=swimmer.sample.parts[info.cues.indexOf('fringe')];
  assert.ok(part.shift>jet.sample.parts[0].shift && jet.sample.parts[0].shift>0);
  assert.deepEqual(a,{key:'locus/4/2/5/SWIMMER/0',jet:false,x,y,cell:3,effort:swimmer.sample.actual,
    angle:swimmer.sample.angle,muted:part.value,turn:part.turn,shift:part.shift});
  assert.deepEqual(matched,{key:a.key,jet:false,x,y,cell:3,effort:a.muted,angle:a.angle-a.turn});
  const exhaust=strokeForCue(b,'fringe',{key:decodeURIComponent(jet.key.slice('response-'.length))});
  assert.equal(exhaust.angle,jet.sample.angle+Math.PI);
  assert.equal(exhaust.cell,11);

  const moved={...b,massPoints:b.massPoints.slice().reverse()};
  assert.equal(strokeForCue(moved,'fringe',a).cell,b.massPoints.length-2);
  // A replacement at the same location and ordinal must not stand in.
  const replacement={...b,massPoints:b.massPoints.slice()};
  replacement.massPoints[2]={...b.massPoints[2],policyOrigin:'locus/40/2'};
  assert.equal(strokeForCue(replacement,'fringe',a),undefined);
  w.step();
  assert.equal(strokeForCue(b,'fringe',a),undefined); // held command
});
