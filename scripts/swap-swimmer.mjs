// Cross a single swimmer's actual output with the metabolism that produced
// it. Both brains run normally. Only the chosen cell's world-frame command
// is substituted, after decisions and before either costs or integration.
// This is an offline intervention, never a controller or a resumable save.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { RECYCLING_RULES } from '../sim-server/public/full-sim/js/classes/recycling.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';

const pose = p => [p.pos.x,p.pos.y,p.radius];
const distance = (w,a,b) => Math.hypot(wrapDelta(a[0]-b[0],w.width), wrapDelta(a[1]-b[1],w.height));

async function run(w, { id, swimmer, mouth, ticks, particle }, off, tape) {
  const b = w.living.get(id), grid = w.state.spatialGrid;
  assert.ok(w.rules >= RECYCLING_RULES && b && b.observation.tick === w.tick &&
    b.massPoints.every(p => p.reclaim === undefined), 'Start at birth, before any cell paid upkeep');
  const motor = b.massPoints[swimmer-1], eater = b.massPoints[mouth-1];
  assert.ok(motor?.nodeType === NodeType.SWIMMER && eater?.nodeType === NodeType.EATER,
    'Select a swimmer and a mouth by one-based cell number');
  const budget = b._updateEnergyBudget, feed = b._finalizeUpdateAndCheckStability;
  const entries = [], hits = [];
  let drift = 0, closest = null, changed = 0;
  const replacements = {
    _updateEnergyBudget(...args) {
      assert.ok(b.massPoints.includes(motor) && b.massPoints.includes(eater),
        'Choose a window before either selected cell is lost');
      const swim = motor.swimmerActuation;
      const own = [motor.currentExertionLevel, swim.magnitude, swim.angle];
      assert.ok(own.every(Number.isFinite));
      const given = tape ? tape.entries[entries.length].command : own;
      if (tape) {
        if (given.some((x,i) => x !== own[i])) changed++;
        [motor.currentExertionLevel,swim.magnitude,swim.angle] = given;
      }
      entries.push({ tick: w.tick, command: given });
      return budget.apply(this,args);
    },
    _finalizeUpdateAndCheckStability(...args) {
      // The food may have formed after birth. Count only encounters when
      // this particular grain is still available to the chosen mouth.
      const row = entries.at(-1);
      const matches = w.state.particles.filter(p => p.walkKey === particle && p.life > 0 && !p.isEaten);
      assert.ok(matches.length <= 1, 'Ambiguous grain in contact pass');
      if (matches.length) {
        const food = pose(matches[0]), cell = pose(eater);
        const gap = distance(w,food,cell)-cell[2]-food[2];
        row.encounter = { food, cell, gap };
        if (!closest || gap < closest.gap) closest = { tick: w.tick, gap };
      }
      return feed.apply(this,args);
    },
    onParticleBite(point, grain, amount) {
      if (point !== eater) return;
      if (grain.walkKey === particle) {
        const e = entries.at(-1).encounter;
        assert.ok(e?.gap <= 1e-10);
        assert.deepEqual(pose(point),e.cell);
        assert.deepEqual(pose(grain),e.food);
      }
      hits.push({ tick:w.tick, key:grain.walkKey, amount });
    },
  };
  assert.ok(!('expressRecycling' in grid) && Object.keys(replacements).every(k => !Object.hasOwn(b,k)));
  for (const [k,value] of Object.entries(replacements)) Object.defineProperty(b,k,{value,configurable:true});
  if (off) Object.defineProperty(grid,'expressRecycling',{configurable:true,value: body => body === b ? 0 : undefined});
  try {
    for (let step=0; step<ticks; step++) {
      await advance(w, !!w.fluid.solver);
      assert.ok(w.living.get(id)===b && entries.length===step+1 && b.massPoints.includes(eater) &&
        b.massPoints.includes(motor), 'Shorten window to keep both cells alive in every replay');
      const row = entries[step];
      row.mouth = pose(eater);
      row.reserve = b.creatureEnergy;
      if (tape) drift = Math.max(drift,distance(w,row.mouth,tape.entries[step].mouth));
    }
  } finally {
    if (off) delete grid.expressRecycling;
    for (const key of Object.keys(replacements)) delete b[key];
  }
  return { expression: off ? 0 : b.surfaceGenes.recycling, entries, hits, closest,
    ...(tape && { changed, maxMouthDrift: drift }), end: await digest(w) };
}

export async function swapSwimmer(options) {
  const { source, gpu = false, id, swimmer, mouth, particle, ticks, expect } = options;
  assert.ok([id,swimmer,mouth,particle,ticks].every(v => Number.isSafeInteger(v) && v >= 0) && ticks>0);
  const result = {};
  for (const key of ['reference','organic','off','organicUsingOff','offUsingOrganic']) {
    const w = await readWorld(source,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.equal(!!w.fluid.solver,!!gpu,'Match the solver to the save');
      const initial = await digest(w);
      if (key==='reference') {
        Object.assign(result,{seed:w.seed,rules:w.rules,start:w.tick,id,swimmer,mouth,particle,ticks,initial});
        for (let i=0; i<ticks; i++) await advance(w, !!gpu);
        result.reference=await digest(w);
        if (expect) assert.equal(result.reference,expect);
        continue;
      }
      assert.equal(initial,result.initial);
      const tape = key==='organicUsingOff' ? result.off : key==='offUsingOrganic' ? result.organic : null;
      result[key] = await run(w,options,key.startsWith('off'),tape);
      if (key==='organic') assert.equal(result.organic.end,result.reference,'Observation altered the trajectory');
    } finally { w.dispose(); }
  }
  assert.deepEqual(result.organic.entries[0].command,result.off.entries[0].command);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fields = ['id','swimmer','mouth','particle','ticks'];
  const { values:v } = parseArgs({options:{
    ...Object.fromEntries(['resume','expect',...fields].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},help:{type:'boolean'}
  }});
  if (v.help || !v.resume || fields.some(k=>v[k]===undefined)) {
    console.error('node scripts/swap-swimmer.mjs --resume BIRTH.ngz --id ID --swimmer CELL --mouth CELL --particle KEY --ticks STEPS [--native-gpu] [--expect SHA256]');
    if (!v.help) process.exitCode=1;
  } else console.log(JSON.stringify(await swapSwimmer({ source:v.resume,expect:v.expect,
      ...Object.fromEntries(fields.map(k=>[k,Number(v[k])])),gpu:v['native-gpu'] ? await nativeFlowProvider() : false })));
}
