#!/usr/bin/env node
// Use one audit per seed per directory. Rows from the two directories
// share a starting seed, never an owner identity or a later trajectory.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { upkeep, weaponReturns } from './report-weapon-returns.mjs';

const count=(a,f)=>a.filter(f).length;
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);

// Join within a single world. A pollen donor and a seed parent can both
// reproduce through one child. Require the child's own paid fang upkeep,
// even when that child remained alive at the end of the observation.
function ownersIn(w) {
  const people=new Map(w.owners.map(o=>[o.id,o])), byId=new Map();
  for (const r of w.rows) {
    if (r.thorn || r.surface || !r.ticks) continue;
    assert(Number.isFinite(r.preyKin) && r.preyKin>=0 && r.preyKin<=r.prey,'Need audited kin receipts');
    let owner=byId.get(r.id);
    if (!owner) {
      owner={seed:w.seed,o:people.get(r.id),outside:0,bill:0,fangs:0,laterChild:false,
        laterFangChild:false,parents:[],completed:people.get(r.id).last<w.tick};
      byId.set(r.id,owner);
    }
    owner.fangs++;
    owner.outside+=r.prey-r.preyKin;
    owner.bill+=upkeep(r)+r.self;
  }
  for (const child of w.owners) for (const id of new Set([child.parentBodyId,child.pollenParentId])) {
    const p=byId.get(id);
    if (!p || p.o===child || !Number.isSafeInteger(p.o.firstOutsideMeal) || p.o.firstOutsideMeal<0 ||
        child.born<=p.o.firstOutsideMeal) continue;
    p.laterChild=true;
    const next=byId.get(child.id);
    if (!next) continue;
    p.laterFangChild=true;
    next.parents.push(p);
  }
  return [...byId.values()];
}

// Both ends of every link must independently break even. Identities
// are local to a run. A parent's other offspring never lengthen a chain.
function transmission(covered) {
  const links=new Map(), parents=new Set();
  let best;
  for (const child of [...covered].sort((a,b)=>a.o.born-b.o.born)) {
    let prev;
    for (const p of child.parents) {
      const link=links.get(p);
      if (!link) continue;
      parents.add(p);
      if (!prev || link.length>prev.length) prev=link;
    }
    const link={child,prev,length:1+(prev?.length ?? 0)};
    links.set(child,link);
    if (!best || link.length>best.length) best=link;
  }
  const chain=[];
  if (best?.prev) for (let link=best;link;link=link.prev) {
    const {seed,o,fangs,outside,bill,completed}=link.child;
    chain.push({seed,id:o.id,gen:o.gen,fangs,outside,bill,completed});
  }
  return {coveredParentsWithCoveredChildAfterMeal:parents.size,longestCoveredChain:chain.reverse()};
}

