// Read the admission manifest made by enroll-foragers.mjs, not selected
// survivors. Replay decisions in the same full-world engine as the viewer.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { duration, eligible, seeds } from './enroll-foragers.mjs';
import { runArm } from '../sim-server/public/observatory/pairedTrial.mjs';

export function readAdmissions(text) {
  const roster=new Map(), completed=new Set();
  for (const line of text.trim().split('\n')) {
    const {enrolled,reference,seed,count}=JSON.parse(line);
    const r=enrolled??reference;
    if (!r) {
      assert.ok(seeds.includes(seed) && !completed.has(seed));
      assert.equal([...roster.values()].filter(v=>v.seed===seed).length,count);
      completed.add(seed);
      continue;
    }
    assert.ok(seeds.includes(r.seed) && !completed.has(r.seed));
    assert.ok(Number.isSafeInteger(r.id) && r.id>=0 && Number.isSafeInteger(r.born) && r.born>1200 && r.born<=4200);
    assert.equal(r.file,r.seed+'-'+r.id+'.ngz');
    if (enrolled) {
      assert.ok(!roster.has(r.file) && !r.end);
      roster.set(r.file,r);
    } else {
      const {end,...entry}=r;
      assert.ok(end);
      assert.deepEqual(entry,roster.get(r.file));
      roster.set(r.file,r);
    }
  }
  assert.equal(completed.size,seeds.length,'Wait for every world to finish enrollment');
  const rows=[...roster.values()];
  assert.ok(rows.every(r=>r.end),'Missing an ordinary reference');
  return rows;
}

export async function compareAdmission(dir,r,mode,gpu) {
  const w=await readWorld(join(dir,r.file),undefined,{gpu});
  try {
    const b=w.living.get(r.id);
    assert.ok(eligible(b));
    assert.equal(w.tick,r.born);
    assert.equal(w.seed,r.seed);
    assert.equal(w.rules,138);
    assert.equal(w.scale,8);
    assert.equal(b.observation.firstMeals.own.depth,r.depth);
    assert.equal(await digest(w),r.initial);
    const arm=await runArm(w,r.id,duration,mode,undefined,false);
    const {pose,paid,...summary}=arm.frames.at(-1);
    // When the subject dies the observer stops. The neighbors still
    // finish the prescribed interval for the independent end-state check.
    while (w.tick<r.born+duration) await advance(w,true);
    const hash=await digest(w);
    if (mode==='ordinary') assert.equal(hash,r.end);
    return {seed:w.seed,id:r.id,mode,death:arm.death,first:arm.first,changed:arm.changed,...summary,hash};
  } finally { w.dispose(); }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [dir,file]=process.argv.slice(2);
  assert.ok(dir && file,'Usage: node scripts/replay-forager-cohort.mjs DIRECTORY MANIFEST.jsonl');
  const rows=readAdmissions(await readFile(file,'utf8')), gpu=await nativeFlowProvider();
  // Keep the published four-arm comparison fixed when the app adds tests.
  for (const r of rows) for (const mode of ['ordinary','learning','motor','vision'])
    console.log(JSON.stringify(await compareAdmission(dir,r,mode,gpu)));
}
