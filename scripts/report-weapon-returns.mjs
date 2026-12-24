#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const sum = (rows,f) => rows.reduce((n,r)=>n+f(r),0);
const count = (rows,f) => rows.filter(f).length;
const overhead = r => r.point+r.motor+r.drive+r.resistance+r.venom+r.clean+r.repair;
const upkeep = r => r.base+r.protection+overhead(r);
const received = r => r.prey+r.seed+r.returned;

// Censor the entire owner if still living, even if some points were lost.
export function weaponReturns(worlds, thorn, completed=true) {
  const rows=[], episodes=[], owners=[];
  const byOwner=new Map(), outsiders=new Set(), damage=new Set();
  for (const w of worlds) {
    const ids = new Map(w.owners.map(o=>[o.id,o]));
    const include = new Set(), seen = new Set();
    for (const r of w.rows) {
      if (r.thorn !== thorn || !r.ticks) continue;
      const o = ids.get(r.id);
      assert(o && o.born<=r.start);
      if (completed && o.last>=w.tick) continue;
      if (!seen.has(o)) owners.push(o);
      seen.add(o);
      if (!byOwner.has(o)) byOwner.set(o,[]);
      byOwner.get(o).push(r);
      rows.push(r);
      include.add(r.key);
    }
    for (const e of w.episodes) if (include.has(e.key)) {
      episodes.push(e);
      if (e.loss>0 && (!e.kin || e.kin === 'similar')) outsiders.add(w.rows[e.key]);
      if (e.loss>0 || e.worn) damage.add(w.rows[e.key]);
    }
  }
  for (const r of rows) {
    assert(Number.isFinite(upkeep(r)+received(r)+r.loss+r.self));
    if (thorn) assert.equal(r.seed+r.prey+r.drive+r.motor,0);
  }
  assert.equal(sum(rows,r=>r.encounters),episodes.length);
  assert.equal(sum(rows,r=>r.hits),sum(episodes,e=>e.hits));
  const amounts = Object.fromEntries(['base','protection','point','motor','drive','resistance','venom','clean','repair',
    'prey','seed','returned','trapped','scavenged','debris','self','family','loss','stings'].map(k=>[k,sum(rows,r=>r[k])]));
  const groups=[...byOwner.values()];
  const cells = {
    ownersHitting:count(groups,g=>g.some(r=>r.loss>0)),
    ownersWoundingSelf:count(groups,g=>g.some(r=>r.self>0)),
    ownersLosingMoreToSelf:count(groups,g=>sum(g,r=>r.self)>sum(g,r=>r.loss)),
    ownersCoveredExtra:count(groups,g=>sum(g,received)>=sum(g,overhead)),
    ownersCoveredPointAndVenom:thorn ? count(groups,g=>sum(g,received)>=sum(g,r=>r.point+r.venom)) : undefined,
    ownersCovered:count(groups,g=>sum(g,received)>=sum(g,upkeep)),
    hitOutsideImmediateFamily:outsiders.size,
    wornOrWoundedOrCut:count(rows,r=>damage.has(r)||r.linkCuts||r.webs),
    recoveredPointAndVenom:thorn ? count(rows,r=>received(r)>=r.point+r.venom && r.point>0) : undefined,
    owners:owners.length, parents:count(owners,o=>o.children), cells:rows.length, ticks:sum(rows,r=>r.ticks),
    touched:count(rows,r=>r.encounters), injured:count(rows,r=>r.loss>0),
    hitSpan:count(rows,r=>r.linkCuts || r.webs), hurtSelf:count(rows,r=>r.self),
    preyPaid:count(rows,r=>r.prey>0), gotDebris:count(rows,r=>r.returned),
    coveredExtra:count(rows,r=>received(r)>0 && received(r)>=overhead(r)),
    covered:count(rows,r=>received(r)>=upkeep(r)),
    coveredFromPrey:count(rows,r=>r.prey>=upkeep(r)),
    coveredWithSelf:count(rows,r=>received(r)>=upkeep(r)+r.self),
  };
  const contact = {
    episodes:episodes.length, noLoad:count(episodes,e=>!e.loaded), wearOnly:count(episodes,e=>e.worn && !e.loss),
    drained:count(episodes,e=>e.loss>0), drainedOneUnit:count(episodes,e=>e.loss>=1),
    onePercentInOneHit:count(episodes,e=>e.fraction>=.01),
    ticks:sum(episodes,e=>e.ticks), loaded:sum(episodes,e=>e.loaded), hits:sum(episodes,e=>e.hits),
  };
  return {cells,contact,energy:{...amounts,overhead:sum(rows,overhead),upkeep:sum(rows,upkeep),received:sum(rows,received)}};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const worlds=process.argv.slice(2).map(path=>JSON.parse(readFileSync(path)));
  if (!worlds.length) throw Error('Usage: node scripts/report-weapon-returns.mjs WORLD.json [...]');
  assert.equal(new Set(worlds.map(w=>w.seed)).size,worlds.length);
  for (const w of worlds) {
    assert.equal(w.owners.length,w.births+w.history[0].pop);
    console.log(JSON.stringify({seed:w.seed,tick:w.tick,scale:w.scale,physics:w.physics,births:w.births,
      series:w.history.filter(h=>h.tick%3000===0 || h.tick===w.tick).map(h=>[h.tick,h.thorns,h.fangs,h.pop]),
      thorns:weaponReturns([w],true).cells}));
  }
  for (const completed of [true,false]) for (const thorn of [true,false])
    console.log(JSON.stringify({completed,thorn,...weaponReturns(worlds,thorn,completed)}));
}