export function fangEconomy(worlds) {
  const owners=worlds.flatMap(ownersIn);
  // Missing observations in older reports are unknown, including for a
  // sample with no successes. Never impute a diet or a parent's meal time.
  const pedigree=worlds.every(w=>w.owners.every(o=>'parentBodyId' in o && 'pollenParentId' in o &&
    'firstOutsideMeal' in o));
  const diet=worlds.every(w=>w.owners.every(o=>[o.intakePrey,o.intakeLight,o.intakeOther].every(Number.isFinite)));
  const total=diet && sum(worlds,w=>sum(w.owners,o=>o.intakePrey+o.intakeLight+o.intakeOther));
  const worldPreyShare=total ? sum(worlds,w=>sum(w.owners,o=>o.intakePrey))/total : null;
  function sample(completed) {
    const {cells:c,energy:e}=weaponReturns(worlds,false,completed);
    const all=owners.filter(p=>!completed || p.completed).sort((a,b)=>b.outside-a.outside);
    // Compare lifetime receipts and costs. Birth timing is relative to
    // the first outside meal, not the time accumulated receipts broke even.
    const covered=all.filter(p=>p.outside>=p.bill);
    assert.equal(all.length,c.owners);
    if (all.length) assert.equal(covered.length,c.ownersCoveredOutsideFamily);
    const outside=sum(all,p=>p.outside);
    let partial=0, half=0;
    while (partial<outside/2) partial+=all[half++].outside;
    const majority=({o})=>o.intakePrey>o.intakeLight+o.intakeOther;
    // Keep family meals in the denominator. A parent that ate mostly
    // its own offspring is different from one that hunted outside kin.
    const outsideMajority=({o,outside})=>2*outside>o.intakePrey+o.intakeLight+o.intakeOther;
    return {
      owners:all.length,parents:c.parents,atePrey:c.ownersFeeding,ateOutside:count(all,p=>p.outside>0),
      coveredPrey:c.ownersCoveredFromPreyWithSelf,coveredOutside:covered.length,
      coveredOutsideParents:count(covered,p=>p.o.children>0),
      coveredParentsWithChildAfterMeal:pedigree?count(covered,p=>p.laterChild):null,
      coveredParentsWithFangChildAfterMeal:pedigree?count(covered,p=>p.laterFangChild):null,
      multipleFangs:count(all,p=>p.fangs>1),coveredWithMultipleFangs:count(covered,p=>p.fangs>1),
      ...pedigree?transmission(covered):{coveredParentsWithCoveredChildAfterMeal:null,longestCoveredChain:null},
      majorityPrey:diet?count(all,majority):null,
      majorityPreyParents:diet?count(all,p=>majority(p) && p.o.children>0):null,
      majorityOutside:diet?count(all,outsideMajority):null,
      majorityOutsideParents:diet?count(all,p=>outsideMajority(p) && p.o.children>0):null,
      fangs:c.cells,fangTicks:c.ticks,fangsCoveredPrey:c.coveredFromPreyWithSelf,
      fangEnergy:{upkeep:e.upkeep,self:e.self,seed:e.seed,prey:e.prey,outside,netOutside:outside-e.upkeep-e.self},
      outsideLeaders:outside>0?{seed:all[0].seed,id:all[0].o.id,share:all[0].outside/outside,ownersForHalf:half}:null,
    };
  }
  return {worldPreyShare,completed:sample(true),includingSurvivors:sample(false)};
}

export function compareEconomies(before,after) {
  assert(before.length,'No w*.json audit files');
  const groups=after?[before,after]:[before];
  for (const group of groups) {
    assert.equal(group.length,before.length,'Unequal numbers of seeds');
    assert.equal(new Set(group.map(w=>w.seed)).size,group.length,'Duplicate seed');
    for (const w of group) {
      assert(w.rules===group[0].rules && w.tick===before[0].tick && w.scale===before[0].scale,
        'Check rules, duration and scale');
      assert.equal(w.owners.length,w.births+w.history[0].pop,'Missing owner');
    }
  }
  const seeds=before.map(w=>w.seed).sort((a,b)=>a-b);
  return [...seeds,null].map(seed=>{
    const runs=groups.map(group=>{
      const worlds=seed===null?group:group.filter(w=>w.seed===seed);
      assert(worlds.length,'Unmatched seed '+seed);
      return {rules:group[0].rules,...fangEconomy(worlds)};
    });
    return {seed:seed??'all',scale:before[0].scale,tick:before[0].tick,before:runs[0],after:runs[1]};
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const dirs=process.argv.slice(2);
  if (!dirs.length || dirs.length>2) throw Error('Usage: node scripts/compare-fang-economy.mjs BEFORE_DIR [AFTER_DIR]');
  const audits=dirs.map(dir=>readdirSync(dir).filter(f=>/^w\d+\.json$/.test(f))
    .map(f=>JSON.parse(readFileSync(join(dir,f),'utf8'))));
  for (const row of compareEconomies(...audits)) console.log(JSON.stringify(row));
}
