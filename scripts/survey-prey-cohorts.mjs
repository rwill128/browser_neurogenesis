#!/usr/bin/env node
// node scripts/survey-prey-cohorts.mjs --rules 177 --seed 1321 --ticks 18000 --save cohort.json
// node scripts/survey-prey-cohorts.mjs --summarize cohort.json
// A dedicated parallel WebGPU world. Only recorded admissions, completed
// age checks and transfers cross the browser bridge. Never drive a live tab.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import { startChrome } from './webgpu-world.mjs';
import { opponent, summarizeFangDiets } from './audit-fang-diets.mjs';
import { browserScales, CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';

// This function executes in Chrome. Transfers are grouped only while both
// endpoints stay in the same age bins. The first tick identifies the start
// of a real exchange for replay. Distinct directions keep separate totals.
async function collect(w, { ticks, omit }) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  if (w.tick || !await enableParallelFlow(w) || !await enableParallelDrift(w, 2))
    throw Error('Start a fresh world with three workers.');
  const grid = w.state.spatialGrid, records = new Map(), living = new Map(), due = new Map(), pairs = new Map();
  // Keep the other direction and every other pair in the ordinary world.
  if (omit) {
    const match = (a,b) => a.id === omit.attacker && b.id === omit.victim;
    if (omit.mechanism === 'pressure') grid.omitBitePressure = match;
    else grid.omitEmbeddedMeal = match;
  }
  function admit(b) {
    const { id, parentBodyId: parent, pollenParentId: donor } = b;
    if (records.has(id)) throw Error('Duplicate birth.');
    records.set(id, { id, birth:w.tick, parent:parent ?? null, donor:donor ?? null, death:null, checks:[] });
    living.set(id, b);
    if (!w.tick) return;
    for (const age of [600, 1200, 1800]) {
      const when = w.tick + age;
      if (when > ticks) break;
      if (!due.has(when)) due.set(when, []);
      due.get(when).push(id);
    }
  }
  function intake(b) {
    return { t:w.tick, light:b.energyGainedFromPhotosynthesis, food:b.energyGainedFromEating, prey:b.energyGainedFromPredation };
  }
  for (const b of w.population) admit(b);
  const bin = (t, birth) => Math.min(3, Math.floor((t - birth - 1) / 600));
  if ('observeExchange' in grid) throw Error('Exchange observation already in use.');
  grid.observeExchange = (attacker, victim, paid) => {
    const a = attacker.id, b = victim.id, key = a + '/' + b;
    let p = pairs.get(key);
    if (!p) {
      p = { a, b, total:0, meals:[] };
      pairs.set(key, p);
    }
    const t = w.tick, m = p.meals, prev = m[m.length-2];
    const ta = records.get(a).birth, tb = records.get(b).birth;
    if (!(paid > 0) || t <= ta || t <= tb) throw Error('Invalid prey transfer.');
    if (m.length && bin(t,ta) === bin(prev,ta) && bin(t,tb) === bin(prev,tb)) m[m.length-1] += paid;
    else m.push(t, paid);
    p.total += paid;
  };
  let births = 0, deaths = 0;
  try {
    for (let t = 1; t <= ticks; t++) {
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver || w.tick !== t) throw Error('Incomplete WebGPU run.');
      if (w.births !== births) {
        for (const b of w.population) if (b.observation.tick === t) admit(b);
        births = w.births;
      }
      if (w.deaths !== deaths) {
        for (const [id,b] of living) if (!w.living.has(id)) {
          const r = records.get(id);
          r.death = t;
          r.end = intake(b);
          living.delete(id);
        }
        deaths = w.deaths;
      }
      for (const id of due.get(t) ?? []) if (living.has(id))
        records.get(id).checks.push(intake(living.get(id)));
      due.delete(t);
    }
  } finally { delete grid.observeExchange; }
  let energy = w.state.globalEnergyGains.predation;
  for (const [id,b] of living) {
    records.get(id).end = intake(b);
    energy += b.energyGainedFromPredation;
  }
  return { seed:w.seed, rules:w.rules, habitat:w.habitat, scale:w.scale, controller:w.controller, backend:w.fluid.backend,
    omit, records:[...records.values()], pairs:[...pairs.values()],
    stats:[{ i:w.tick, born:w.births, deaths:w.deaths, alive:w.population.length, energy }] };
}

