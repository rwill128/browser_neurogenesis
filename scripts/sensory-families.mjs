// Matched full-world censuses. Compare capacity at each instant separately
// from actual motor effects, fitness or the benefits of particular sensors.
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { expressedFamilies, temporalUnits, FLOW, MEMBRANE } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const multiple = m => !!(m & (m - 1));

export function census(w) {
  const {pollinated, germinated} = w.dispersal.stats;
  const row = { seed:w.seed, rules:w.rules, tick:w.tick, alive:w.population.length, births:w.births,
    pollinated, germinated, cells:0, noFamily:0, severalGenes:0, active:0, several:0,
    descendants:0, multiDescendants:0, fromSeed:0, multiFromSeed:0, inherited:0,
    mouthOnly:0, fangOnly:0, both:0, mobileMouths:0, multiMobile:0, flowChemical:0,
    trainableLinks:0, units:0, updated:0 };
  for (const b of w.population) {
    row.cells += b.massPoints.length;
    const mouth = b.massPoints.some(p=>p.nodeType===N.EATER);
    const fang = b.massPoints.some(p=>p.nodeType===N.PREDATOR);
    if (mouth && fang) row.both++;
    else if (mouth) row.mouthOnly++;
    else if (fang) row.fangOnly++;
    const g = b.temporalGene.mask;
    if (!g) row.noFamily++;
    if (multiple(g)) row.severalGenes++;
    const nd = b.brain?.brainNode?.neuronData;
    if (!nd?.weightsHH || !nd.outputVectorSize) continue;
    row.active++;
    const mask = expressedFamilies(nd), multi = multiple(mask);
    row.several += +multi;
    row.trainableLinks += nd.temporal.weights.length;
    row.units += temporalUnits(nd);
    if (b.generation) {
      row.descendants++;
      if (multi) row.multiDescendants++;
    }
    if (b.pollenParentId != null && b.pollenParentId >= 0) {
      row.fromSeed++;
      if (multi) row.multiFromSeed++;
    }
    if (multi && nd.temporal.received?.some(x=>x!==0)) row.inherited++;
    if (multi && nd.temporalUpdates) row.updated++;
    if (mouth && b.massPoints.some(p=>(p.nodeType===N.JET || p.nodeType===N.SWIMMER) && !p.isFixed && p.invMass>0)) {
      row.mobileMouths++;
      if (multi) row.multiMobile++;
      if ((mask & FLOW) && (mask & MEMBRANE)) row.flowChemical++;
    }
  }
  row.units = +row.units.toFixed(3);
  return row;
}

export async function survey(dir, seed, rules, gpu, report, until = 6000) {
  const w = await createBasin({seed, rules, scale:8, habitat:'archipelago', gpu});
  try {
    assert.ok(w.fluid.solver);
    let times = [], cells = 0;
    for (;;) {
      if (w.tick % 600 === 0) {
        const row = census(w);
        if (times.length) {
          times.sort((a,b)=>a-b);
          row.ms = +times.reduce((a,b)=>a+b,0).toFixed(2);
          row.p95 = +times[569].toFixed(3);
          row.cellSteps = cells;
          times = [];
          cells = 0;
        }
        if ([600,2400,4200,6000].includes(w.tick)) {
          row.digest = await digest(w);
          const path = join(dir, [seed,rules,w.tick].join('-')+'.ngz');
          await pipeline(saveStream(w), createWriteStream(path, {flags:'wx'}));
        }
        report(row);
      }
      if (w.tick >= until) break;
      for (const b of w.population) cells += b.massPoints.length;
      const start = performance.now();
      await advance(w,true);
      times.push(performance.now()-start);
    }
  } finally { w.dispose(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  assert.ok(dir,'Usage: node scripts/sensory-families.mjs EMPTY_DIRECTORY');
  await mkdir(dir,{recursive:true});
  const gpu = await nativeFlowProvider();
  for (const seed of [6113,8053,9461])
    for (const rules of seed===8053 ? [138,139] : [139,138])
      await survey(dir,seed,rules,gpu,r=>console.log(JSON.stringify(r)));
}
