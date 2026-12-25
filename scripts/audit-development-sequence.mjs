#!/usr/bin/env node
// Isolate developmental variation from inheritance and environmental change.
// Restore a founder independently for each trial. Keep the scaffold still
// and refill energy before every step. Placement, cost and maturation use
// the engine, but these counts cannot measure survival in a moving world.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { createBasin, CURRENT_RULES, DT, habitats } from '../sim-server/public/observatory/world.mjs';
import { planClass } from '../sim-server/public/observatory/planClass.mjs';
import { encodeBody, decodeBody } from '../sim-server/public/observatory/specimens.mjs';

function trial(world, bytes, id, seed, ticks) {
  const body = decodeBody(bytes, world.state, world.rules, world.bodyScale);
  // Keep inherited site identities. A separate body ID allows any encoded
  // variation in angle to show up even on otherwise identical scaffolds.
  body.id = id;
  const cells = [], purchases = [];
  const lengths = new Map(body.growthGenome.growthProgram.filter(op => op.site?.sequence)
    .map(op => [op.site.id, op.site.sequence.stages.length]));
  body.spatialGrid = {
    observeGrowthPurchase(b, site) {
      const use = b.growthProgramState.siteUses?.get(site?.id);
      const stage = use > 0 && use <= lengths.get(site?.id) ? use - 1 : null;
      purchases.push({ age:b.absoluteAgeTicks, site:site?.id ?? null, stage, firstCell:cells.length });
    },
  };
  withRandomSource(mulberry32(seed), () => {
    for (let age=1; age<=ticks; age++) {
      body.absoluteAgeTicks = age;
      body.creatureEnergy = body.currentMaxEnergy;
      const first = body.massPoints.length;
      if (!body._attemptGrowthStep(DT, null)) continue;
      for (const p of body.massPoints.slice(first)) {
        const supports = body.springs.filter(s => s.p1===p || s.p2===p)
          .map(s => body.massPoints.indexOf(s.p1===p ? s.p2 : s.p1));
        cells.push({ age, role:p.nodeType, origin:p.policyOrigin ?? null, supports });
      }
    }
  });
  return { id, seed, purchases, cells };
}

function counts() {
  return { founders:0, cellsAdded:0, anyGrew:0, allGrew:0, sameFirstRole:0, sameFirstCell:0,
    sameFirstAge:0, sameSequence:0, sameTimedSequence:0, allMultipleBuilds:0,
    sameMultipleBuilds:0, sameTimedMultipleBuilds:0, allMultipleStages:0,
    sameMultipleStages:0, sameTimedMultipleStages:0 };
}

const material = p => [p.role,p.origin,p.supports];

// Compare only the purchased stages here, excluding later plastic growth.
// Retain the full list above so a match here cannot hide divergent adults.
function stages(copy, timed) {
  const rows = [];
  for (const [i,p] of copy.purchases.entries()) {
    if (p.stage == null) continue;
    const cells = copy.cells.slice(p.firstCell, copy.purchases[i+1]?.firstCell);
    rows.push([p.site,p.stage,timed ? cells : cells.map(material)]);
  }
  return rows;
}

function multipleStages(copy) {
  const first = new Map();
  for (const p of copy.purchases) {
    if (p.stage == null) continue;
    if (first.has(p.site) && first.get(p.site) !== p.stage) return true;
    first.set(p.site,p.stage);
  }
  return false;
}

// All agreement counts require positive expression in every copy. Compare
// the full ordered list through the cutoff, including any trailing cells.
// One purchase can unfold several cells over many ticks. Only separate
// purchases qualify as multiple builds, including repeat use of a site.
export function compareCopies(copies) {
  if (copies.length < 2) throw Error('Need at least two copies.');
  const result = counts();
  result.founders = 1;
  result.cellsAdded = copies.reduce((n,c) => n + c.cells.length, 0);
  result.anyGrew = Number(result.cellsAdded > 0);
  if (copies.some(c => !c.cells.length)) return result;
  result.allGrew = 1;
  const same = f => Number(new Set(copies.map(c => JSON.stringify(f(c)))).size === 1);
  result.sameFirstRole = same(c => c.cells[0].role);
  result.sameFirstCell = same(c => material(c.cells[0]));
  result.sameFirstAge = same(c => c.cells[0].age);
  result.sameSequence = same(c => c.cells.map(material));
  result.sameTimedSequence = same(c => c.cells);
  if (copies.every(c => c.purchases.length >= 2)) {
    result.allMultipleBuilds = 1;
    result.sameMultipleBuilds = result.sameSequence && same(c => c.purchases.map(p => [p.site,p.stage,p.firstCell]));
    result.sameTimedMultipleBuilds = result.sameTimedSequence && same(c => c.purchases);
    if (copies.every(multipleStages)) {
      result.allMultipleStages = 1;
      result.sameMultipleStages = same(c => stages(c,false));
      result.sameTimedMultipleStages = same(c => stages(c,true));
    }
  }
  return result;
}

export async function auditDevelopment({
  seed=1321, rules=CURRENT_RULES, ticks=2000, scale=4, copies=4, id, sameId=false,
  habitat='tidelands', controller='adaptive',
}={}) {
  if (![seed,rules,ticks,scale,copies].every(Number.isSafeInteger) || ticks<=0 || copies<2 ||
      seed<0 || seed>0xffffffff || !Object.hasOwn(habitats,habitat) ||
      (id!==undefined && (!Number.isSafeInteger(id) || id<0)))
    throw Error('Expected a valid seed, habitat, rules, scale, positive tick count and at least two copies.');
  const w = await createBasin({ seed, rules, scale, habitat, controller, gpu:false, planFloorEnabled:false });
  try {
    if (id!==undefined && !w.living.has(id)) throw Error('Unknown founder ' + id);
    if (copies * w.population.length > 0xffffffff) throw Error('Trial seeds would repeat.');
    const total = counts(), withSequence = counts(), withoutSequence = counts(), byPlan = {};
    const result = { seed, rules, scale, habitat, controller, ticks, copies, sameId, total, withSequence, withoutSequence, byPlan };
    for (const b of w.population) {
      if (id!==undefined && id!==b.id) continue;
      const plan = planClass(b);
      const sequence = b.growthGenome.growthProgram.some(op => !!op.site?.sequence);
      const bytes = encodeBody(b);
      const trials = Array.from({length:copies}, (_,i) =>
        trial(w,bytes,sameId ? b.id : b.id+i*w.population.length,b.id*copies+i+1,ticks));
      const stats = compareCopies(trials);
      for (const group of [total,sequence ? withSequence : withoutSequence,byPlan[plan] ??= counts()])
        for (const key in stats) group[key] += stats[key];
      if (id!==undefined) result.example = {id,plan,sequence,trials};
    }
    return result;
  } finally { w.dispose(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const numeric = ['seed','rules','scale','ticks','copies','id'];
  const options = Object.fromEntries([...numeric,'habitat','controller'].map(k => [k,{type:'string'}]));
  const {values} = parseArgs({options:{...options, 'same-id':{type:'boolean'}}});
  for (const k of numeric) if (k in values) values[k] = Number(values[k]);
  console.log(JSON.stringify(await auditDevelopment({...values,sameId:values['same-id']}),null,2));
}
