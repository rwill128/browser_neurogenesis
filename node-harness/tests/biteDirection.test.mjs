import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { organLabels } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { directionReading, toothGap, screenDirections, replayDirection, muteDirection } from '../../scripts/replay-bite-direction.mjs';

test('only the two directional inputs on the original material are muted, never an eye or a replacement', () => {
  const tooth = { nodeType:N.PREDATOR, policyOrigin:'locus/1/3' };
  const eye = { nodeType:N.EYE, policyOrigin:'locus/1/0', eyeTargetType:1 };
  const neighbor = { nodeType:N.EATER, policyOrigin:'locus/1/5' };
  for (const cells of [[tooth,eye,neighbor],[neighbor,tooth,eye]]) {
    const keys = ['energy', ...cells.flatMap(p=>organLabels(p,126).map(label=>
      'organ/'+p.policyOrigin+'/'+p.nodeType+'/'+(p === eye ? '1/' : '')+label))];
    const brain = {softBody:{massPoints:cells},brainNode:{neuronData:{policyLayout:{inputs:keys}}}};
    const raw = keys.map((k,i)=>k.endsWith('/Contact') ? 1 : i/100);
    const input = raw.slice(), before = directionReading(brain,input,tooth,false);
    assert.deepEqual(input,raw);
    assert.equal(directionReading(brain,input,eye,true).vector,null);
    assert.equal(directionReading(brain,input,{...tooth},true),null);
    assert.deepEqual(input,raw);
    assert.deepEqual(directionReading(brain,input,tooth,true),before);
    const changed = keys.filter((_,i)=>raw[i]!==input[i]);
    assert.deepEqual(changed, ['organ/locus/1/3/0/Pressure forward','organ/locus/1/3/0/Pressure lateral']);
    for (const k of changed) assert.equal(input[keys.indexOf(k)],0);
    keys[keys.indexOf(changed[0])] = 'optical';
    assert.throws(()=>directionReading(brain,input,tooth,true));
  }
});

test('a projected tooth uses its whole rounded segment across the seam or core radius when unsupported', () => {
  const f = {pos:{x:99,y:1}}, cell = {pos:{x:1,y:49},radius:1};
  const tooth = {ux:1,uy:0,length:4,tip:.5};
  assert.equal(toothGap(tooth,f,cell,100,50),.5);
  cell.pos = {x:4,y:1};
  assert.equal(toothGap(tooth,f,cell,100,50),-.5);
  assert.equal(toothGap({...tooth,tip:0,length:2},f,cell,100,50),2);
});

const basin = (rules=126) => createBasin({seed:7319,scale:1,habitat:'basin',rules,gpu:false});

test('R126 ordinary exposure matches an untouched world. A struck eye is a negative control, not a blinded defender', async t => {
  const w = await basin(), dir = await mkdtemp(join(tmpdir(),'direction-'));
  t.after(async()=>{w.dispose();await rm(dir,{recursive:true,force:true});});
  const source = join(dir,'opening.ngz');
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const initial = await digest(w);
  for (let i=0;i<96;i++) w.step();
  const expect = await digest(w), rows = [];
  await replayDirection({source,search:80,ticks:16,expect},r=>rows.push(r));
  const [header,attacker,eye,second,defender] = rows;
  assert.equal(header.final,expect);
  assert.equal(header.initial,initial);
  assert.deepEqual(header.cohort.map(e=>[e.tick,e.role,e.subject]),
    [[59,'attacker',39],[59,'defender',20],[68,'attacker',8],[68,'defender',13]]);
  assert.ok(attacker.event.paid>0);
  assert.equal(attacker.ordinary.samples.first.tick,60);
  assert.equal(attacker.ordinary.prey.amount,0);
  assert.equal(attacker.ordinary.cell.initialRun,4);
  assert.equal(attacker.ordinary.separation.first,64);
  assert.equal(eye.event.type,N.EYE);
  assert.equal(eye.ordinary.samples.available,0);
  assert.ok(eye.ordinary.samples.pressure>0);
  assert.deepEqual(eye.ordinary,eye.muted);
  assert.deepEqual(second.ordinary.cell,defender.ordinary.cell);
  assert.ok(defender.ordinary.cell.amount>0);
  for (const r of [attacker,second,defender]) {
    assert.deepEqual(r.ordinary.samples.firstDirection,r.muted.samples.firstDirection);
    assert.deepEqual(r.ordinary.firstDraw,r.muted.firstDraw);
    assert.ok(r.ordinary.samples.nonzero>0);
    assert.notEqual(r.ordinary.magnitude,r.muted.magnitude);
    assert.equal(r.ordinary.separation.poses,16);
  }
});

test('refuses earlier worlds, misplaced forks and other tissue without leaving an observer installed', async t => {
  const old = await basin(125), w = await basin(), branch = await basin();
  t.after(()=>{old.dispose();w.dispose();branch.dispose();});
  await assert.rejects(screenDirections(old),/R126/);
  const {header} = await screenDirections(w,{search:60,ticks:1});
  const event = header.cohort[0];
  await assert.rejects(muteDirection(branch,{hash:'wrong'},1,event),/checkpoint/);
  await assert.rejects(muteDirection(branch,{hash:header.initial},1,{...event,target:99}),/original contact/);
  for(const key of ['observeLoad','observeFood','observeRecoil']) assert.ok(!(key in branch.state.spatialGrid));
});
