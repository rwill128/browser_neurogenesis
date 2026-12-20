// Measure sensitivity to the spatial arrangement of the signals, leaving
// all other inputs, motor draws and previous neural state fixed.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { MEMBRANE_SENSE_RULES } from '../sim-server/public/full-sim/js/classes/membraneSense.mjs';
import { MEMBRANE } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { compareThrust } from '../sim-server/public/observatory/foodBearing.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { membraneSample } from './replay-membrane-sense.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

export async function auditMembraneDecisions(w, ticks) {
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && w.rules >= MEMBRANE_SENSE_RULES);
  const grid = w.state.spatialGrid, f = w.fluid, start = w.tick;
  assert.ok(!('observeFood' in grid));
  const tallies = new Map();
  function decision(brain,input) {
    const b = brain.softBody, nd = brain.brainNode.neuronData;
    if (!(b.numJetNodes || b.numSwimmerNodes) || !nd.weightsHH || !Number.isFinite(brain.heading)) return;
    const copy = input.slice(), stats = membraneSample(w,b,copy,true);
    if (stats.span === 0) return;
    const history = !!(nd.temporal?.gene.mask & MEMBRANE);
    return compareThrust(brain,copy,result => {
      const {id} = b;
      let row = tallies.get(id);
      if (!row) tallies.set(id, row = {id, history, count:0, large:0, deep:0, largeDeep:0});
      const pos = b.getAveragePosition();
      const depth = f.depthField[f.IX(Math.floor(pos.x/f.scaleX), Math.floor(pos.y/f.scaleY))];
      const offshore = depth >= .82, large = result.shift >= .05;
      row.count++;
      if (large) row.large++;
      if (offshore) {
        row.deep++;
        if (large) row.largeDeep++;
      }
      if (!row.best || result.shift > row.best.shift || (offshore && (!row.offshore || result.shift > row.offshore.shift))) {
        const record = {tick:w.tick, id, age:b.absoluteAgeTicks, generation:b.generation,
          updates:nd.temporalUpdates, mask:nd.temporal?.gene.mask, depth, ...stats,...result};
        if (!row.best || result.shift > row.best.shift) row.best = record;
        if (offshore && (!row.offshore || result.shift > row.offshore.shift)) row.offshore = record;
      }
    });
  }
  Object.defineProperty(grid,'observeFood',{value:{decision, sight(){}, bite(){}}, configurable:true});
  try {
    while (w.tick < start + ticks) await advance(w,!!f.solver);
  } finally { delete grid.observeFood; }
  return {seed:w.seed, rules:w.rules, scale:w.scale, start, tick:w.tick,
    rows:[...tallies.values()].sort((a,b)=>b.best.shift-a.best.shift), digest:await digest(w)};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values:v } = parseArgs({options:{resume:{type:'string'},ticks:{type:'string'},'native-gpu':{type:'boolean'}}});
  assert.ok(v.resume,'Pass --resume WORLD.ngz [--ticks 1200 --native-gpu]');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
  try {
    assert.equal(!!gpu, !!w.fluid.solver);
    console.log(JSON.stringify(await auditMembraneDecisions(w, Number(v.ticks ?? 1200))));
  } finally { w.dispose(); }
}
