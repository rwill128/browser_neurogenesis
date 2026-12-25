// Rebuild the three selected history trials from the original rules 139 saves.
// node scripts/replay-feeding-cues.mjs [directory containing the .ngz files]
// Native WebGPU required. Stdout is one JSON object per paired trial.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { pairedTrial } from '../sim-server/public/observatory/pairedTrial.mjs';
import { historyGroups } from '../sim-server/public/observatory/historyCues.mjs';
import { strokeForCue } from '../sim-server/public/observatory/responses.mjs';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { lastCellMeal } from '../sim-server/public/full-sim/js/classes/uptake.mjs';
import { fringeReach } from '../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

const directory = process.argv[2] ?? fileURLToPath(new URL('../artifacts/sensory330/runs/', import.meta.url));
const census = (await readFile(new URL('../docs/sensory-families.jsonl', import.meta.url), 'utf8'))
  .trim().split('\n').map(line => JSON.parse(line));
const ticks = 120;
const gpu = await nativeFlowProvider();
const degrees = rad => (rad * 180 / Math.PI % 360 + 360) % 360;

// Angles describe the intended push, including the half turn for jet recoil.
// The two local commands share one ordinary pose, neural state and motor draw.
function local(tick, s) {
  const { cell, jet, effort, angle, muted, turn, shift } = s;
  return { tick, cell, motor:jet ? 'jet' : 'swimmer', effort, degrees:degrees(angle),
    muted, mutedDegrees:degrees(angle-turn), shift };
}

function summary(arm, at) {
  const { loose, prey, seeds, light, movement, reserve, births } = arm.frames.at(-1);
  const payments=[];
  for (const [i,f] of arm.frames.entries()) {
    const tick=arm.start+i;
    for (const meal of f.mouths ?? []) payments.push({tick,...meal});
    // Only the largest single strike is illustrated per tick. The prey
    // counter above includes every payment, including simultaneous hits.
    if (f.strike?.paid>0) {
      const { fang,victim,offspring,target,paid }=f.strike;
      payments.push({tick,fang,victim,offspring,target,paid});
    }
    if (payments.length>=4) break;
  }
  const s=arm.frames[at-arm.start].stroke;
  return { firstMuted:arm.first, nonzeroMuted:arm.changed, death:arm.death,
    loose, prey, seeds, light, movement, reserve, births,
    atDecision:s && {effort:s.effort,degrees:degrees(s.angle)}, firstPayments:payments.slice(0,4) };
}

// Read the independent reference at the actual neural pass. At a fringe
// event follow the unique grain by object identity through its later bite.
function observe(w, cases) {
  let grain;
  return {
    sight() {},
    bite(b, p, food, amount) {
      if (food===grain?.food && grain.id===b.id)
        grain.detail.sameGrainPaid={tick:w.tick,cell:b.massPoints.indexOf(p)+1,amount};
    },
    decision(brain, input) {
      const b=brain.softBody, c=cases.find(row=>row.at===w.tick && row.id===b.id);
      if (!c) return;
      return ()=>{
        const nd=brain.brainNode.neuronData, s=nd.temporal, n=s.slots.length;
        const stroke=strokeForCue(b,c.cue);
        const first=input.length-b.massPoints.length*ORGAN_INPUTS;
        const cols=historyGroups(nd).get(c.cue);
        const j=cols.find(j=>Math.floor((s.slots[j]-first)/ORGAN_INPUTS)===c.cell-1);
        const point=b.massPoints[c.cell-1], row=nd.policyLayout.outputs.indexOf(stroke.key)/2;
        assert.ok(j!==undefined && row>=0 && s.received!==undefined);
        const offsets=[row*n+j,(row+1)*n+j];
        const detail=c.detail={cell:c.cell,raw:input[s.slots[j]],normalized:s.senses[2*n+j],
          directEffortAngle:offsets.map(i=>s.weights[i]), receivedEffortAngle:offsets.map(i=>s.received?.[i]??0),
          previousMeal:lastCellMeal(point), local:local(w.tick,stroke)};
        if (c.cue==='mouth') detail.fringeOnly=local(w.tick,strokeForCue(b,'fringe'));
        if (c.cue!=='fringe') return;
        for (const food of w.state.particles) {
          if (!(food.life>0) || food.isEaten) continue;
          const gap=Math.hypot(wrapDelta(food.pos.x-point.pos.x,w.width),
            wrapDelta(food.pos.y-point.pos.y,w.height))-point.radius-food.radius;
          if (gap>=fringeReach(point.radius,b.surfaceGenes.fringe,w.rules)) continue;
          assert.ok(!grain,'Expected a single grain in this fringe');
          detail.gap=gap;
          grain={food,id:c.id,detail};
        }
        assert.ok(grain);
      };
    },
  };
}

async function reproduce(seed, open, check, cases) {
  const w=await readWorld(join(directory,seed+'-139-'+open+'.ngz'),undefined,{gpu});
  const hashes={};
  try {
    assert.deepEqual([w.seed,w.rules,w.scale,w.tick,w.fluid.backend],[seed,139,8,open,'WebGPU']);
    w.state.spatialGrid.observeFood=observe(w,cases);
    const end=Math.max(check,...cases.map(c=>c.start+ticks));
    for (;;) {
      if (w.tick===open || w.tick===check) {
        hashes[w.tick]=await digest(w);
        assert.equal(hashes[w.tick],census.find(x=>x.seed===seed && x.rules===139 && x.tick===w.tick)?.digest);
      }
      for (const c of cases) {
        if (w.tick===c.start) {
          c.file=await new Response(saveStream(w)).blob();
          c.reference=[];
        }
        if (w.tick>=c.start && w.tick<=c.start+ticks) {
          const b=w.living.get(c.id), {x,y}=b.getAveragePosition();
          c.reference.push([x,y,b.creatureEnergy]);
        }
      }
      if (w.tick===end) break;
      await advance(w,true);
    }
  } finally { w.dispose(); }

  for (const {id,start,at,cue,detail,file,reference} of cases) {
    const result=await pairedTrial(file,{id,start,ticks,mode:'history',cue},undefined,gpu);
    const [ordinary,muted]=result.arms;
    assert.deepEqual(ordinary.frames.map(f=>[f.pose.x,f.pose.y,f.reserve]),reference);
    assert.deepEqual(local(at,ordinary.frames[at-start].stroke),detail.local);
    if (cue==='fringe') assert.ok(detail.sameGrainPaid);
    let strongest=detail.local;
    for (const [i,f] of ordinary.frames.entries())
      if (f.stroke?.shift>strongest.shift) strongest=local(start+i,f.stroke);
    console.log(JSON.stringify({seed,id,start,ticks,cue,referenceDigests:hashes,
      detail,strongest,ordinary:summary(ordinary,at),muted:summary(muted,at)}));
  }
}

await reproduce(6113,600,2400,[
  {id:97,start:2335,at:2336,cue:'fringe',cell:12},
  {id:97,start:2337,at:2338,cue:'mouth',cell:12},
]);
await reproduce(8053,4200,6000,[{id:809,start:5048,at:5052,cue:'fang',cell:5}]);
