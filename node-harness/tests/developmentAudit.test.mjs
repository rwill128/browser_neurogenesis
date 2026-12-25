import assert from 'node:assert/strict';
import test from 'node:test';
import { auditDevelopment, compareCopies } from '../../scripts/audit-development-sequence.mjs';

test('matching requires actual tissue, its role and the same ordered supports', () => {
  const empty = { cells:[], purchases:[] };
  const one = { cells:[{age:12,role:1,origin:'a',supports:[1]}],
    purchases:[{age:12,site:'a',stage:0,firstCell:0}] };
  assert.equal(compareCopies([empty,empty]).sameTimedSequence,0);
  assert.equal(compareCopies([one,empty]).anyGrew,1);
  assert.equal(compareCopies([one,empty]).sameSequence,0);
  for (const patch of [{role:2},{origin:'b'},{supports:[2]}]) {
    const other = structuredClone(one);
    Object.assign(other.cells[0],patch);
    assert.equal(compareCopies([one,other]).sameSequence,0);
  }
  const two = structuredClone(one);
  two.cells.push({age:31,role:2,origin:'b',supports:[1,2]});
  assert.equal(compareCopies([one,two]).sameSequence,0);
  assert.equal(compareCopies([two,two]).sameTimedSequence,1);
  assert.equal(compareCopies([two,two]).allMultipleBuilds,0);
  two.purchases.push({age:31,site:'a',stage:1,firstCell:1});
  assert.equal(compareCopies([two,two]).sameTimedMultipleStages,1);
  const late = structuredClone(two);
  late.cells[1].age++;
  late.purchases[1].age++;
  const match = compareCopies([two,late]);
  assert.equal(match.sameMultipleBuilds,1);
  assert.equal(match.sameTimedMultipleBuilds,0);
  assert.equal(match.sameMultipleStages,1);
  assert.equal(match.sameTimedMultipleStages,0);
  const plastic = structuredClone(two);
  plastic.cells.push({age:49,role:3,origin:'c',supports:[1]});
  plastic.purchases.push({age:49,site:'a',stage:null,firstCell:2});
  const mixed = compareCopies([two,plastic]);
  assert.equal(mixed.sameTimedMultipleStages,1);
  assert.equal(mixed.sameSequence,0);
});

test('four copies of a historical founder draw different material on the same scaffold', async () => {
  const report = await auditDevelopment({rules:212, id:0});
  assert.equal(report.withoutSequence.founders,1);
  assert.deepEqual(report.byPlan[report.example.plan],report.total);
  assert.deepEqual(report.example.trials.map(t => t.cells.length),[2,3,1,0]);
  assert.deepEqual(report.example.trials.map(t => t.cells[0]?.age),[1457,1607,1969,undefined]);
  assert.equal(report.total.sameSequence,0);
});

test('a staged founder can repeat a timed chain across four body IDs and draw streams', async () => {
  const {withSequence,example} = await auditDevelopment({rules:213,id:0});
  assert.equal(withSequence.sameTimedMultipleStages,1);
  assert.equal(new Set(example.trials.map(t => t.id)).size,4);
  assert.equal(new Set(example.trials.map(t => t.seed)).size,4);
  for (const {purchases,cells} of example.trials) {
    const [root,next] = purchases;
    assert.deepEqual([root.stage,next.stage],[0,1]);
    assert.ok(next.age > root.age);
    assert.equal(cells[next.firstCell].age,next.age);
    assert.ok(next.firstCell > 1, 'Several buds should share the first purchase');
  }
});
