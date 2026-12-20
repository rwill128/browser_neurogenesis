// Read fixed-time samples, including animals without a sampled motor.
// Reuse the viewer's single-decision intervention. Verify that restoring
// every feature reproduces the recorded neural means before counting.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { digest } from './replay-world.mjs';
import { inspectResponses, hasMultipleSenses, coreMean, projectedMean } from '../sim-server/public/observatory/responses.mjs';

const [dir,manifest] = process.argv.slice(2);
assert.ok(dir && manifest,'Usage: node scripts/measure-family-commands.mjs SAVES CENSUS.jsonl');
const gpu = await nativeFlowProvider();
for (const row of (await readFile(manifest,'utf8')).trim().split('\n').map(line=>JSON.parse(line))) {
  if (!row.digest) continue;
  const {seed,rules,tick} = row;
  const w = await readWorld(join(dir,[seed,rules,tick].join('-')+'.ngz'),undefined,{gpu});
  try {
    assert.equal(await digest(w),row.digest);
    const summary={seed,rules,tick,eligible:0,deciding:0,checked:0,joint:0,examples:[]};
    for (const b of w.population) {
      const nd = b.brain?.brainNode?.neuronData;
      if (!hasMultipleSenses(nd)) continue;
      summary.eligible++;
      const info = inspectResponses(b);
      if (!info.rows.some(r=>r.sample)) continue;
      summary.deciding++;
      const s = nd.temporal;
      for (const action of nd.currentFrameActionDetails) {
        const mean = projectedMean(s,action,coreMean(nd,action),s.weights);
        assert.equal(mean,action.mean);
        summary.checked++;
      }
      const joint = info.rows.filter(r=>r.sample?.omissions?.filter(v=>v.shift>=.05).length>=2);
      if (!joint.length) continue;
      summary.joint++;
      const {label,sample} = joint[0];
      summary.examples.push({id:b.id,generation:b.generation,viaSeed:b.pollenParentId!=null,
        groups:info.families,actuator:label,actual:sample.actual,angle:sample.angle,omissions:sample.omissions});
    }
    assert.equal(summary.eligible,row.several);
    console.log(JSON.stringify(summary));
  } finally { w.dispose(); }
}
