// Run A, then B carrying only A's observed coordinates, then repeat A
// to measure B's coordinates against the original water on the same ticks.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readAdmissions } from './replay-forager-cohort.mjs';
import { duration, eligible } from './enroll-foragers.mjs';
import { advance, digest } from './replay-world.mjs';
import { runArm } from '../sim-server/public/observatory/pairedTrial.mjs';
import { supplyStats } from '../sim-server/public/observatory/supplyTrial.mjs';

export async function comparePaths(dir,r,gpu) {
  async function simulate(mode,reference) {
    const w=await readWorld(join(dir,r.file),undefined,{gpu});
    try {
      assert.ok(eligible(w.living.get(r.id)));
      assert.deepEqual([w.rules,w.seed,w.tick,w.scale],[138,r.seed,r.born,8]);
      assert.equal(await digest(w),r.initial);
      const arm=await runArm(w,r.id,duration,mode,undefined,false,{supply:true,reference});
      while (w.tick<r.born+duration) await advance(w,true);
      arm.hash=await digest(w);
      if (mode==='ordinary') assert.equal(arm.hash,r.end);
      return arm;
    } finally { w.dispose(); }
  }
  const normal=await simulate('ordinary');
  const blocked=await simulate('motor',normal.route);
  const check=await simulate('ordinary',blocked.route);
  const summary=a=>{
    const {pose,paid,...counts}=a.frames.at(-1);
    return {death:a.death,hash:a.hash,...counts};
  };
  return {seed:r.seed,start:r.born,id:r.id,depth:r.depth,ordinary:summary(normal),blocked:summary(blocked),
    fields:supplyStats(normal.route,blocked.route,check.route)};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [dir,manifest]=process.argv.slice(2);
  assert.ok(dir && manifest,'Expected enrollment directory and manifest');
  const gpu=await nativeFlowProvider();
  for (const r of readAdmissions(await readFile(manifest,'utf8')))
    console.log(JSON.stringify(await comparePaths(dir,r,gpu)));
}
