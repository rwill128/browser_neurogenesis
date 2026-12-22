// Compare complete cohort runs from scripts/renewal-choices.mjs. Subjects
// are paired within a world. Birth IDs are local to ONE continuation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const modes=['ordinary','pivot','other'];
const stages=['all','preformed','during','direct','newSeed','oldPollen','newPollen','fresh'];
const byName=(keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
const totals=xs=>byName(Object.keys(xs[0]),k=>sum(xs,x=>{
  assert(Number.isFinite(x[k]),'Missing measure '+k);
  return x[k];
}));
const byId=(a,b)=>a.id-b.id;
const formed=(c,from)=>c.donor===null||c.fertilized>from;

export function readChoices(dir) {
  return byName(modes,m=>JSON.parse(readFileSync(join(dir,m+'.json'),'utf8')));
}

// Compare recorded opening fields, never size, energy or admissions after treatment.
function opening(r,mode) {
  const {id,born,generation,trait,pivot,other,drop,lifeLeft,contrast,amount,size,energy,initialKids}=r;
  assert(Number.isSafeInteger(id)&&id>=0&&drop.length>=2&&pivot!==other&&!drop.includes(pivot));
  assert.equal(amount,Math.min(.2,trait,1-trait));
  assert(amount>0&&r.points.length===2);
  const points=r.points.map(({role,locus,age,life,prior,expressed},i)=>{
    const direction=mode==='ordinary'?0:mode==='pivot'?1:-1;
    assert.equal(expressed,trait+(i===0?direction:-direction)*amount,'Incorrect site expression');
    return {role,locus,age,life,prior};
  });
  const limb=r.limb.cells.map(({cell,type,origin})=>({cell,type,origin}));
  assert.deepEqual(limb.map(p=>p.cell-1),drop,'Limb differs from opening selection');
  return {id,born,generation,trait,pivot,other,drop,lifeLeft,contrast,amount,size,energy,initialKids,points,limb};
}

function subjects(w) {
  const {from,to,results}=w;
  assert(!w.clip&&results.length,'Expected full cohort, omit the optional focal ID');
  const ids=new Set(results.map(r=>r.id));
  assert.equal(ids.size,results.length,'Duplicate subject');
  const rows=results.slice().sort(byId);
  for(const r of rows){
    assert.equal(r.livingTicks,(r.dead==null?to:r.dead-1)-from);
    assert.equal(r.limb.start,from);
    assert.equal(r.limb.end,r.dead??to);
    assert.equal(r.applied,Math.min(...r.points.map(p=>p.gone??to))-from);
  }
  return rows;
}

function admissions(rows,{from,to}) {
  const ids=new Set(rows.map(r=>r.id)), known=new Map();
  for(const r of rows)for(const c of r.children){
    assert(c.id>rows.at(-1).id&&Number.isSafeInteger(c.id)&&c.tick>from&&c.tick<=to);
    assert(c.parent===r.id||c.donor===r.id,'Unrelated child');
    if(c.donor===null)assert(c.release===null&&c.fertilized===null,'Direct child has a seed journey');
    else assert(Number.isSafeInteger(c.release)&&Number.isSafeInteger(c.fertilized)&&
      c.release<=c.fertilized&&c.fertilized<=c.tick,'Missing or invalid seed timing');
    assert(c.offspring.every(id=>Number.isSafeInteger(id)&&id>c.id),'Invalid descendant ID');
    if(!known.has(c.id))known.set(c.id,{child:c,parents:new Set()});
    const {child,parents}=known.get(c.id);
    assert.deepEqual(c,child,'Co-parents disagree');
    assert(!parents.has(r.id),'Duplicate admission for parent');
    parents.add(r.id);
  }
  const children=[];
  for(const {child:c,parents} of known.values()){
    assert.deepEqual(parents,new Set([c.parent,c.donor].filter(id=>ids.has(id))),'Missing co-parent entry');
    children.push(c);
  }
  children.sort(byId);
  for(let i=1;i<children.length;i++)assert(children[i-1].tick<=children[i].tick,'Unordered admissions');
  return children;
}

// Only IDs, not dates, were saved for grandchildren. For a fixed follow-up
// age, bracket the first grandchild between dated admissions by monotonic ID.
// A younger child is ineligible regardless of early success or early death.
function reproduction(rows,w,age) {
  const children=admissions(rows,w), ids=new Set(rows.map(r=>r.id));
  const during=children.filter(c=>formed(c,w.from));
  const newSeed=during.filter(c=>c.donor!==null);
  const groups={all:children,preformed:children.filter(c=>!formed(c,w.from)),during,
    direct:during.filter(c=>c.donor===null),newSeed,
    oldPollen:newSeed.filter(c=>c.release<=w.from),newPollen:newSeed.filter(c=>c.release>w.from),
    fresh:during.filter(c=>c.donor===null||c.release>w.from)};
  const bounds=new Map();
  for(const c of children){
    if(c.tick+age>w.to||!c.offspring.length)continue;
    const first=Math.min(...c.offspring);
    const earliest=children.findLast(x=>x.id<=first).tick;
    const latest=children.find(x=>x.id>=first)?.tick??w.to;
    bounds.set(c.id,{lower:latest<=c.tick+age,upper:earliest<=c.tick+age});
  }
  return byName(stages,k=>{
    const cs=groups[k], count=fn=>cs.filter(fn).length;
    return {admitted:cs.length,alive:count(c=>c.alive),reproduced:count(c=>c.offspring.length),
      grandchildren:new Set(cs.flatMap(c=>c.offspring)).size,
      primaryOnly:count(c=>ids.has(c.parent)&&!ids.has(c.donor)),pollenOnly:count(c=>!ids.has(c.parent)),
      both:count(c=>ids.has(c.parent)&&ids.has(c.donor)),eligible:count(c=>c.tick+age<=w.to),
      byAgeMin:count(c=>bounds.get(c.id)?.lower),byAgeMax:count(c=>bounds.get(c.id)?.upper)};
  });
}

function measures(r,from) {
  const {limb,applied,livingTicks,cellTicks,renewalCost,lostEnergy,shed,food,prey,light}=r;
  const born=r.children.filter(c=>formed(c,from));
  // A working cell can expire later in the same step. Count its work in
  // limbTicks, but use end-of-step attachment for the two duration measures.
  const attached=limb.cells.map(c=>c.lostAt==null?livingTicks:c.lostAt-from-1);
  assert(attached.every(t=>Number.isSafeInteger(t)&&t>=0&&t<=livingTicks));
  return {livingTicks,alive:+(r.dead===null),cellTicks,applied,limbTicks:limb.cellTicks,
    limbIntact:Math.min(...attached),limbAny:Math.max(...attached),
    pushTicks:limb.pushTicks,waterImpulse:limb.waterImpulse,limbIntake:limb.intake,
    food,prey,light,renewalCost,lostEnergy,shed,withChild:+!!born.length,
    withReproducingChild:+born.some(c=>c.offspring.length)};
}

// Direction counts describe matched animals; they are not independent replicates.
function paired(lhs,rhs) {
  return byName(Object.keys(lhs[0]),k=>{
    const delta=lhs.map((x,i)=>x[k]-rhs[i][k]);
    const up=delta.filter(d=>d>1e-9).length, down=delta.filter(d=>d< -1e-9).length;
    return {delta:sum(delta,d=>d),up,down,tied:delta.length-up-down};
  });
}
const contrasts=(fn)=>({
  pivotVsOrdinary:fn('pivot','ordinary'),otherVsOrdinary:fn('other','ordinary'),pivotVsOther:fn('pivot','other'),
});

function compare(group,age) {
  const {seed,from,to,rules,scale,digest}=group.ordinary;
  assert.match(digest,/^[a-f0-9]{64}$/,'Missing ordinary replay digest');
  const rows=byName(modes,mode=>{
    const w=group[mode];
    assert.deepEqual([w.seed,w.from,w.to,w.rules,w.scale,w.mode],[seed,from,to,rules,scale,mode]);
    return subjects(w);
  });
  const expected=rows.ordinary.map(r=>opening(r,'ordinary'));
  for(const mode of ['pivot','other'])
    assert.deepEqual(rows[mode].map(r=>opening(r,mode)),expected,'Different opening cohort');
  const scores=byName(modes,m=>rows[m].map(r=>measures(r,from)));
  const overlaps=expected.map(r=>r.drop.includes(r.other));
  const outside=xs=>xs.filter((_,i)=>!overlaps[i]);
  const arms=byName(modes,m=>({totals:totals(scores[m]),children:reproduction(rows[m],group[m],age)}));
  return {seed,digest,n:expected.length,otherOnLimb:overlaps.filter(Boolean).length,arms,
    paired:contrasts((a,b)=>paired(scores[a],scores[b])),
    outside:overlaps.every(Boolean)?null:contrasts((a,b)=>paired(outside(scores[a]),outside(scores[b])))};
}

function combine(worlds,field) {
  const ws=worlds.filter(w=>w[field]);
  if(!ws.length)return null;
  return byName(Object.keys(ws[0][field]),contrast=>byName(Object.keys(ws[0][field][contrast]),k=>{
    const shifts=ws.map(w=>w[field][contrast][k]);
    const perSubject=shifts.map(r=>r.delta/(r.up+r.down+r.tied));
    const up=perSubject.filter(d=>d>1e-9).length,down=perSubject.filter(d=>d< -1e-9).length;
    return {...totals(shifts),meanPerWorld:sum(perSubject,d=>d)/ws.length,
      worldsUp:up,worldsDown:down,worldsTied:ws.length-up-down};
  }));
}

export function renewalCohort(groups,age=1000) {
  assert(groups.length,'Expected at least one cohort');
  const {from,to,rules,scale}=groups[0].ordinary;
  assert(Number.isSafeInteger(age)&&age>0&&age<=to-from,'Invalid follow-up age');
  for(const {ordinary:w} of groups)
    assert.deepEqual([w.from,w.to,w.rules,w.scale],[from,to,rules,scale],'Mismatched trials');
  const worlds=groups.map(g=>compare(g,age)).sort((a,b)=>a.seed-b.seed);
  assert.equal(new Set(worlds.map(w=>w.seed)).size,worlds.length,'Repeated world seed');
  const arms=byName(modes,m=>({totals:totals(worlds.map(w=>w.arms[m].totals)),
    children:byName(stages,k=>totals(worlds.map(w=>w.arms[m].children[k])))}));
  return {from,to,rules,scale,age,n:sum(worlds,w=>w.n),otherOnLimb:sum(worlds,w=>w.otherOnLimb),
    arms,paired:combine(worlds,'paired'),outside:combine(worlds,'outside'),worlds};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [age,...paths]=process.argv.slice(2);
  if(!paths.length)throw Error('Expected FOLLOWUP_TICKS DIR [DIR ...]');
  console.log(JSON.stringify(renewalCohort(paths.map(readChoices),Number(age)),null,2));
}
