#!/usr/bin/env node
// Track actual stage expression across parent-child edges in a moving 4×
// Tidelands population. The default removes introductions for this run only.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { startChrome } from './webgpu-world.mjs';

// A stage qualifies once at least one bud emerges. A copied row of buds is
// still just one stage. Require the same site, material seed and entire gene
// and at least two expressed stages in every generation, including the first.
export function summarizeTrace({ rows, lineage, genes, ids, ...world }) {
  const builds = new Map();
  let emerged = 0, funded = 0;
  for (const row of rows) {
    funded += row.copies;
    emerged += row.cells.length;
    if (!row.cells.length) continue;
    if (!builds.has(row.id)) builds.set(row.id, new Map());
    const sites = builds.get(row.id);
    if (!sites.has(row.site)) sites.set(row.site, new Set());
    sites.get(row.site).add(row.stage);
  }
  let multiple = 0, descendants = 0, longest = [], commonSite;
  for (const [id,sites] of builds) {
    let qualifies = false;
    for (const [site,stages] of sites) {
      if (stages.size < 2) continue;
      qualifies = true;
      const chain = [];
      let b = lineage[id];
      const gene = b?.sites[site];
      if (gene == null || !genes[gene]) throw Error('Missing birth record for '+id);
      while (b && b.sites[site] === gene && builds.get(b.id)?.get(site)?.size >= 2) {
        chain.push(b.id);
        if (b.parent == null) break;
        b = lineage[b.parent];
      }
      if (chain.length > longest.length) {
        longest = chain.reverse();
        commonSite = site;
      }
    }
    if (qualifies) {
      multiple++;
      if (lineage[id].gen > 0) descendants++;
    }
  }
  const chain = longest.map(id => ({id,gen:lineage[id].gen,plan:lineage[id].plan,
    ages:rows.filter(r => r.id===id && r.site===commonSite && r.cells.length).map(r => r.age)}));
  return {...world, started:builds.size, multiple, descendants, stages:rows.length, funded, emerged, commonSite, chain};
}

// Executed inside the private Chrome page. Read the birth program once.
// observeBud runs when an actual cell attaches, before it leaves the queue.
async function trace(w, end) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { planClass } = await import('./observatory/planClass.mjs');
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Workers unavailable');
  const genes = [], lineage = [], rows = [], geneIndex = new Map(), seen = new WeakMap();
  function readBirths() {
    for (const b of w.population) {
      if (lineage[b.id]) continue;
      const sites = {};
      for (const op of b.growthGenome.growthProgram) if (op.site?.sequence) {
        const gene = JSON.stringify([op.site.seed,op.site.sequence]);
        if (!geneIndex.has(gene)) { geneIndex.set(gene,genes.length); genes.push(gene); }
        sites[op.site.id] = geneIndex.get(gene);
      }
      lineage[b.id] = {id:b.id,gen:b.generation,parent:b.parentBodyId,tick:w.tick,sites,plan:planClass(b)};
    }
  }
  readBirths();
  w.state.spatialGrid.observeBud = (b,item,active,program) => {
    if (b.maturation !== program) {
      const m = /^dev\/(site-\d+-\d+)\/(\d+)\//.exec(item.point.policyOrigin);
      if (!m) return;
      const site = b.growthGenome.growthProgram.find(o => o.site?.id===m[1])?.site;
      const s = site?.sequence?.stages[+m[2]];
      if (!s) return;
      const row = {id:b.id,tick:w.tick,age:b.absoluteAgeTicks,copies:program.pending.length,
        role:s.role,site:m[1],stage:+m[2],from:s.from,onset:s.age,cells:[]};
      rows.push(row);
      for (const bud of program.pending) seen.set(bud,row);
    }
    const row = seen.get(item);
    if (!row) return;
    if (row.role !== item.point.nodeType || row.age < row.onset) throw Error('Incorrect stage');
    row.cells.push([w.tick,item.point.nodeType,item.point.policyOrigin.split('/').slice(0,7).join('/')]);
  };
  while (w.tick < end) {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('Lost WebGPU');
    readBirths();
  }
  return {tick:w.tick,rules:w.rules,pop:w.population.length,births:w.births,deaths:w.deaths,
    physics:w.state.instabilityTelemetry.totalPhysicsRemoved,floor:w.planFloor,genes,lineage,rows};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {values} = parseArgs({options:{seed:{type:'string',default:'1321'},ticks:{type:'string',default:'3600'},
    floor:{type:'boolean'},raw:{type:'boolean'}}});
  const seed = Number(values.seed), ticks = Number(values.ticks);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || !Number.isSafeInteger(ticks) || ticks < 1)
    throw Error('Expected an unsigned 32-bit seed and positive whole tick count.');
  const browser = await startChrome({seed,scale:4,rules:213,habitat:'tidelands',controller:'adaptive',
    planFloorEnabled:!!values.floor}, {intervene:trace});
  try {
    const log = await browser.intervene(ticks);
    console.log(JSON.stringify({seed,...(values.raw ? log : summarizeTrace(log))},null,2));
  } finally { await browser.dispose(); }
}
