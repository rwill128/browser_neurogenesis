// One encounter in each of two independent, fully simulated worlds.
// No action, contact, paid meal or survival condition enters enrollment.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readAdmissions } from './replay-forager-cohort.mjs';
import { runArm } from '../sim-server/public/observatory/pairedTrial.mjs';
import { SIGHT, IMAGE } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';

export function hasOpticalHistory(b) {
  return !!(b.brain?.brainNode?.neuronData?.temporal?.gene.mask & (SIGHT | IMAGE));
}

// The first three by ID per group in a saved world. Keep organisms with
// no useful sighting and mouths with no room left for food.
export function olderCohort(w) {
  const groups=[[],[]];
  for (const b of w.population.slice().sort((a,b)=>a.id-b.id)) {
    const nd=b.brain?.brainNode?.neuronData;
    if (!(b.absoluteAgeTicks>=600 && nd?.weightsHH && nd.outputVectorSize>0)) continue;
    const group=groups[Number(hasOpticalHistory(b))];
    if (group.length===3) continue;
    const cells=b.massPoints.filter(p=>!p.detached);
    if (cells.some(p=>p.nodeType===N.EATER) &&
        cells.some(p=>p.nodeType===N.EYE && p.eyeTargetType===EyeTargetType.PARTICLE) &&
        cells.some(p=>(p.nodeType===N.JET || p.nodeType===N.SWIMMER) && !p.isFixed && p.invMass>0))
      group.push(b.id);
  }
  return groups.flat();
}

export async function compareBearing(file,id,gpu,reference) {
  const arms=[];
  let seed, start, initial, age, history;
  for (const mode of ['ordinary','bearing']) {
    const w=await readWorld(file,undefined,{gpu});
    try {
      if (gpu) assert.ok(w.fluid.solver);
      const b=w.living.get(id);
      assert.ok(b);
      if (mode==='ordinary') {
        initial=await digest(w);
        seed=w.seed;
        start=w.tick;
        age=b.absoluteAgeTicks;
        history=hasOpticalHistory(b);
        if (reference) {
          assert.equal(initial,reference.initial);
          assert.deepEqual([seed,start,id,age],[reference.seed,reference.born,reference.id,0]);
        }
      } else assert.equal(await digest(w),initial);
      const match=arms.length ? {target:arms[0].pursuit?.target ?? null} : {};
      const a=await runArm(w,id,120,mode,undefined,false,{bearing:match});
      const f=a.frames.at(-1);
      arms.push({mode,views:a.views,changes:a.changed,first:a.first,death:a.death,
        loose:f.loose,propulsion:f.pushes,cost:f.movement,pursuit:a.pursuit});
    } finally { w.dispose(); }
  }
  assert.deepEqual(arms[0].pursuit?.target,arms[1].pursuit?.target);
  return {seed,start,id,age,history,initial,arms};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode,...args]=process.argv.slice(2);
  const gpu=await nativeFlowProvider();
  const emit=row=>console.log(JSON.stringify(row));
  if (mode==='admissions') {
    assert.equal(args.length,2,'Expected admission directory and manifest');
    for (const r of readAdmissions(await readFile(args[1],'utf8')))
      emit(await compareBearing(join(args[0],r.file),r.id,gpu,r));
  } else {
    assert.ok(mode==='older' && args.length,'Expected older followed by one or more world saves');
    for (const file of args) {
      const w=await readWorld(file,undefined,{gpu});
      let ids;
      try { ids=olderCohort(w); } finally { w.dispose(); }
      for (const id of ids) emit(await compareBearing(file,id,gpu));
    }
  }
}
