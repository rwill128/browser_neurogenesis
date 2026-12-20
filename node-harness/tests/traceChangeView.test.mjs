import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { TRACE_SLOT, traceResponse } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { CHANGE_SLOT } from '../../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { lastMembraneSample, traceChangeExamples } from '../../sim-server/public/observatory/membraneHistory.mjs';
import { membraneSignals } from '../../sim-server/public/observatory/membraneSampleView.mjs';
import { siteMarks, validChanges } from '../../sim-server/public/observatory/traceSiteView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('the finder ranks both signs of the actual neural inputs and the film keeps the baseline used at the decision', async t => {
  const options = { seed:5417, scale:1, habitat:'archipelago', rules:134, gpu:false };
  const w = await createBasin(options), control = await createBasin(options);
  t.after(() => { w.dispose(); control.dispose(); });
  const dir = await mkdtemp(join(tmpdir(),'trace-change-'));
  t.after(() => rm(dir, {recursive:true,force:true}));
  const file = join(dir,'signals.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  const b = w.living.get(3);
  const opening = packView(w,b.id).packet;
  assert.equal(opening.traceChanges,undefined);
  await writer.capture(w);
  const recorded = [undefined], ranked = [undefined];
  for (const level of [.002,.2,0]) {
    const prior = b.massPoints.map(p => p.traceBaseline);
    for (const world of [w,control]) {
      world.fluid.foodTrace.fill(level);
      world.step();
    }
    const packet = packView(w,b.id).packet, sample = packet.detail.development.membraneSample;
    const input = b.brain.brainNode.neuronData.pendingState, { trace } = sample;
    assert.equal(trace.change.memory,b.surfaceGenes.traceMemory);
    assert.ok(validChanges(trace,134));
    assert.ok(b.massPoints.some(p => p.nodeType === N.EYE));
    for (const [i,p] of b.massPoints.entries()) {
      const row = trace.change.cells[i];
      if (p.nodeType === N.EYE) { assert.equal(row,null); continue; }
      const offset = input.length - (b.massPoints.length-i)*ORGAN_INPUTS;
      const response = trace.cells[i][0], baseline = prior[i] ?? response;
      assert.equal(response,input[offset+TRACE_SLOT]);
      assert.deepEqual(row,[baseline,input[offset+CHANGE_SLOT]]);
      assert.equal(row[1],(response-baseline)/(.04+response+baseline));
      assert.equal(Math.sign(row[1]),[0,1,-1][w.tick-1]);
      if (w.tick>1) assert.notEqual(baseline,p.traceBaseline);
    }
    const ids = w.population.map(body => {
      const readings = lastMembraneSample(w,body)?.trace?.change?.cells ?? [];
      return [body.id,Math.max(...readings.filter(Boolean).map(r => Math.abs(r[1])))];
    }).filter(([,peak]) => peak>=.01).sort((a,b) => b[1]-a[1]).slice(0,12).map(([id]) => id);
    assert.equal(ids.includes(3),w.tick>1);
    assert.deepEqual(traceChangeExamples(w),ids);
    assert.deepEqual(traceChangeExamples({...w,tick:w.tick+1}),[]);
    assert.deepEqual(packet.traceChanges,ids.length ? ids : undefined);
    recorded.push(structuredClone(sample));
    ranked.push(packet.traceChanges);
    await writer.capture(w);
    assert.equal(await digest(w),await digest(control));
    if (w.tick===3) {
      const view = unpackDisplay(packet);
      assert.deepEqual(view.traceChanges,ids);
      assert.equal(unpackDisplay(opening,view).traceChanges,undefined);
      assert.throws(() => unpackDisplay({...packet,traceChanges:[3,3]}),/Invalid food trace/);
      trace.change.cells.find(Boolean)[0] = NaN;
      assert.deepEqual(lastMembraneSample(w,b),recorded.at(-1));
    }
  }
  await writer.finish();
  const review = await openReview(new Blob([await readFile(file)]));
  for (const i of [3,0,2,1,3]) {
    const {view,detail} = await review.frame(i);
    applyViewDetail(view,await detail(b.id));
    assert.deepEqual(view.development.membraneSample,recorded[i]);
    assert.deepEqual(view.traceChanges,ranked[i]);
  }
});

