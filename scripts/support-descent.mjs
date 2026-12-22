// node scripts/support-descent.mjs DIR/history.json ...
// Descriptive counts. The paid group is selected by survival, size,
// neighborhood and funding. Treat the whole world as one observation.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { organismDraws } from '../sim-server/public/full-sim/js/engine/organismDraws.mjs';

// R161 cross() chooses the frame and growth program from opposite
// parents on its first draw. Retrieve that choice even in older study
// logs without a frame record. No simulation random stream is touched.
export function growthSource(b,draws){
  if(b.donor===null)return {source:b.parent,at:b.conceived,pollen:false};
  assert(Number.isSafeInteger(b.release));
  const pollen=draws.fertilize(b.donor,b.release)()<.5;
  if(b.frame!=null)assert.equal(b.frame,pollen?b.parent:b.donor,'Disagreement with inherited frame');
  return pollen?{source:b.donor,at:b.release,pollen}:{source:b.parent,at:b.conceived,pollen};
}

const count=(items,predicate)=>items.reduce((n,x)=>n+Number(!!predicate(x)),0);
const sum=(items,read)=>items.reduce((n,x)=>n+read(x),0);
function activity(items){
  return {
    tips:items.length,updates:sum(items,x=>x.cellTicks),ate:count(items,x=>x.paidTicks),
    prey:sum(items,x=>x.prey),intake:sum(items,x=>x.intake),pushed:count(items,x=>x.pushTicks),
    saw:count(items,x=>x.sawTicks),anchored:count(items,x=>x.grippedTicks),
  };
}

export function supportDescent(h){
  assert.equal(h.rules,161);
  assert(Number.isSafeInteger(h.seed));
  const draws=organismDraws(h.seed);
  assert.equal(h.records.length,h.living+h.deaths);
  const people=new Map();
  for(const r of h.records){
    assert(!people.has(r.id));
    const genes=new Map();
    for(const [id,reach] of r.sites){
      // A duplicate has no unique assignment, even if both values match.
      genes.set(id,genes.has(id)?null:{reach,tips:[],buys:[],chain:[]});
    }
    people.set(r.id,{...r,genes,kids:[],first:Infinity});
  }
  const built=h.tips.filter(t=>t.built);
  assert.equal(built.length,h.built);
  assert.equal(h.tips.length,h.completed);
  const nearby=t=>t.nearest!==null;
  const within=t=>nearby(t) && t.reach!==null && t.reach>=t.nearest;
  const late=[];
  for(const t of h.tips){
    const b=people.get(t.id);
    assert(b && b.born<=t.tick);
    const g=b.genes.get(t.site);
    if(t.site!==null){
      assert(g);
      assert.equal(g.reach,t.reach);
      g.tips.push(t);
    }
    if(t.built){
      assert(within(t) && t.built.length<=t.reach);
      g.buys.push(t);
      b.first=Math.min(b.first,t.tick);
      if(t.built.afterLoss)late.push(t.built.afterLoss);
    }
  }

  // Count children once across both parents, retaining the earlier
  // opportunity clock for pollen. An admission after death still counts.
  const peopleList=[...people.values()];
  for(const child of peopleList){
    if(child.parent===null)continue;
    const parent=people.get(child.parent);
    assert(parent && parent.born<=child.born);
    parent.kids.push({child,at:child.conceived});
    if(child.donor!==null && child.donor!==child.parent){
      assert(Number.isSafeInteger(child.release));
      people.get(child.donor).kids.push({child,at:child.release});
    }
  }
  const carriers=peopleList.filter(b=>Number.isFinite(b.first));
  const later=new Set();
  for(const b of carriers)for(const {child,at} of b.kids)if(at>b.first)later.add(child);
  let longest=[],sameSite=0,unchanged=0,different=0,completed=0,reachable=0,again=0;
  const families=new Set();
  let pollenPrograms=0,pollenAgain=0,possible=0,pollenPossible=0;
  for(const b of peopleList){
    const {source,at,pollen}=growthSource(b,draws);
    if(pollen)pollenPrograms++;
    const parent=people.get(source);
    if(parent)for(const g of parent.genes.values()){
      if(!g?.buys.some(t=>t.tick<at))continue;
      possible++;
      if(pollen)pollenPossible++;
    }
    for(const [id,g] of b.genes){
      if(!g || g.reach===null)continue;
      const prior=parent?.genes.get(id);
      const earlier=prior?.buys.some(t=>t.tick<at);
      if(earlier){
        sameSite++;
        if(g.reach===prior.reach){
          unchanged++;
          if(g.tips.length)completed++;
          if(g.tips.some(within))reachable++;
          if(g.buys.length){again++;families.add(parent.id);if(pollen)pollenAgain++}
        }else different++;
      }
      if(!g.buys.length)continue;
      const prev=prior?.reach===g.reach && earlier?prior.chain:[];
      g.chain=[...prev,{id:b.id,site:id,reach:g.reach,tick:g.buys[0].tick,role:g.buys[0].role,pollen}];
      if(g.chain.length>longest.length)longest=g.chain;
    }
  }
  const offspring=[...later];
  return {
    seed:h.seed,tick:h.tick,generation:h.generation,individuals:h.records.length,
    completed:h.tips.length,near:count(h.tips,nearby),within:count(h.tips,within),
    purchases:built.length,builders:carriers.length,livingSupports:h.installed,
    firstGeneration:count(carriers,b=>b.born===0),
    held:count(built,t=>t.built.held),washed:count(built,t=>t.built.washed),
    sent:sum(built,t=>t.built.sent),received:sum(built,t=>t.built.received),
    use:activity(built.map(t=>t.built.use)),afterRootLoss:activity(late),
    admissionsAfterPurchase:offspring.length,withChildren:count(offspring,b=>b.kids.length),
    sites:{pollenPrograms,possible,pollenPossible,sameSite,unchanged,different,completed,reachable,again,pollenAgain,
      parents:families.size,longest},
  };
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  for(const path of process.argv.slice(2)){
    const h=JSON.parse(await readFile(path,'utf8'));
    console.log(JSON.stringify(supportDescent(h)));
  }
}
