// node scripts/support-outcomes.mjs DIRECTORY ... > results.json
// Matched growth opportunities can differ after the first purchase. Keep
// every opening individual in the primary comparison, even if it died first.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const modes=['original','cost','support'];
const sum=(array,get)=>array.reduce((s,v)=>s+get(v),0);
const count=(array,get)=>sum(array,v=>Number(!!get(v)));

function cohort(run,rows){
  // Use a common calendar window after offers end. Earlier deaths contribute
  // zero survivor ticks. Birth timing refers to conception or pollen release.
  const ids=new Set(rows.map(x=>x.id)),children=new Map();
  for(const r of rows)for(const child of r.children){
    if(children.has(child.id))assert.deepEqual(children.get(child.id),child);
    else children.set(child.id,child);
  }
  const admissions=[...children.values()];
  const fresh=admissions.filter(c=>(c.fertilized??c.born)>run.from);
  const late=fresh.filter(c=>(c.release??c.born)>run.end);
  const losses=rows.flatMap(r=>r.losses.filter(v=>v.tick>run.end));
  return {
    n:rows.length,alive:count(rows,r=>r.final),
    survivorTicks:sum(rows,r=>Math.max(0,(r.death==null?run.to:r.death-1)-run.end)),
    finalCells:sum(rows,r=>r.final?.size??0),
    splits:losses.length,shed:sum(losses,r=>r.shed),lostReserve:sum(losses,r=>r.energy),
    admissions:admissions.length,fromEarlierSeeds:admissions.length-fresh.length,
    conceived:fresh.length,reproduced:count(fresh,c=>c.offspring.length),
    afterOffer:late.length,afterOfferReproduced:count(late,c=>c.offspring.length),
    pendingNewSeeds:count(run.pending,s=>(ids.has(s.a)||ids.has(s.b)) && s.fertilized>run.from),
  };
}

function tips(run,participants){
  const tips=participants.map(r=>r.ready);
  const cost=sum(tips,r=>r.price);
  return {
    ...cohort(run,participants),quoted:cost,paid:run.mode==='original'?0:cost,
    tipTicks:sum(tips,r=>r.activity.cellTicks),retained:sum(tips,r=>r.activity.remaining),
    detached:count(participants,r=>r.losses.some(l=>l.tip==='shed')),
    rootGone:count(tips,r=>r.rootGone!=null),
    tipOutlastedRoot:count(tips,r=>r.rootGone!=null && (r.tipGone??Infinity)>r.rootGone),
    grippers:count(tips,r=>r.held),held:sum(tips,r=>r.held),received:sum(tips,r=>r.received),
    sent:sum(tips,r=>r.sent),washed:sum(tips,r=>r.washed),washedBy:sum(tips,r=>r.washedBy),
    pushTicks:sum(tips,r=>r.activity.pushTicks),waterImpulse:sum(tips,r=>r.activity.waterImpulse),
    sawTicks:sum(tips,r=>r.activity.sawTicks),intake:sum(tips,r=>r.activity.intake),
  };
}

export function compareSupport(runs) {
  const [ref]=runs;
  const opening=r=>[r.seed,r.rules,r.scale,r.from,r.end,r.to,r.only,r.opening.map(p=>[p.id,p.size,p.age,p.energy])];
  assert.deepEqual(runs.map(r=>r.mode),modes);
  for(const r of runs)assert.deepEqual(opening(r),opening(ref));
  const matched=new Set();
  // Same opening body, completion tick, cell origin and chosen neighbor.
  // Affected by earlier interventions. No equality of local conditions
  // or independence is implied by this descriptive subgroup.
  for(const [i,b] of ref.opening.entries()){
    const t=b.ready;
    if(!t || !t.origin || !t.root || !t.target)continue;
    if(runs.every(r=>{
      const v=r.opening[i].ready;
      return v && v.tick===t.tick && v.role===t.role && v.origin===t.origin &&
        v.root===t.root && v.target===t.target;
    }))matched.add(b.id);
  }
  const arms={};
  for(const r of runs){
    const available=r.opening.filter(b=>b.ready);
    assert.equal(available.length,r.finals.ready??0);
    arms[r.mode]={living:r.living,all:cohort(r,r.opening),available:tips(r,available),
      matched:tips(r,available.filter(b=>matched.has(b.id)))};
  }
  return {seed:ref.seed,from:ref.from,offerThrough:ref.end,to:ref.to,matched:[...matched],arms};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const directories=process.argv.slice(2);
  if(!directories.length)throw Error('Provide one or more output directories');
  const results=[];
  for(const dir of directories){
    const arms=[];
    for(const name of modes)arms.push(JSON.parse(await readFile(join(dir,name+'.json'),'utf8')));
    results.push(compareSupport(arms));
  }
  console.log(JSON.stringify(results,null,2));
}
