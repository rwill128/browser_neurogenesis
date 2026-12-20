// Choose animals at admission, before any controller sample or meal.
// Use the native solver that will be used for the paired continuations.
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

export const seeds = [6113, 8053, 9461];
export const duration = 600;
export function eligible(b) {
  const nd = b.brain?.brainNode?.neuronData;
  return b.absoluteAgeTicks === 0 && !!nd?.weightsHH && nd.outputVectorSize > 0 &&
    b.massPoints.some(p => p.nodeType === N.EATER) &&
    b.massPoints.some(p => p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.PARTICLE) &&
    b.massPoints.some(p => (p.nodeType === N.JET || p.nodeType === N.SWIMMER) && !p.isFixed && p.invMass > 0);
}

// The first two qualifying births, then the first additional offshore birth.
// Ties use numeric ID. Leave missing places empty even if other animals thrive.
export function admissions(population, count) {
  const selected = [];
  for (const b of population.filter(eligible).sort((a,b) => a.id-b.id)) {
    if (count >= 3) break;
    if (count === 2 && b.observation.firstMeals.own.depth < .82) continue;
    selected.push(b);
    count++;
  }
  return selected;
}

export async function enroll(seed, dir, gpu, report) {
  const w = await createBasin({seed, rules:138, scale:8, habitat:'archipelago', gpu});
  const entries = [];
  try {
    assert.ok(w.fluid.solver);
    while (w.tick < 4200+duration) {
      await advance(w,true);
      if (w.tick > 1200 && w.tick <= 4200 && entries.length < 3) {
        for (const b of admissions(w.population, entries.length)) {
          assert.equal(b.observation.tick,w.tick);
          assert.equal(b.observation.experience.choices,0);
          const row = {seed, id:b.id, born:w.tick, depth:b.observation.firstMeals.own.depth,
            parent:b.parentBodyId, file:seed+'-'+b.id+'.ngz', initial:await digest(w)};
          await pipeline(saveStream(w),createWriteStream(join(dir,row.file),{flags:'wx'}));
          report({enrolled:row});
          entries.push(row);
        }
      }
      for (const r of entries) {
        if (w.tick !== r.born+duration) continue;
        r.end=await digest(w);
        report({reference:r});
      }
      if ((entries.length === 3 || w.tick >= 4200) && entries.every(r=>r.end)) break;
    }
    report({seed, count:entries.length, tick:w.tick});
  } finally { w.dispose(); }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const dir=process.argv[2];
  assert.ok(dir,'Usage: node scripts/enroll-foragers.mjs EMPTY_DIRECTORY');
  await mkdir(dir,{recursive:true});
  const gpu=await nativeFlowProvider();
  for (const seed of seeds) await enroll(seed,dir,gpu,row=>console.log(JSON.stringify(row)));
}
