#!/usr/bin/env node
// A stricter sensitivity check than the simulation's parent/sibling rule.
// Trace both seed and pollen parents, always within one world's ledger.
// Optical exposure is a prerequisite for visual pursuit, never proof.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { upkeep } from './report-weapon-returns.mjs';
import { startChrome } from './webgpu-world.mjs';

const sum=(rows,f)=>rows.reduce((n,row)=>n+f(row),0);
const count=(rows,f)=>rows.filter(f).length;

export function familyRows(w) {
  const people=new Map(w.owners.map(o=>[o.id,o]));
  const roots=new Map(), bills=new Map();
  assert.equal(people.size,w.owners.length,'Duplicate ID');
  // Shared ancestors always imply a shared founding ancestor in a
  // complete pedigree. An unknown parent invalidates this test.
  for (const o of [...w.owners].sort((a,b)=>a.born-b.born)) {
    const parents=[o.parentBodyId,o.pollenParentId].filter(id=>id!==null);
    const set=new Set();
    for (const id of parents) {
      assert(roots.has(id),'Incomplete pedigree for '+o.id);
      for (const root of roots.get(id)) set.add(root);
    }
    if (!parents.length) set.add(o.id);
    roots.set(o.id,set);
  }
  const receipts=w.owners.some(o=>o.victims!==undefined);
  const sites=new Map(w.rows.map(r=>[r.key,r]));
  for (const r of w.rows) {
    if (r.thorn||r.surface||!r.ticks) continue;
    const o=people.get(r.id);
    assert(o,'Missing owner');
    let b=bills.get(r.id);
    if (!b) {
      b={id:r.id,seed:w.seed,roots:[...roots.get(r.id)],done:o.last<w.tick,children:o.children,
        cost:0,prey:0,outside:0,unassigned:0,receipts,meals:[]};
      bills.set(r.id,b);
    }
    b.cost+=upkeep(r)+r.self;
    b.prey+=r.prey;
    b.outside+=r.prey-r.preyKin;
    if (!receipts) b.unassigned+=r.embedded;
  }
  // Earlier audits only name victims of direct strikes. Never invent
  // an identity for a later withdrawal through a lodged fang.
  if (!receipts) for (const e of w.episodes) {
    if (!(e.loss>0)) continue;
    const r=sites.get(e.key);
    if (r.thorn||r.surface||!r.ticks) continue;
    const b=bills.get(r.id);
    const m=b.meals.find(m=>m.id===e.victim);
    if (m) m.energy+=e.loss;
    else b.meals.push({id:e.victim,energy:e.loss});
  }
  for (const b of bills.values()) {
    if (receipts) b.meals=(people.get(b.id).victims??[]).map(m=>({...m}));
    assert(Math.abs(sum(b.meals,m=>m.energy)+b.unassigned-b.prey)<1e-7*Math.max(1,b.prey),
      'Missing receipts for '+b.id);
    for (const m of b.meals) {
      assert(roots.has(m.id),'Unknown victim');
      m.shared=b.roots.some(id=>roots.get(m.id).has(id));
      if (receipts) {
        assert(Number.isSafeInteger(m.first) && (m.seen===null ||
          (Number.isSafeInteger(m.seen)&&m.seen<=m.first)),'Missing sight timing');
        m.prior=m.seen!==null&&m.seen<m.first;
      }
    }
    b.strict=sum(b.meals,m=>m.shared?0:m.energy);
  }
  return [...bills.values()];
}

export function summarize(rows) {
  const complete=rows.length>0 && rows.every(r=>r.receipts);
  const all=rows.flatMap(b=>b.meals);
  const strict=all.filter(m=>!m.shared);
  const covered=rows.filter(b=>b.strict>=b.cost);
  return {
    owners:rows.length,feeding:count(rows,b=>b.prey>0),coveredOutside:count(rows,b=>b.outside>=b.cost),
    strictFeeding:count(rows,b=>b.strict>0),strictCovered:covered.length,
    strictParents:count(covered,b=>b.children>0),
    maxStrictCovered:count(rows,b=>b.outside>=b.cost && b.strict+b.unassigned>=b.cost),
    pairs:all.length,strictPairs:strict.length,prey:sum(rows,b=>b.prey),
    strictPrey:sum(rows,b=>b.strict),unassigned:sum(rows,b=>b.unassigned),
    priorSight:complete?{
      pairs:count(all,m=>m.prior),strictPairs:count(strict,m=>m.prior),
      owners:count(rows,b=>b.meals.some(m=>m.prior)),
      strictOwners:count(rows,b=>b.meals.some(m=>!m.shared&&m.prior)),
      strictCoveredWithSight:count(covered,b=>b.meals.some(m=>!m.shared&&m.prior)),
      strictCoveredFromSight:count(covered,b=>sum(b.meals,m=>!m.shared&&m.prior?m.energy:0)>=b.cost),
      strictEnergy:sum(strict,m=>m.prior?m.energy:0)
    }:null,
  };
}

