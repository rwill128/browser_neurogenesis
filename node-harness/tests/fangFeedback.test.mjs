import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { organLabels } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { feedback, modes, screenFangs, followFang, replayFeedback } from '../../scripts/replay-fang-feedback.mjs';

test('feedback acts only on the chosen living fang and intended neural columns, even after reordering', () => {
  const f = {policyOrigin:'locus/99/3',nodeType:N.PREDATOR,intakeLastTick:3};
  const peer = {...f,policyOrigin:'locus/99/4'};
  const brain = {softBody:{},brainNode:{neuronData:{policyLayout:{}}}};
  const layout = brain.brainNode.neuronData.policyLayout;
  for (const cells of [[f,peer],[peer,f]]) {
    brain.softBody.massPoints = cells;
    layout.inputs = ['energy',...cells.flatMap(p=>organLabels(p,125).map(k=>'organ/'+p.policyOrigin+'/'+p.nodeType+'/'+k))];
    const base = Array.from(layout.inputs,k=>k.endsWith('/Contact') ? 1 : k.endsWith('/Uptake') ? .75 : .125);
    for (const mode of modes) {
      const u = base.slice(), expected = base.slice();
      const r = feedback(brain,u,f,mode);
      assert.deepEqual(r,{contact:1,pressure:.125,uptake:.75,changed:mode!=='ordinary'});
      for (const [i,name] of layout.inputs.entries()) {
        if (!name.startsWith('organ/locus/99/3/')) continue;
        if (['noTouch','neither'].includes(mode) && /\/(Contact|Contact pressure)$/.test(name)) expected[i]=0;
        if (['noUptake','neither'].includes(mode) && name.endsWith('/Uptake')) expected[i]=0;
      }
      assert.deepEqual(u,expected);
    }
    assert.equal(f.intakeLastTick,3);
    const u = base.slice();
    assert.equal(feedback(brain,u,{...f},'neither'),null);
    f.detached = true;
    assert.equal(feedback(brain,u,f,'neither'),null);
    delete f.detached;
    assert.deepEqual(u,base);
    layout.inputs.reverse();
    assert.throws(()=>feedback(brain,u,f,'neither'));
  }
});

const basin = (rules=125) => createBasin({rules,seed:7319,scale:1,habitat:'basin',gpu:false});

test('real fork excludes the initiating payment, retains unloaded contacts and reproduces a no-observer digest', async t => {
  const dir = await mkdtemp(join(tmpdir(),'fang-feedback-'));
  const source = join(dir,'start.ngz'), w = await basin();
  t.after(async()=>{w.dispose();await rm(dir,{recursive:true,force:true});});
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const bytes = await digest(w);
  for (let k=0;k<90;k++) w.step();
  const expect = await digest(w), rows = [];
  await replayFeedback({source,search:60,ticks:30,expect},r=>rows.push(r));
  assert.equal(rows.length,2);
  const [header,{event,arms}] = rows;
  assert.equal(header.initial,bytes);
  assert.equal(header.final,expect);
  assert.deepEqual([event.tick,event.id,event.prey,event.fang,event.target],[59,39,20,3,4]);
  assert.ok(event.paid>50);
  assert.deepEqual(Object.keys(arms),modes);
  for (const r of Object.values(arms)) {
    assert.equal(r.samples.first.tick,60);
    assert.equal(r.samples.first.contact,1);
    assert.ok(r.samples.first.pressure>0);
    assert.equal(r.samples.first.uptake,event.paid/(event.paid+1));
    assert.equal(r.cell.initialRun,4);
    assert.equal(r.cell.contacts,4);
    assert.equal(r.cell.closing,0);
    assert.equal(r.cell.payments,0);
    assert.equal(r.cell.amount,0);
    assert.deepEqual(r.firstDraw,arms.ordinary.firstDraw);
    assert.ok(r.draws>0 && r.impulse>0 && r.fangPath.length>0);
  }
  assert.equal(arms.ordinary.samples.changed,0);
  assert.equal(arms.noUptake.samples.changed,1);
  assert.ok(arms.noTouch.samples.changed>1);
  assert.notEqual(arms.ordinary.impulse,arms.noTouch.impulse);
  assert.notDeepEqual(arms.ordinary.fangPath,arms.noTouch.fangPath);
});

test('rejects mismatched rules, encounter or reference and cleans up all hooks', async t => {
  const old = await basin(124), w = await basin(), fork = await basin();
  t.after(()=>{old.dispose();w.dispose();fork.dispose();});
  await assert.rejects(screenFangs(old),/R125/);
  await assert.rejects(screenFangs(w,{search:0}),/interval/);
  const header=await screenFangs(w,{search:60,ticks:1});
  const event={...header.cohort[0],target:99};
  await assert.rejects(followFang(fork,{...header,initial:'wrong'},event,'ordinary'),/Different starting/);
  await assert.rejects(followFang(fork,header,event,'ordinary'),/Different opening/);
  for(const key of ['observeLoad','observeRecoil','observeFood']) assert.ok(!(key in fork.state.spatialGrid));
  await assert.rejects(screenFangs(w,{search:1,ticks:1,expect:'wrong'}),/Reference digest/);
});