export async function runSurvey({ seed, scale, rules, ticks, omit }) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || !browserScales('archipelago').includes(scale) ||
      !Number.isSafeInteger(ticks) || ticks <= 1800 || !Number.isSafeInteger(rules) || rules<177 || rules > CURRENT_RULES)
    throw Error('Expected Archipelago R177 or later, unsigned seed, browser scale and >1800 ticks.');
  if (omit !== undefined) {
    const parts = /^(pressure|draw)\/(\d+)\/(\d+)$/.exec(omit);
    if (!parts || rules < 178 || !parts.slice(2).every(s=>Number.isSafeInteger(+s)) || +parts[2] === +parts[3])
      throw Error('Expected --omit pressure/attacker/victim or draw/attacker/victim in rules 178 or later.');
    omit = { mechanism:parts[1], attacker:+parts[2], victim:+parts[3] };
  }
  const host = await startChrome({ seed, scale, rules, habitat:'archipelago', controller:'adaptive' }, { intervene:collect });
  try { return await host.intervene({ ticks, omit }); }
  finally { await host.dispose(); }
}

// The older audit verifies totals including deaths and all kinship classes.
// Its later-age tables require an extra follow-up. Here every bin uses the
// same fixed birth cohort. Parent counts always use child admissions at ages
// 601–1800. A child can precede a later meal or hatch after a parent's death.
// The examples retain both timestamps and parental status at admission.
export function summarizePrey(raw) {
  const checked = summarizeFangDiets(raw);
  const { seed, scale, habitat, rules, tick, backend, born, deaths, alive, byOpponent, terminal } = checked;
  const all = new Map(raw.records.map(r => [r.id,r]));
  const cohort = new Map();
  for (const r of raw.records) if (r.birth > 0 && r.birth + 1800 <= tick)
    cohort.set(r.id,{ r, children:[], balances:[new Map(),new Map(),new Map()] });
  for (const c of raw.records) for (const id of new Set([c.parent,c.donor])) {
    const a = cohort.get(id);
    if (!a || c.birth <= a.r.birth + 600 || c.birth > a.r.birth + 1800) continue;
    a.children.push({ id:c.id, tick:c.birth, route:c.donor === null ? 'direct' : id === c.donor ? 'donor' : 'seed',
      alive:a.r.death === null || a.r.death > c.birth });
  }
  function add(id, peer, t, key, amount) {
    const a = cohort.get(id);
    if (!a || t > a.r.birth + 1800) return;
    const bin = a.balances[Math.floor((t - a.r.birth - 1) / 600)];
    if (!bin.has(peer)) bin.set(peer,{ id:peer, relation:opponent(a.r,all.get(peer)), gain:0, loss:0 });
    const row = bin.get(peer);
    row[key] += amount;
    if (key === 'gain') row.first = Math.min(t,row.first ?? t);
  }
  for (const {a,b,meals} of raw.pairs) for (let i=0; i<meals.length; i+=2) {
    add(a,b,meals[i],'gain',meals[i+1]);
    add(b,a,meals[i],'loss',meals[i+1]);
  }
  const windows = [600,1200,1800].map(endAge => ({
    endAge, alive:0, any:0, majority:0, otherMajority:0, afterReciprocal:0, afterLoss:0,
    otherAfterLoss:0, parents:0, majorityParents:0, otherAfterLossParents:0,
  }));
  const examples = [];
  let parents = 0;
  for (const { r, children, balances } of cohort.values()) {
    const bins = [];
    if (children.length) parents++;
    let previous = { prey:0, light:0, food:0 };
    for (const [i,summary] of windows.entries()) {
      const end = r.birth + summary.endAge;
      if (r.death !== null && r.death <= end) break;
      const sample = r.checks.find(x=>x.t===end);
      assert.ok(sample,'Missing intake check');
      const prey = sample.prey - previous.prey, light = sample.light - previous.light, food = sample.food - previous.food;
      assert.ok([prey,light,food].every(n=>Number.isFinite(n) && n>=0),'Invalid interval intake');
      previous = sample;
      const peers = [...balances[i].values()];
      let gross = 0, lost = 0, other = 0, reciprocal = 0;
      for (const p of peers) {
        gross += p.gain;
        lost += p.loss;
        // Net opposite transfers in either chronological order in this bin.
        reciprocal += Math.min(p.gain,p.loss);
        if (p.relation === 'other') other += p.gain;
      }
      assert.ok(Math.abs(gross-prey) <= 1e-8 * Math.max(1,gross,prey),'Unmatched window intake');
      const resources = light + food;
      const flags = {
        majority:prey > resources, otherMajority:other > resources,
        afterReciprocal:prey - reciprocal > resources, afterLoss:prey - lost > resources,
        // Exclude parents, offspring and shared parents (including pollen).
        // More distant relatives can still contribute. Charge ALL bite losses.
        otherAfterLoss:other - lost > resources,
      };
      summary.alive++;
      if (prey > 0) summary.any++;
      for (const k in flags) if (flags[k]) summary[k]++;
      if (children.length) {
        summary.parents++;
        if (flags.majority) summary.majorityParents++;
        if (flags.otherAfterLoss) summary.otherAfterLossParents++;
      }
      bins.push({ end, prey, light, food, other, lost, reciprocal, ...flags, peers });
    }
    if (bins.some(b=>b.majority)) examples.push({
      id:r.id, birth:r.birth, death:r.death, parent:r.parent, donor:r.donor, bins, children,
    });
  }
  const tally = group => ({
    animals:group.length, parents:group.filter(a=>a.children.length).length,
    parentsWhileAlive:group.filter(a=>a.children.some(c=>c.alive)).length,
    alive1800:group.filter(a=>a.bins.length===3).length,
  });
  const repeated = flag => examples.filter(a=>a.bins.some((b,i)=>b[flag] && a.bins[i-1]?.[flag]));
  assert.equal(cohort.size,checked.complete.births);
  assert.equal(windows[0].majority,checked.complete.primary.animals);
  assert.equal(windows[0].majorityParents,checked.complete.primary.reproduced);
  return { seed, scale, habitat, rules, tick, backend, controller:raw.controller, born, deaths, alive,
    omit:raw.omit, totals:terminal.totals, byOpponent, eligible:cohort.size, parents, windows,
    at600:checked.complete, anyMajority:tally(examples), repeated:tally(repeated('majority')),
    otherAfterLoss:tally(examples.filter(a=>a.bins.some(b=>b.otherAfterLoss))),
    repeatedOtherAfterLoss:tally(repeated('otherAfterLoss')), examples };
}

async function main() {
  const keys = ['seed','scale','ticks','rules','save','summarize','omit'];
  const { values:v } = parseArgs({ options:Object.fromEntries(keys.map(k=>[k,{ type:'string' }])) });
  if (v.summarize && Object.keys(v).length > 1) throw Error('Use --summarize on its own.');
  const raw = v.summarize ? JSON.parse(await readFile(v.summarize,'utf8')) :
    await runSurvey({ seed:Number(v.seed ?? 1321), scale:Number(v.scale ?? 4),
      rules:Number(v.rules ?? CURRENT_RULES), ticks:Number(v.ticks ?? 18000), omit:v.omit });
  if (v.save) await writeFile(v.save,JSON.stringify(raw),{ flag:'wx' });
  console.log(JSON.stringify(summarizePrey(raw)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
