// Enroll from saved poses only. Follow the opening particle even if it
// disappears, a neighbor gets there first or the animal never senses it.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { looseStock } from '../sim-server/public/full-sim/js/classes/plankton.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { openingFood } from '../sim-server/public/observatory/bearingPursuit.mjs';
import { historyGroups } from '../sim-server/public/observatory/historyCues.mjs';
import { runArm } from '../sim-server/public/observatory/pairedTrial.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const args=process.argv.slice(2);
const openings=args.at(-1)==='--openings';
if (openings) args.pop();
const [directory,which]=args;
const census=[6113,8053,9461], fresh=[38173,60499,97213];
assert.ok(directory && args.length<=2 &&
  (which===undefined || ['original','fresh'].includes(which) || [...census,...fresh].includes(Number(which))),
  'Usage: node scripts/audit-cue-learning.mjs DIRECTORY [SEED | original | fresh] [--openings]');
const read=async name=>(await readFile(new URL('../docs/'+name+'.jsonl',import.meta.url),'utf8'))
  .trim().split('\n').map(line=>JSON.parse(line));
const prior=await read('history-cue-trials');
const seeds=which==='fresh' ? fresh : !which || which==='original' ? census : [Number(which)];
const starts=await read(fresh.includes(seeds[0]) ? 'cue-worlds' : 'sensory-families');
const gpu=await nativeFlowProvider();
const ticks=300;

function enroll(w,seen,counts) {
  const rows=[];
  for (const b of [...w.population].sort((a,b)=>a.id-b.id)) {
    const room=b.currentMaxEnergy-b.creatureEnergy, nd=b.brain?.brainNode?.neuronData;
    if (!b.massPoints.some(p=>!p.detached && p.nodeType===N.EATER)) continue;
    counts.mouth++;
    if (!b.massPoints.some(p=>!p.detached && !p.isFixed && p.invMass>0 &&
          (p.nodeType===N.JET || p.nodeType===N.SWIMMER))) continue;
    counts.mobile++;
    if (!nd?.weightsHH || nd.temporal?.received===undefined) continue;
    counts.controller++;
    const groups=historyGroups(nd);
    const keys=['fringe','trace'].filter(k=>groups.has(k));
    if (!keys.length) continue;
    counts.wired++;
    if (room<10) continue;
    counts.room++;
    const target=openingFood(w,b);
    if (!target) continue;
    counts.near++;
    if (seen.has(b.id)) continue;
    counts.newSubjects++;
    const touching=w.state.particles.some(p=>looseStock(p)>0 && b.massPoints.some(m=>
      !m.detached && m.nodeType===N.EATER && Math.hypot(wrapDelta(m.pos.x-p.pos.x,w.width),
        wrapDelta(m.pos.y-p.pos.y,w.height))<=m.radius+p.radius));
    seen.add(b.id);
    if (!touching) counts.clear++;
    for (const cue of keys) {
      const repeated=prior.some(p=>p.seed===w.seed && p.id===b.id);
      rows.push({seed:w.seed,tick:w.tick,id:b.id,generation:b.generation,parent:b.parentBodyId,
        cue,target,room,touching,repeated,updates:nd.temporalUpdates,mixed:!!nd.temporal.products,
        inherited:nd.temporal.received?.some(v=>v!==0)??false});
    }
  }
  return rows;
}

function summary(arm) {
  const {target,eye,sight,...grain}=arm.pursuit;
  const {loose,prey,seeds,light,path,movement,particles,births,reserve}=arm.frames.at(-1);
  const out={grain,loose,prey,seeds,light,path,movement,particles,births,reserve,death:arm.death};
  if (arm.mode==='ordinary') {
    const shifts=arm.frames.map(f=>f.stroke?.shift??0);
    out.peak=Math.max(...shifts);
    out.at=out.peak ? arm.start+shifts.indexOf(out.peak) : null;
    out.large=shifts.filter(x=>x>=.05).length;
    out.different=arm.frames.filter(f=>Math.abs(f.cue?.peak??0)>=.001).length;
  } else Object.assign(out,{first:arm.first,changed:arm.changed});
  return out;
}

for (const seed of seeds) {
  const seen=new Set();
  for (const tick of [2400,4200]) {
    const file=join(directory,seed+'-139-'+tick+'.ngz');
    const start=await readWorld(file,undefined,{gpu});
    let cohort,reference;
    try {
      assert.equal(await digest(start),starts.find(r=>r.seed===seed && r.rules===139 && r.tick===tick).digest);
      const counts={seed,tick,living:start.population.length,mouth:0,mobile:0,controller:0,
        wired:0,room:0,near:0,newSubjects:0,clear:0};
      cohort=enroll(start,seen,counts);
      if (openings) {
        // Establish diet before either copy swims. The shared eating total
        // includes compatible seeds, even when a fang collected them.
        const subjects=cohort.map(({id,cue,touching,target})=>{
          const b=start.living.get(id), seeds=b.observation.seedIntake??0;
          const loose=b.energyGainedFromEating-seeds;
          const prior={loose,seeds,prey:b.energyGainedFromPredation,light:b.energyGainedFromPhotosynthesis};
          assert.ok(Object.values(prior).every(x=>Number.isFinite(x) && x>=0));
          return {id,cue,touching,index:target.index,key:target.key,prior};
        });
        console.log(JSON.stringify({...counts,subjects}));
        continue;
      }
      console.error('Opening',seed,tick,cohort.map(r=>r.id).join(' '));
      for (let i=0;i<ticks;i++) await advance(start,true);
      reference=await digest(start);
    } finally { start.dispose(); }
    for (const subject of cohort) {
      const result={...subject,ticks};
      let referenceArm;
      for (const mode of ['ordinary','receipt']) {
        const w=await readWorld(file,undefined,{gpu});
        try {
          const arm=await runArm(w,subject.id,ticks,mode,undefined,false,
            {cue:subject.cue,asReceived:true,referenceArm});
          assert.deepEqual(arm.pursuit.target,subject.target);
          while (w.tick<tick+ticks) await advance(w,true);
          const end=await digest(w);
          if (mode==='ordinary' || !arm.changed) assert.equal(end,reference);
          if (mode==='ordinary') referenceArm=arm;
          result[mode]={...summary(arm),end};
        } finally { w.dispose(); }
      }
      console.log(JSON.stringify(result));
    }
  }
}
