import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeTrace } from '../../scripts/trace-development-sequences.mjs';

test('tracing requires the same expressed site across consecutive direct parents', () => {
  const birth = (id, parent, gene=0) => ({id, parent, gen:id, sites:{a:gene,b:1}});
  const bud = (id, stage, site='a') => ({id, age:stage+100, copies:2, cells:[{},{}], stage, site});
  const lineage = [birth(0,null),birth(1,0),birth(2,1),birth(3,2,1),birth(4,3,1)];
  const log = {lineage, genes:['first','other'], rows:[bud(0,0),bud(0,1),bud(1,0),bud(1,1),
    bud(2,0),bud(2,1,'b'),bud(3,0),bud(3,1),bud(4,0),{...bud(4,1),cells:[]}]};
  const result = summarizeTrace(log);
  assert.equal(result.started,5);
  assert.equal(result.multiple,3);
  assert.equal(result.descendants,2);
  assert.equal(result.funded,20);
  assert.equal(result.emerged,18);
  assert.deepEqual(result.chain.map(x=>x.id),[0,1]);
  log.rows.push(bud(2,1));
  assert.deepEqual(summarizeTrace(log).chain.map(x=>x.id),[0,1,2]);
  lineage[3].sites.a = 0;
  assert.deepEqual(summarizeTrace(log).chain.map(x=>x.id),[0,1,2,3]);
  lineage[2].parent = 0;
  assert.deepEqual(summarizeTrace(log).chain.map(x=>x.id),[0,2,3]);
});
