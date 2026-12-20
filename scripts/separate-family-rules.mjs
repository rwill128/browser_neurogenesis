// Separate founder diversity from pollen segregation. Keep the rules of the
// destination world for every tick. Before any decisions, substitute only
// the starting family masks and recompile the zero-initialized links.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { encodeBody } from '../sim-server/public/observatory/specimens.mjs';
import { createTemporal } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { census } from './sensory-families.mjs';
import { advance, digest } from './replay-world.mjs';

const hash = b => createHash('sha256').update(encodeBody(b)).digest('hex');
const gpu=await nativeFlowProvider();
const founders=Number(process.argv[2]);
assert.ok(founders===138 || founders===139,'Specify 138 or 139 for founding rules');
const rules=founders===138 ? 139 : 138;
for (const seed of [6113,8053,9461]) {
  const options={seed,scale:8,habitat:'archipelago',gpu};
  const initial=await createBasin({...options,rules:founders});
  const population=initial.population.map(b=>({id:b.id,mask:b.temporalGene.mask,hash:hash(b)}));
  const rng=initial.checkpoint.rng.getState(), rocks=structuredClone(initial.rocks);
  initial.dispose();
  const w=await createBasin({...options,rules});
  try {
    assert.deepEqual(w.checkpoint.rng.getState(),rng);
    assert.deepEqual(w.rocks,rocks);
    assert.equal(w.population.length,population.length);
    for (const [i,p] of population.entries()) {
      const b=w.population[i], nd=b.brain?.brainNode?.neuronData;
      assert.equal(b.id,p.id);
      b.temporalGene.mask=p.mask;
      if (nd?.temporal) nd.temporal=createTemporal(nd.policyLayout,b.temporalGene,{recordReceipt:true});
      assert.equal(hash(b),p.hash);
    }
    for (;;) {
      if (w.tick%600===0) {
        const row={...census(w),founders};
        if (w.tick===6000) row.digest=await digest(w);
        console.log(JSON.stringify(row));
      }
      if (w.tick===6000) break;
      await advance(w,true);
    }
  } finally { w.dispose(); }
}
