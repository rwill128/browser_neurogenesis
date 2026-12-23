import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { developFlexors } from '../../sim-server/public/full-sim/js/engine/flexion.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { assay } from '../../scripts/flexion-assay.mjs';

async function basin(t) {
  const w=await createBasin({rules:187,seed:1321,habitat:'tidelands',scale:4,gpu:false,controller:'adaptive'});
  t.after(()=>w.dispose());
  return w;
}
const hinges=b=>b.bends.filter(j=>j.flexor);

test('new joints start together and restore their separate clocks and genetic references',async t=>{
  const w=await basin(t);
  const b=w.living.get(5);
  assert.equal(hinges(b).length,6);
  assert.ok(hinges(b).every(j=>j.flexor.phase===0));
  for(let i=0;i<15;i++)w.step();
  const phases=b=>hinges(b).map(j=>j.flexor.phase);
  assert.ok(new Set(phases(b)).size>1);
  const bytes=encodeBody(b);
  for(const rules of [187,undefined]){
    const restored=decodeBody(bytes,w.state,rules);
    assert.deepEqual(phases(restored),phases(b));
    assert.deepEqual(encodeBody(restored),bytes);
    for(const {c,flexor:f} of hinges(restored)){
      const p=restored.blueprintPoints.find(p=>p.policyLocus===c.policyOrigin);
      assert.equal(f.gene,p.flexGene);
    }
  }
  assert.throws(()=>decodeBody(bytes,w.state,186),/Invalid/);
  for(const corrupt of [f=>f.gene.pace=1.1,f=>f.phase=-1,f=>f.sign*=-1,
    f=>f.gene={...f.gene},f=>f.effort=NaN,f=>f.drive=2]){
    const copy=decodeBody(bytes,w.state,187);
    corrupt(hinges(copy)[0].flexor);
    assert.throws(()=>decodeBody(encodeBody(copy),w.state,187),/Invalid/);
  }
});

test('dormant siblings inherit separate genes and can acquire different local timing',async t=>{
  const w=await basin(t);
  const b=w.living.get(125);
  const genes=b=>b.blueprintPoints.map(p=>p.flexGene);
  const initial=structuredClone(genes(b));
  assert.ok(initial.every(g=>g.strength===0));
  const sibling=(mutate,seed)=>{
    const child={id:-1,parentBodyId:b.id,blueprintPoints:b.blueprintPoints.map(p=>({...p}))};
    developFlexors(child,w.fluid.config,mutate,mulberry32(seed));
    return genes(child);
  };
  const unchanged=sibling(false,42);
  assert.deepEqual(unchanged,initial);
  assert.ok(unchanged.every((g,i)=>g!==genes(b)[i]));
  const variants=Array.from({length:40},(_,i)=>sibling(true,42+i));
  assert.ok(variants.some(v=>v.some(g=>g.strength>0)));
  assert.ok(variants.some(v=>new Set(v.map(g=>g.offset)).size>1));
  assert.deepEqual(variants[0],sibling(true,42));
  assert.deepEqual(genes(b),initial);
});

test('flipping only inherited phase preference reverses propulsion in a still reservoir',async t=>{
  const w=await basin(t);
  const saved=encodeBody(w.living.get(5));
  function run(control) {
    const result=assay(decodeBody(saved,w.state,187),{control});
    assert.equal(result.clamps,0);
    return result;
  }
  const live=run('live'),reverse=run('reverse');
  assert.ok(live.forward<-.15 && reverse.forward>.15);
  assert.ok(live.muscles>0 && reverse.muscles>0);
  assert.ok(run('sync').lengths<.02);
  assert.ok(run('isotropic').lengths<.01);
  assert.equal(run('off').lengths,0);
});
