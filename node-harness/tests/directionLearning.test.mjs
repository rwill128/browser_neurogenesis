import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { expectedDirection, runDirectionLearning } from '../directionLearning.mjs';

test('held-out alignment integrates idle effort, both signs, full turns and the log-scale bound', () => {
  for (const raw of [Math.log(1-1e-6), Math.log(2.4-1e-6), 3]) {
    const sigma = Math.exp(Math.min(1,raw)) + 1e-6;
    const centered = .5 * Math.exp(-sigma*sigma/2); // Zero effort mean ⇒ 50% idle.
    const output = [0,0,.7+4*Math.PI,raw];
    assert.ok(Math.abs(expectedDirection(output,1,.7)-centered)<1e-14);
    assert.equal(expectedDirection(output,-1,.7),-expectedDirection(output,1,.7));
    assert.ok(Math.abs(expectedDirection(output,1,.7+Math.PI/2))<1e-14);
  }
});

test('both rules see identical challenges and draws through the first update; controls repeat exactly', () => {
  const prior = { ...config };
  const opts = { start:89, seeds:4, ticks:10, held:8, json:true };
  const a = runDirectionLearning(opts);
  assert.deepEqual({ ...config },prior);
  assert.deepEqual(runDirectionLearning(opts),a);
  for (const trial of a.results) for (const row of trial.rows) {
    assert.equal(row[122].before,row[123].before);
    assert.equal(row[122].sampled,row[123].sampled);
    for (const rules of [122,123]) assert.equal(row[rules].updates,1);
  }
  // The branch really did reach the score calculation. No assumption about
  // which direction it helped for any given seed.
  assert.ok(a.results[1].rows.some(row=>row[122].after!==row[123].after));
  assert.throws(()=>runDirectionLearning({ ticks:19 }),/training windows/);
  assert.throws(()=>runDirectionLearning({ seeds:1 }),/two or more seeds/);
});

test('the recurrent learner improves over random sign feedback; uncertainty is paired across seeds', () => {
  const {results} = runDirectionLearning({ seeds:16, ticks:800, held:32, json:true });
  const [ordinary] = results;
  for (const rules of [122,123]) {
    const m = ordinary.summaries[rules];
    assert.ok(m.gain.mean>0 && m.overControl.mean>3*m.overControl.se);
  }
  for (const {rows,paired} of results) {
    const delta=rows.map(r=>r[123].after-r[122].after);
    const n=rows.length, mean=delta.reduce((a,b)=>a+b,0)/n;
    const se=Math.hypot(...delta.map(d=>d-mean))/Math.sqrt(n*(n-1));
    assert.equal(paired.after.mean,mean);
    assert.ok(Math.abs(paired.after.se-se)<1e-14);
    assert.equal(paired.wins,delta.filter(d=>d>0).length);
  }
});
