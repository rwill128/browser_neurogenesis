import test from 'node:test';
import assert from 'node:assert/strict';
import { initialGene, ALL_RECEPTORS, createTemporal, crossFamilies, varyGene } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

test('all 512 founder intervals have the independent 1:9 odds, down to the last 32-bit draw', () => {
  const word = 2**32, marginal = Array(9).fill(0);
  let boundary = 0, empty = 0, multiple = 0;
  for (let mask=0; mask<=ALL_RECEPTORS; mask++) {
    const ones = mask.toString(2).replaceAll('0','').length;
    const first = Math.ceil(boundary * word / 1e9);
    boundary += 9**(9-ones);
    const after = Math.ceil(boundary * word / 1e9);
    assert.ok(after > first);
    for (const draw of [first, after-1]) {
      const a=mulberry32(draw);
      let count=0;
      const {mask:value,...gene} = initialGene(()=>count++ ? a() : draw/word,139);
      assert.equal(value,mask);
      // The first input is controlled. The later draws must be unchanged.
      const c=mulberry32(draw);
      let calls=0;
      const {mask:old,...same} = initialGene(()=>calls++ ? c() : draw/word,138);
      assert.equal(old & (old-1),0);
      assert.deepEqual(gene,same);
      assert.equal(calls,count);
      assert.equal(a(),c());
    }
    for (let j=0;j<9;j++) if (mask & 1<<j) marginal[j]+=after-first;
    if (!ones) empty+=after-first;
    if (ones>1) multiple+=after-first;
  }
  assert.equal(boundary,1e9);
  for (const v of marginal) assert.ok(Math.abs(v/word-.1)<2e-9);
  assert.ok(Math.abs(empty/word-.9**9)<1e-9);
  assert.ok(Math.abs(multiple/word-(1-.9**9-9*.1*.9**8))<2e-9);
});

test('assortment works with silent recipes, has no policy bias and never mutates either source', () => {
  const mother=Object.freeze({...initialGene(mulberry32(21),139),mask:0});
  const donor=Object.freeze({...initialGene(mulberry32(12),139),mask:ALL_RECEPTORS});
  for (const policy of [false,true]) {
    for (let i=0;i<=ALL_RECEPTORS;i++) {
      const g=crossFamilies(mother,donor,policy,()=>i/512);
      assert.deepEqual(g,{...(policy ? donor : mother),mask:i});
      assert.deepEqual(varyGene(g,0,()=>assert.fail(),139),g);
    }
  }
  assert.equal(crossFamilies(undefined,donor,false,()=>assert.fail()),donor);
  assert.equal(crossFamilies(mother,undefined,true,()=>assert.fail()),mother);
});

test('the pollen selector resets by donor and release, independently from other birth draws', () => {
  const {fertilize}=organismDraws(11);
  const draw=fertilize(21,30);
  const plain=[draw(),draw.trace(),draw.coreInputs(),draw.membrane()];
  const repeat=fertilize(21,30);
  const next=repeat.sensory();
  assert.deepEqual([repeat(),repeat.trace(),repeat.coreInputs(),repeat.membrane()],plain);
  assert.equal(fertilize(21,30).sensory(),next);
  assert.notEqual(fertilize(22,30).sensory(),next);
  assert.notEqual(fertilize(21,31).sensory(),next);
});

test('matching the initial family mask makes the full founder bytes identical', async t=>{
  for (const habitat of ['basin','archipelago']) {
    const options={scale:2,habitat,seed:6113,gpu:false};
    const prior=await createBasin({...options,rules:138});
    t.after(()=>prior.dispose());
    const now=await createBasin({...options,rules:139});
    t.after(()=>now.dispose());
    assert.deepEqual(prior.checkpoint.rng.getState(),now.checkpoint.rng.getState());
    assert.deepEqual(prior.rocks,now.rocks);
    assert.equal(prior.population.length,now.population.length);
    let differs=0;
    for (const b of now.population) {
      const p=prior.living.get(b.id);
      if (b.temporalGene.mask!==p.temporalGene.mask) differs++;
      b.temporalGene.mask=p.temporalGene.mask;
      const nd=b.brain?.brainNode?.neuronData;
      if (nd?.temporal) nd.temporal=createTemporal(nd.policyLayout,b.temporalGene,{recordReceipt:true});
      assert.ok(Buffer.from(encodeBody(b)).equals(Buffer.from(encodeBody(p))), 'founder '+b.id);
    }
    assert.ok(differs>0);
  }
});