function example() {
  const values = [.108,null,.003], cells = values.map(v => v===null ? null : [traceResponse(v,1,0),v,0]);
  const sites = values.map(v => v===null ? null : [0,0,0,v,0]);
  const change = {memory:1,cells:cells.map((c,i) => {
    if (!c) return null;
    const baseline = i===0 ? .8 : .7;
    return [baseline,(c[0]-baseline)/(.04+c[0]+baseline)];
  })};
  return {tick:41,cells:[[N.NEURON,-3,0,2,.1,1,.3],[N.EYE,2,4,2,null,null,null],[N.JET,5,0,2,.2,1,.3]],
    links:[[0,1],[1,2]],trace:{density:1,polarity:.5,sites,cells,change}};
}

const picker = () => ({dataset:{sampleKey:'27/3,6,7',picked:'-1',sense:'change'}});

test('Change highlights the largest absolute departure, keeps the world ring aligned and skips eyes', () => {
  const data = example(), panel = picker(), body = {id:27};
  const view = {rules:134,tick:41,width:600,height:440,buffers:[],selectedId:27,
    living:new Map([[27,body]]),development:{membraneSample:data}};
  const mark = () => siteMarks(view,{x:600,y:0,w:400,h:400,z:6},body,panel.dataset).find(p=>p.selected);
  const absolute = membraneSignals(data,134,41,27);
  assert.match(absolute.html,/Ring around Cell 1/);
  assert.match(absolute.html,/Rim effect &lt;0.001/);
  assert.match(absolute.html,/Change <b [^>]*>\+0\.057/);
  const result = membraneSignals(data,134,41,27,panel);
  assert.equal(result.range,'Δ −0.532');
  assert.match(result.html,/data-sense="change" aria-pressed="true"/);
  assert.match(result.html,/Ring around Cell 3/);
  assert.match(result.html,/Baseline<b>0.700.*Now<b>0.200/s);
  assert.match(result.html,/half-life<br><b>128<\/b> samples/);
  assert.doesNotMatch(result.html,/data-sensor="1"/);
  assert.equal(mark().i,2);
  const map = {}, name = {};
  panel.querySelector = k => k==='.sense-map' ? map : k==='.sense-picker span' ? name : null;
  result.bind(panel);
  panel.onclick({target:{closest:s=>s==='[data-step-cell]' ? {dataset:{stepCell:'1'}} : null}});
  assert.equal(name.textContent,'Cell 1 · Neuron');
  assert.match(map.innerHTML,/\+0\.057/);
  assert.equal(mark().i,0);
  panel.onclick({target:{closest:s=>s==='[data-sensor]' ? {dataset:{sensor:'2'}} : null}});
  assert.equal(mark().i,2);
  assert.match(map.innerHTML,/−0\.532/);
  assert.doesNotMatch(membraneSignals(data,134,41,28,panel).html,/class="sense-change"/);
});

test('legacy or damaged history cannot create an apparent signed signal from a current value', () => {
  const render = (sample,rules=134) => membraneSignals(sample,rules,41,27,picker()).html;
  const old = example();
  delete old.trace.change;
  assert.equal(render(example(),133),render(old,133));
  assert.match(render(old),/sense-placement/);
  for (const corrupt of [a=>a.memory=NaN,a=>a.memory=-1,a=>a.cells.pop(),a=>a.cells[1]=[0,0],
    a=>a.cells[0]=null,a=>a.cells[2][1]=0,a=>a.cells[0][0]='<img>',a=>a.cells[0][1]=Infinity]) {
    const broken = example();
    corrupt(broken.trace.change);
    assert.equal(render(broken),render(old));
  }
});
