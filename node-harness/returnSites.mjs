// A named destination may persist after its source stops being terminal.
// Resolve it against the complete program, including jumps and waits.
import assert from 'node:assert/strict';
import { readSample } from './siteSamples.mjs';
import { growthSource } from '../scripts/support-descent.mjs';
import { organismDraws } from '../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { attempts } from '../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { RETURN_RULES, returnIndex, validAddress } from '../sim-server/public/full-sim/js/engine/growthReturn.mjs';

export function returnPlan(program) {
  const index = returnIndex(program);
  const id = q => q.site?.id ?? null;
  const grow = program.filter(q => q.op === 'GROW');
  const straight = index >= 0 && program.every(q => ['GROW','WAIT','INC','DEC'].includes(q.op));
  return {
    sites: grow.map(q => ({id:id(q), target:q.site?.resumeAt ?? null})),
    passLimit: straight ? grow.reduce((n,q) => n + attempts(q.attempts), 0) : null,
    cycle: index < 0 ? [] : program.slice(index).map(id)
  };
}
export function inspectReturns(body, row) {
  const plan = returnPlan(body.growthGenome.growthProgram);
  assert.equal(plan.sites.length, row.sites.length);
  Object.assign(row, plan);
  delete row.ages;
}
export const readReturnSample = path => readSample(path, inspectReturns, inspectReturns);

const count = (rows, test) => rows.reduce((n, r) => n + Number(!!test(r)), 0);
const same = (a, b) => a.length === b.length && a.every((k,i) => k === b[i]);
const active = b => !!b.cycle.length;
const genes = b => b.sites.filter(q => q.target != null);
const kept = v => v.source.roles.length && v.target.roles.length;
function person({id,sites,cycle,passLimit}) {
  const index = new Map();
  for (const [i,q] of sites.entries())
    if (validAddress(q.id)) index.set(q.id, index.has(q.id) ? null : i);
  return {id,sites,cycle,passLimit,index,views:[],children:[]};
}

function observe(b, row, tick) {
  const {view:v, parent, donor, born, frame, release, conceived, gen} = row;
  const birth = {parent,donor,born,frame,release,conceived,gen};
  if (b.views.length) {
    assert.deepEqual(b.birth,birth);
    assert(b.latest < tick);
  } else b.birth = birth;
  b.latest = tick;
  const sample = {tick,age:v.age,n:v.n,region:v.region,offspring:v.offspring,calls:v.attempts};
  b.views.push(sample);
  if (!active(b)) return;
  // With no earlier branch or jump, consuming more than a complete
  // pass of maximum budgets implies a return even without any purchases.
  if (b.passLimit != null && v.attempts > b.passLimit) b.repeat ??= tick;
  const i = b.index.get(b.cycle[0]), j = b.index.get(b.cycle.at(-1));
  if (i == null || j == null) return;
  const target = v.work[i], source = v.work[j];
  Object.assign(sample,{target,source});
  const prev = b.views.at(-2);
  if (prev) assert(prev.target.paid <= target.paid && prev.source.paid <= source.paid);
  // Both sites can pay on the first pass. A second target payment
  // necessarily followed a return, as can a new payment after the
  // terminal site had paid at an earlier observation.
  if (target.paid > 1 || (prev?.source.paid && target.paid > prev.target.paid)) b.targetAfter ??= tick;
  // A second terminal purchase also certifies a trip through the target,
  // even if no target proposal cleared the reserve and placement checks.
  if (b.targetAfter != null || source.paid > 1) b.repeat ??= tick;
  if (source.paid && target.paid) b.both ??= tick;
  if (kept(sample)) b.retained = sample;
}

function collect(samples) {
  const end = samples.at(-1), people = new Map(), snapshots = [];
  let tick = -1, births = 0;
  for (const s of samples) {
    for (const k of ['seed','rules','controller','scale','habitat']) assert.equal(s[k],end[k]);
    assert(tick < s.tick && s.births >= births);
    tick = s.tick; births = s.births;
    const live = [];
    for (const row of [...s.bodies,...s.donors]) {
      const b = people.get(row.id) ?? person(row);
      assert.deepEqual(b.sites,row.sites);
      assert.deepEqual(b.cycle,row.cycle);
      assert.equal(b.passLimit,row.passLimit);
      people.set(row.id,b);
      if (row.view) {
        observe(b,row,tick);
        live.push(b);
      }
    }
    snapshots.push({tick,living:live.length,carriers:count(live,b=>genes(b).length),
      active:count(live,active),bothPaid:count(live,b=>b.both),bothKept:count(live,b=>b.retained?.tick===tick)});
  }
  return {people,snapshots};
}

