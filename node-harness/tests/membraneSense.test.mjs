import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MEMBRANE_LABEL, MEMBRANE_SLOT, membraneResponse } from '../../sim-server/public/full-sim/js/classes/membraneSense.mjs';
import { sampleOrganSenses, organLabels } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { validCommands, validCommandColumns } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { MEMBRANE, initialGene, varyGene, coreColumns, checkedTemporalGene, temporalColumns, createTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { auditMembraneDecisions } from '../../scripts/audit-membrane-decisions.mjs';
import { replayMembraneTurn } from '../../scripts/replay-membrane-turn.mjs';

const create = () => createBasin({seed:4093, habitat:'basin', scale:1, gpu:false, rules:128});

test('local membranes sense nutrients, inherited affinity and pressure fit without a maintenance floor',async t=>{
  const w=await create();
  t.after(()=>w.dispose());
  const g={affinity:0,breadth:0};
  assert.equal(membraneResponse(g,1,1,0),0);
  assert.equal(membraneResponse(g,1,1,1),.5);
  assert.ok(membraneResponse(g,1,1,.02)<membraneResponse(g,1,1,.08));
  assert.ok(membraneResponse(g,1,1,.1)>membraneResponse(g,0,1,.1));
  assert.ok(membraneResponse({...g,affinity:1},1,1,.1)>membraneResponse(g,1,1,.1));
  assert.ok(membraneResponse({...g,affinity:1},1,1,2)<membraneResponse(g,1,1,2));
  const b=w.population[0], f=w.fluid, p={nodeType:N.EATER,pos:{x:-.01,y:0}};
  const k=f.IX(f.size-1,0);
  f.depthField[k]=.875; b.nutrientField[k]=.25;
  const read=()=>sampleOrganSenses(b,p,f,null,[],0,0)[MEMBRANE_SLOT];
  assert.equal(read(),membraneResponse(b.surfaceGenes,b.tunedDepth,.875,.25));
  b.nutrientField[k]=0; assert.equal(read(),0);
  b.nutrientField[k]=1;
  Object.assign(p,{nodeType:N.EYE,seesTarget:true,eyeTransmission:.5,eyeDyeIndex:k});
  f.densityR[k]=255; assert.equal(read(),.5);
  assert.equal(organLabels(p,128)[3],'Target R');
  assert.equal(organLabels({nodeType:N.JET},127)[3],'Target R');
  assert.equal(organLabels({nodeType:N.JET},128)[3],MEMBRANE_LABEL);
});

test('the new history gene can be gained and lost, with a 1 in 10 initial interval and versioned bounds',()=>{
  const hist = new Map();
  for(let i=0;i<630;i++){
    const g=initialGene(()=>(i+.5)/630,128);
    hist.set(g.mask,(hist.get(g.mask)??0)+1);
  }
  assert.equal(hist.size,10);
  for(const count of hist.values()) assert.equal(count,63);
  const gene={mask:0,rate:.15,halfLife:3};
  const toggle=g=>varyGene(g,1,()=>.96,128);
  assert.equal(toggle(gene).mask,MEMBRANE);
  assert.equal(toggle(toggle(gene)).mask,0);
  assert.throws(()=>checkedTemporalGene(toggle(gene),127));
  assert.throws(()=>checkedTemporalGene({...gene,mask:512},128));
  assert.equal(checkedTemporalGene({...gene,mask:255},127).mask,255);
});

test('non-eye columns start neutral, follow tissue through growth and transfer learned links without active senses',async t=>{
  const w=await create();
  t.after(()=>w.dispose());
  const b=w.living.get(14), nd=b.brain.brainNode.neuronData, g=nd.temporal.gene;
  assert.equal(g.mask,MEMBRANE);
  const l=nd.policyLayout, core=coreColumns(l), slots=temporalColumns(l,g);
  assert.equal(slots.length,b.massPoints.filter(p=>p.nodeType!==N.EYE).length);
  for(const i of slots) {
    assert.ok(core.includes(i));
    assert.ok(l.inputs[i].endsWith('/'+MEMBRANE_LABEL));
    assert.ok(nd.weightsIH.every(row=>row[i]===0) && nd.innatePolicy.weightsIH.every(row=>row[i]===0));
  }
  const [input,other]=slots, next={inputs:l.inputs.slice(),outputs:l.outputs.slice()};
  [next.inputs[input],next.inputs[other]]=[next.inputs[other],next.inputs[input]];
  const source=nd.temporal;
  source.weights[0]=.71;source.senses[0]=.49;
  const growing=createTemporal(next,g,{source,previous:l,living:true});
  assert.equal(growing.weights[1],.71);
  assert.equal(growing.senses[1],.49);
  const child=createTemporal(next,{...g,keepDirect:.3},{source,previous:l,recordReceipt:true});
  assert.equal(child.received[1],.71*.3);
  assert.equal(child.weights[1],child.received[1]);
  assert.equal(child.senses[1],0);
});

test('a detached policy identifies a complete map and rejects mixed or impossible membrane readings',async t=>{
  const w=await create();
  t.after(()=>w.dispose());
  w.step();
  const b=w.living.get(14),nd=b.brain.brainNode.neuronData,layout=nd.policyLayout;
  const slot=nd.temporal.slots[0];
  assert.ok(validCommands(b,128) && validCommands(b));
  assert.ok(!validCommands(b,127));
  const label=layout.inputs[slot];
  layout.inputs[slot]=label.replace(MEMBRANE_LABEL,'Target R');
  assert.ok(!validCommandColumns(layout,true,undefined,128) && !validCommandColumns(layout,true));
  layout.inputs[slot]=label;
  for(const v of [-.001,1,Infinity,NaN]){
    nd.pendingState[slot]=v;
    assert.ok(!validCommands(b,128) && !validCommands(b));
  }
});

test('a predicted response reproduces the physical command and leaves the full world unchanged',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'membrane-')), source=join(dir,'before.ngz');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const w=await create();
  let r;
  try {
    await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
    r=await auditMembraneDecisions(w,25);
  } finally {w.dispose();}
  const verification=await create();
  try {
    for(let i=0;i<25;i++) verification.step();
    assert.equal(await digest(verification),r.digest);
  } finally {verification.dispose();}
  const a=r.rows[0].best;
  const result=await replayMembraneTurn({source,id:a.id,cell:a.cell,tick:a.tick});
  assert.equal(result.arms.live.shift,a.shift);
  assert.ok(a.shift>.1 && result.arms.live.local.impulse);
  assert.deepEqual(result.arms.received,result.arms.none);
  assert.ok(result.arms.none.shift<.01);
});