function kin(dir) {
  const worlds=readdirSync(dir).filter(f=>/^w\d+\.json$/.test(f))
    .map(f=>JSON.parse(readFileSync(join(dir,f),'utf8')));
  assert(worlds.length && new Set(worlds.map(w=>w.seed)).size===worlds.length,'Missing or duplicate seeds');
  const {tick,rules,scale}=worlds[0];
  const report=(seed,rows)=>console.log(JSON.stringify({dir,seed,tick,rules,scale,
    completed:summarize(rows.filter(r=>r.done)),includingSurvivors:summarize(rows)}));
  const all=[];
  for(const w of worlds) {
    assert(w.tick===tick&&w.scale===scale&&w.rules===rules,'Inconsistent run parameters');
    const rows=familyRows(w);
    all.push(...rows);
    report(w.seed,rows);
  }
  report('all',all);
}

// Three continuations of the same private save. Suppress the physical
// attraction alone, after the normal command and energy debit. A field
// from the victim or a third animal remains active in every treatment.
async function pull(resume,id,victim,until) {
  assert([id,victim,until].every(Number.isSafeInteger)&&id!==victim,'Choose two different IDs and a final tick');
  const host=await startChrome({resume},{async intervene(saved,{id,victim,until,mode}){
    // Share a private browser, never a world, across treatments.
    let w=saved;
    if(saved.replayed) {
      const {loadStream}=await import('./observatory/checkpoints.mjs');
      w=await loadStream((await fetch('resume')).body,undefined,{gpu:true});
      if(!w.fluid.solver||w.tick!==saved.opening||w.seed!==saved.seed||w.rules!==saved.rules)
        throw Error('Could not restore the original checkpoint');
    } else {
      saved.replayed=true;
      saved.opening=w.tick;
    }
    try {
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Workers unavailable');
      const {NodeType:N,EyeTargetType:E}=await import('./full-sim/js/classes/constants.js');
      const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
      const grid=w.state.spatialGrid,a=w.living.get(id),b=w.living.get(victim);
      if (!a || !b || w.tick>=until) throw Error('Need a checkpoint before the interaction with both animals alive');
      const gap=()=>Math.hypot(wrapDelta(a.observation.path.x-b.observation.path.x,w.width),
        wrapDelta(a.observation.path.y-b.observation.path.y,w.height));
      const r={id,victim,mode,start:w.tick,before:gap(),beforeEnergy:a.creatureEnergy,first:null,
        pay:0,reverse:0,withheld:0,ownPush:0,otherPush:0,ownForce:0,otherForce:0,ownEye:0,otherEye:0};
      grid.observeExchange=(who,v,gain)=>{
        if(who===a&&v===b){
          r.first??=w.tick;
          r.pay+=gain;
        }
        if(who===b&&v===a)r.reverse+=gain;
      };
      grid.omitFieldForce=(who,p,v)=>{
        if(who===a&&p.nodeType===N.ATTRACTOR&&(mode==='all'||(v===b&&mode==='omit'))){
          if(!r.first)r.withheld++;
          return true;
        }
      };
      grid.observeFieldForce=(who,p,v)=>{
        if(r.first||p.nodeType!==N.ATTRACTOR)return;
        if(who===a&&v===b)r.ownForce++;
        if(who===b&&v===a)r.otherForce++;
      };
      grid.observeRecoil=who=>{
        if(r.first)return;
        if(who===a)r.ownPush++;
        if(who===b)r.otherPush++;
      };
      const eye=p=>p.nodeType===N.EYE&&p.eyeTargetType===E.FOREIGN_BODY_POINT;
      while(w.tick<until){
        if(!r.first){
          if(a.massPoints.some(eye))r.ownEye++;
          if(b.massPoints.some(eye))r.otherEye++;
        }
        w.step();
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
        if(!w.living.has(a.id)||!w.living.has(b.id))break;
      }
      return {...r,tick:w.tick};
    } finally { await w.dispose(); }
  }});
  try {
    const rows=[];
    for (const mode of ['natural','omit','all']) {
      const r=await host.intervene({id,victim,until,mode});
      if (rows.length) assert.deepEqual([r.start,r.before,r.beforeEnergy],
        [rows[0].start,rows[0].before,rows[0].beforeEnergy]);
      rows.push(r);
      console.log(JSON.stringify(r));
    }
  } finally { await host.dispose(); }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode,...args]=process.argv.slice(2);
  if(mode==='kin'&&args.length) for(const dir of args) kin(dir);
  else if(mode==='pull'&&args.length===4)await pull(args[0],...args.slice(1).map(Number));
  else if(mode==='owners'&&args.length>=2) {
    const ids=new Set(args.slice(1).map(Number));
    for (const row of familyRows(JSON.parse(readFileSync(args[0],'utf8'))))
      if (ids.delete(row.id)) console.log(JSON.stringify(row));
    assert(!ids.size,'Missing fang owners');
  } else throw Error('Usage: family-pursuit.mjs kin DIR [DIR ...] | owners AUDIT.json ID ... | pull WORLD.ngz OWNER VICTIM END_TICK');
}