const origins = () => ({founder:0,unknownParent:0,ambiguous:0,newSite:0,added:0,retargeted:0,inherited:0});
function origin(b,q) {
  if (b.birth.parent == null) return 'founder';
  const p = b.supplier;
  if (!p) return 'unknownParent';
  if (b.index.get(q.id) == null || p.index.get(q.id) === null) return 'ambiguous';
  if (!p.index.has(q.id)) return q.id.startsWith('site-'+b.id+'-') ? 'newSite' : 'ambiguous';
  const prior = p.sites[p.index.get(q.id)].target;
  return prior == null ? 'added' : prior === q.target ? 'inherited' : 'retargeted';
}
function priorGenes(parent, child, totals) {
  for (const q of genes(parent)) {
    totals.opportunities++;
    const i = child.index.get(q.id);
    if (parent.index.get(q.id) == null || i === null) totals.ambiguous++;
    else if (i === undefined) totals.siteLost++;
    else if (child.sites[i].target == null) totals.cleared++;
    else if (child.sites[i].target !== q.target) totals.retargeted++;
    else {
      totals.inherited++;
      if (q.id === parent.cycle.at(-1) && q.id !== child.cycle.at(-1)) totals.becameLatent++;
      if (q.id !== parent.cycle.at(-1) && q.id === child.cycle.at(-1)) totals.reactivated++;
    }
  }
}
function candidate(b) {
  return {id:b.id,...b.birth,programParent:b.supplierId,route:b.route,transfer:b.at,
    cycle:b.cycle,passLimit:b.passLimit,origin:origin(b,b.sites.at(-1)),
    bothPaidBy:b.both,repeatBy:b.repeat,targetPaidAfterReturnBy:b.targetAfter,
    latest:b.views.at(-1),keptTogether:b.retained,
    sameCycleChildren:b.children.map(c=>({id:c.id,transfer:c.at,bothPaidBy:c.both,repeatBy:c.repeat,
      keptAt:c.retained?.tick}))};
}

export function returnCensus(input,{limit=10}={}) {
  const samples=input.slice().sort((a,b)=>a.tick-b.tick), end=samples.at(-1);
  assert([RETURN_RULES,166].includes(end?.rules) && Number.isSafeInteger(limit) && limit>=0);
  const {people,snapshots}=collect(samples), draws=organismDraws(end.seed);
  const observed=[...people.values()].filter(b=>b.views.length);
  const children=observed.filter(b=>b.birth.parent!=null), matched=[];
  const priors={opportunities:0,ambiguous:0,siteLost:0,cleared:0,retargeted:0,inherited:0,becameLatent:0,reactivated:0};
  for (const b of children) {
    const cross=b.birth.donor!=null;
    if (cross) assert(b.birth.frame!=null && b.birth.release<=b.birth.conceived && b.birth.conceived<=b.birth.born);
    const {source,at,pollen}=growthSource(b.birth,draws);
    const p=people.get(source);
    Object.assign(b,{supplier:p,supplierId:source,at,route:cross?(pollen?'pollen':'bearer'):'direct'});
    if (!p) continue;
    if (p.birth) assert(p.birth.born<at);
    priorGenes(p,b,priors);
    if (active(b) && same(b.cycle,p.cycle) && b.cycle.every(k=>b.index.get(k)!=null && p.index.get(k)!=null)) {
      p.children.push(b);
      matched.push(b);
    }
  }
  const all=origins(), resolved=origins(), plans=observed.filter(active);
  for (const b of observed) for (const q of genes(b)) all[origin(b,q)]++;
  for (const b of plans) resolved[origin(b,b.sites.at(-1))]++;
  const total=Object.values(all).reduce((n,k)=>n+k,0);
  const score=b=>[!!b.retained,b.children.some(c=>c.repeat&&c.both),!!b.repeat,!!b.both,b.latest===end.tick,b.children.length];
  plans.sort((a,b)=>{
    const u=score(a),v=score(b);
    for(let i=0;i<u.length;i++)if(u[i]!==v[i])return v[i]-u[i];
    return a.id-b.id;
  });
  return {seed:end.seed,scale:end.scale,rules:end.rules,snapshots,
    coverage:{admissions:end.births,sampledChildren:children.length,knownProgramParent:count(children,b=>b.supplier),
      frozenOnly:count(children,b=>b.supplier&&!b.supplier.birth),observed:observed.length},
    genes:{total,active:plans.length,latent:total-plans.length,carriers:count(observed,b=>genes(b).length),
      allOrigins:all,activeOrigins:resolved,priors},
    evidence:{sourcePaid:count(plans,b=>b.views.at(-1).source?.paid),targetPaid:count(plans,b=>b.views.at(-1).target?.paid),
      bothPaid:count(plans,b=>b.both),bothKept:count(plans,b=>b.retained),confirmedRevisit:count(plans,b=>b.repeat),
      targetPaidAfterReturn:count(plans,b=>b.targetAfter)},
    transmission:{sameCycle:matched.length,childPaidBoth:count(matched,b=>b.both),childRepeated:count(matched,b=>b.repeat),
      bothGenerationsPaidBoth:count(matched,b=>b.both&&b.supplier.both),
      bothGenerationsRepeated:count(matched,b=>b.repeat&&b.supplier.repeat),
      parentPaidBothBeforeTransferAndChildPaidBoth:count(matched,b=>b.both&&b.supplier.both<b.at)},
    candidates:plans.slice(0,limit).map(candidate)};
}
