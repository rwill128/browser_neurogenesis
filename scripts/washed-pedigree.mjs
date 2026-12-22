// node scripts/washed-pedigree.mjs WEAPON_WASHES.json FAMILY_HISTORY.json
// One row per physical weapon and injured animal. The final pedigree
// counts collapse repeated exposures to a single first wash per payer.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {cohort} from './weapon-washes.mjs';

export function washedPedigree(r,h){
  assert(r.seed===h.seed && h.tick===r.to && r.scale===h.scale && r.rules===h.rules);
  const summary=cohort(r),people=new Map();
  for(const p of h.records){
    assert(!people.has(p.id));
    people.set(p.id,{...p,parents:[],children:[]});
  }
  for(const p of people.values()){
    if(p.born===0){assert.equal(p.parent,null);assert.equal(p.donor,null);continue}
    for(const [id,at] of [[p.parent,p.conceived],[p.donor,p.release]]){
      if(id===null)continue;
      const source=people.get(id);
      assert(source && source.born<p.born && Number.isSafeInteger(at) && at>=source.born && at<=p.born);
      source.children.push({p,at});
      p.parents.push(source);
    }
    assert(p.parents.length);
  }
  function ancestry(p){
    if(!p.ancestors){
      p.ancestors=new Set([p.id]);
      for(const source of p.parents)for(const id of ancestry(source))p.ancestors.add(id);
    }
    return p.ancestors;
  }
  function relation(a,b){
    const x=ancestry(a),y=ancestry(b);
    for(const id of x)if(y.has(id))return 'common';
    return 'disjoint';
  }
  function subject(id,t){
    const p=people.get(id);
    assert(p && p.born<=t && (p.death===null || p.death>=t));
    return p;
  }
  const groups={},index=new Map();
  for(const c of r.cases){
    if(c.firstWound===null || c.firstWound+r.window>r.to)continue;
    const t=c.firstWash??c.firstWound;
    const payer=subject(c.victim,t),owner=subject(c.owner,t);
    const key=relation(payer,owner);
    const g=groups[key]??={injured:0,gripped:0,washed:0,laterWounds:0,started:0};
    g.injured++;
    if(c.laterGrips)g.gripped++;
    if(!c.washes)continue;
    g.washed++;
    if(c.repeatHits)g.laterWounds++;
    if(!c.initialWashes && !c.priorWashes)g.started++;
    if(!index.has(payer) || t<index.get(payer))index.set(payer,t);
  }
  let living=0,admissions=0,reproducing=0,parents=0,grandparents=0;
  for(const [payer,t] of index){
    if(!payer.death)living++;
    const kids=new Set(payer.children.filter(e=>e.at>t).map(e=>e.p));
    const again=[...kids].filter(child=>child.children.length);
    if(kids.size)parents++;
    if(again.length)grandparents++;
    admissions+=kids.size;
    reproducing+=again.length;
  }
  return {...summary,groups,uniquePayers:index.size,living,parents,grandparents,admissions,reproducing};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const load=async file=>JSON.parse(await readFile(file,'utf8'));
  console.log(JSON.stringify(washedPedigree(await load(process.argv[2]),await load(process.argv[3]))));
}
