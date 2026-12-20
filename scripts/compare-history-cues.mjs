// Fixed-time enrollment, before any future meals or movement are known.
// The same animal can qualify for several cues. Avoid interpreting the
// rows as independent observations of fitness or intended behavior.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { historyGroups } from '../sim-server/public/observatory/historyCues.mjs';
import { runArm } from '../sim-server/public/observatory/pairedTrial.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';

const mobile = b=>b.massPoints.some(p=>(p.nodeType===N.JET || p.nodeType===N.SWIMMER) &&
  !p.isFixed && p.invMass>0 && !p.detached);
export function selectCues(population) {
  const rows=[];
  const eligible=population.filter(b=>b.currentMaxEnergy-b.creatureEnergy>=10 && mobile(b) &&
    b.brain?.brainNode?.neuronData?.weightsHH).sort((a,b)=>a.id-b.id);
  for (const cue of ['fringe','mouth','fang','trace']) {
    let count=0;
    for (const b of eligible) {
      if (!historyGroups(b.brain.brainNode.neuronData).has(cue)) continue;
      if (cue==='trace' && !b.massPoints.some(p=>p.nodeType===N.EATER && !p.detached)) continue;
      rows.push({id:b.id,cue,generation:b.generation});
      if (++count===2) break;
    }
  }
  return rows;
}

function summary(arm) {
  const last=arm.frames.at(-1), samples=arm.frames.filter(f=>f.cue);
  return {death:arm.death,samples:samples.length,peak:Math.max(0,...samples.map(f=>Math.abs(f.cue.peak))),
    nonzero:samples.filter(f=>f.cue.peak!==0).length,first:arm.first,
    strokes:arm.frames.filter(f=>f.stroke).length,
    ...(arm.mode==='ordinary' && {shifts:arm.frames.filter(f=>f.stroke?.shift>=.05).length,
      maxShift:Math.max(0,...arm.frames.map(f=>f.stroke?.shift??0))}),
    loose:last.loose,prey:last.prey,seeds:last.seeds,light:last.light,movement:last.movement,
    births:last.births,reserve:last.reserve,path:last.path};
}

async function compare(dir, r, gpu, ticks) {
  const file=join(dir,[r.seed,r.rules,r.tick].join('-')+'.ngz');
  const initial=await readWorld(file,undefined,{gpu});
  let cohort, ordinary;
  try {
    assert.equal(await digest(initial),r.digest);
    cohort=selectCues(initial.population);
    console.error('Enrollment',r.seed,JSON.stringify(cohort));
    for (let t=0;t<ticks;t++) await advance(initial,true);
    ordinary=await digest(initial);
  } finally { initial.dispose(); }
  for (const row of cohort) {
    let referenceArm;
    const result={seed:r.seed,tick:r.tick,ticks,...row};
    for (const mode of ['ordinary','history']) {
      const w=await readWorld(file,undefined,{gpu});
      try {
        const arm=await runArm(w,row.id,ticks,mode,undefined,false,{cue:row.cue,referenceArm});
        while (w.tick<r.tick+ticks) await advance(w,true);
        const end=await digest(w);
        if (mode==='ordinary') {
          referenceArm=arm;
          assert.equal(end,ordinary);
        } else if (!arm.changed) assert.equal(end,ordinary);
        result[mode]={...summary(arm),end};
      } finally { w.dispose(); }
    }
    console.log(JSON.stringify(result));
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [dir,seed]=process.argv.slice(2);
  assert.ok(dir,'Usage: node scripts/compare-history-cues.mjs DIRECTORY [SEED]');
  const rows=(await readFile(new URL('../docs/sensory-families.jsonl',import.meta.url),'utf8'))
    .trim().split('\n').map(line=>JSON.parse(line)).filter(r=>r.rules===139 && r.tick===6000 &&
      (!seed || r.seed===Number(seed)));
  assert.ok(rows.length);
  const gpu=await nativeFlowProvider();
  for (const r of rows) await compare(dir,r,gpu,300);
}
