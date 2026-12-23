import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { segmentTissues, segmentFrame } from '../../sim-server/public/full-sim/js/engine/segmentFrame.mjs';
import { rowOf, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { sectionOf, depthOf } from '../../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { canAttach } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const sections = [8,16,24,32,9,-9,17,-17,25,-25,33,-33].map(segmentSite => ({
  segmentSite, segmentGroup:[0,1,2,2,3][sectionOf({segmentSite})],
}));
const rows = [...new Set(sections.map(rowOf))];
const organs = [N.EYE, N.JET, N.SWIMMER, N.PREDATOR, N.EMITTER, N.NEURON];

test('each distinct row can supply intake and every other row uses the identical organ pool', () => {
  for (const intake of rows) for (const organ of organs) {
    let picks = 0;
    function pick(pool) {
      if (!picks++) {
        assert.deepEqual(pool, rows);
        return intake;
      }
      if (pool === organs) return organ;
      assert.deepEqual(pool, [N.PHOTOSYNTHETIC,N.PHOTOSYNTHETIC,N.EATER]);
      return N.EATER;
    }
    const tissues = segmentTissues(sections,N.NEURON,organs,()=>.5,pick,true,188);
    assert.equal(picks,rows.length+1);
    for (const [i,p] of sections.entries()) {
      assert.equal(tissues[i].nodeType,rowOf(p) === intake ? N.EATER : organ);
      assert.equal(tissues[i],tissues[sections.findIndex(q=>rowOf(q)===rowOf(p))]);
    }
  }
});

test('either end can bear the wider cell, a bare pole or a double pair of limbs', () => {
  const draw = mulberry32(219);
  const widths = new Set(), depths = new Set();
  for (let i=0;i<500;i++) {
    const mesh = segmentFrame(draw,canAttach,188);
    if (!mesh) continue;
    const tail = Math.max(...mesh.sections.map(sectionOf));
    widths.add(Math.sign(mesh.cells[0].radius - mesh.cells[tail-1].radius));
    const depth = n => Math.max(...mesh.sections.filter(p=>sectionOf(p)===n).map(depthOf));
    depths.add(depth(1)+'/'+depth(tail));
  }
  assert.deepEqual(widths,new Set([-1,1]));
  assert.equal(depths.size,9);
});

test('the single reserved neuron can occupy a repeated trunk without converting the whole row', () => {
  const pool = [N.EYE,N.SWIMMER];
  for (const site of sections.filter(p=>!depthOf(p))) {
    let first=true;
    function pick(choices) {
      if (first) {
        first=false;
        assert.ok(choices.includes(site));
        return site;
      }
      return choices[0];
    }
    const result = segmentTissues(sections,N.NEURON,pool,()=>.5,pick,false,188);
    assert.equal(result.filter(t=>t.nodeType===N.NEURON).length,1);
    assert.equal(result[sections.indexOf(site)].nodeType,N.NEURON);
    assert.ok(result.some(t=>t.nodeType===N.PHOTOSYNTHETIC));
  }
});

test('actual Tidelands founders preserve historical bytes and admit new head, trunk and rear combinations', async () => {
  const opts = {scale:4,seed:1321,habitat:'tidelands',controller:'adaptive',gpu:false};
  for (const [rules,hash] of [
    [186,'7a1ce050eaaa154a9946075fdca897fab76d803e92e615d5a1754fec6ef06ff6'],
    [187,'3ae11d719c0815c7cfc072379a205b5b1de419cebc215313908426af27f4759a'],
  ]) {
    const w=await createBasin({...opts,rules});
    try {
      const h=createHash('sha256');
      for(const b of w.population) h.update(encodeBody(b));
      assert.equal(h.digest('hex'),hash);
    } finally { w.dispose(); }
  }
  for (const controller of ['adaptive','genetic','neural']) {
    const w=await createBasin({...opts,controller,rules:188});
    try {
      const seen = new Set();
      for (const b of w.population) {
        const plan=b.blueprintPoints;
        if (!plan[0].segmentSite) continue;
        assert.ok(validPattern(plan,w.rules));
        assert.ok(plan.some(p=>p.nodeType===N.PHOTOSYNTHETIC || p.nodeType===N.EATER));
        if (controller!=='adaptive') assert.equal(plan.filter(p=>p.nodeType===N.NEURON).length,1);
        const last=Math.max(...plan.map(sectionOf));
        for (const p of plan) {
          const end=sectionOf(p)===1?'front':sectionOf(p)===last?'rear':'trunk';
          if (p.nodeType===N.EYE) seen.add('eye '+end);
          if (p.nodeType===N.SWIMMER || p.nodeType===N.JET) seen.add('motor '+end);
        }
      }
      assert.equal(seen.size,6);
      w.step();
      assert.equal(w.state.instabilityTelemetry.totalPhysicsRemoved,0);
    } finally { w.dispose(); }
  }
});
