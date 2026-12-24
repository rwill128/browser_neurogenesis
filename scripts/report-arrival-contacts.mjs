#!/usr/bin/env node
// Import only continuous, verified recordings for the same survey.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {readHunt,at,journeys} from './report-island-hunts.mjs';

const add=(a,key,x=1)=>{a[key]=(a[key]??0)+x};
const sum=(rows,f)=>rows.reduce((s,r)=>s+f(r),0);

export function readIntervals(world,dirs){
  const observations=new Map();
  let through=0;
  for(const dir of dirs){
    const files=readdirSync(dir).filter(f=>/^\d+\.gz$/.test(f)).sort((a,b)=>parseInt(a)-parseInt(b));
    assert.ok(files.length,'Empty recording');
    for(const file of files){
      const {seed,from,tick,rows,checks}=JSON.parse(gunzipSync(readFileSync(dir+'/'+file)));
      assert.equal(seed,world.end.seed);
      assert.equal(from,through+1,'Missing or overlapping intervals');
      assert.equal(tick,parseInt(file));
      through=tick;
      for(const [t,id,x,y,cells,energy,prey,food,light] of checks){
        assert.ok(t>=from && t<=tick);
        if(!observations.has(id))observations.set(id,new Map());
        const byTick=observations.get(id);
        assert.ok(!byTick.has(t));
        byTick.set(t,{x,y,cells,energy,prey,food,light,events:[]});
      }
      for(const [t,id,...event] of rows)observations.get(id).get(t).events.push(event);
    }
  }
  assert.equal(through,world.end.tick,'Incomplete survey');
  return observations;
}

export function encounter(visit,world,observed){
  const {id,arrival,to,stay}=visit;
  const r=world.lives.get(id),bank=areasFor(world),end=arrival+stay-1;
  const opening=at(r,arrival);
  const pairs=new Map(),counts={},ticks={},poses=[];
  const self={};
  const offspring=new Set([id]);
  for(const i of offspring)for(const c of world.lives.get(i).children)offspring.add(c.id);
  const before=new Set(r.bites.filter(b=>b.t<=arrival).map(b=>b.victim));
  const pairFor=other=>{
    if(!pairs.has(other)){
      const v=world.lives.get(other);
      const previous=at(v,arrival-1);
      pairs.set(other,{id:other,previousVictim:before.has(other),descendant:offspring.has(other),
        resident:previous!=null&&bank(previous.i)===to,counts:{},ticks:{}});
    }
    return pairs.get(other);
  };
  let matched=0;
  const targets=new Map(r.path.filter(p=>p.t>=arrival&&p.t<=end).map(p=>[p.t,p]));
  for(let t=arrival;t<=end;t++){
    const data=observed.get(t);
    assert.ok(data,'Missing tick '+t+' for #'+id);
    const sample=targets.get(t);
    if(sample){
      matched++;
      for(const key of ['x','y','cells','energy','prey','food','light'])
        assert.ok(Math.abs(sample[key]-data[key])<=1e-5,'Replay mismatch at '+t+' #'+id);
    }
    const pose=data.events.find(e=>e[1]==='pose');
    if(t===arrival){
      if(pose)poses.push([t,...pose.slice(2,6)]);
      continue; // Same first-stay definition as report-island-hunts.
    }
    assert.ok(pose,'Missing pre-strike geometry');
    const [, ,fangs,active,axes,cells]=pose;
    if(!poses.length||[fangs,active,axes,cells].some((x,i)=>x!==poses.at(-1)[i+1]))
      poses.push([t,fangs,active,axes,cells]);
    const flags=new Set(),seen=new Map();
    if(fangs)flags.add('armed');
    if(active)flags.add('active');
    if(axes)flags.add('projected');
    for(const [other,kind,...v] of data.events){
      if(kind==='pose')continue;
      if(other===id){add(self,kind);continue}
      const pair=pairFor(other);
      if(!seen.has(other))seen.set(other,new Set());
      const pairFlags=seen.get(other);
      const mark=k=>{pairFlags.add(k);flags.add(k)};
      const count=(k,n=1)=>{add(pair.counts,k,n);add(counts,k,n)};
      count(kind);mark(kind);
      pair.first??=t;
      pair.last=t;
      if(kind==='near'){
        pair.minGap=Math.min(pair.minGap??Infinity,v[0]);
        if(v[0]<=5)mark('close');
        if(v[1])mark('range');
        if(v[2])mark('powered');
        if(v[3])mark('aligned');
      }
      if(kind==='bump'||kind==='grip')mark('physical');
      if(kind==='spared')count('spared_'+v[0]);
      if(kind==='contact'){
        count(v[0]>0?'work':'noWork');
        count('driveCost',v[6]);
        if(v[0]>0&&v[1]>0&&v[2]<v[1])count('woreCoat');
      }
      if(kind==='strike'){
        count('potential',v[1]);
        count('openingIncome',v[0]);
        if(v[0]===0)count('blocked');
      }
      if(kind==='paid')count('gain',v[0]);
      if(kind==='lost')count('loss',v[0]);
      if(kind==='embedded')count('heldIncome',v[0]);
    }
    for(const [other,set] of seen){
      if(fangs)for(const key of ['near','close','physical']){
        if(!set.has(key))continue;
        const name='armed'+key[0].toUpperCase()+key.slice(1);
        set.add(name);flags.add(name);
      }
      if(set.has('physical')&&set.has('powered')){
        set.add('physicalPowered');flags.add('physicalPowered');
      }
      if(set.has('physical')&&set.has('aligned')){
        set.add('physicalAligned');flags.add('physicalAligned');
      }
      for(const key of set)add(pairs.get(other).ticks,key);
    }
    for(const key of flags)add(ticks,key);
  }
  const last=observed.get(end);
  const income=last.prey-opening.prey;
  assert.ok(Math.abs((counts.gain??0)-income)<1e-5);
  assert.ok(Math.abs((counts.openingIncome??0)+(counts.heldIncome??0)-income)<1e-5);
  const bites=r.bites.filter(b=>b.t>arrival&&b.t<=end);
  assert.ok(Math.abs(sum(bites,b=>b.amount)-income)<1e-5);
  assert.equal(counts.paid??0,bites.length);
  assert.equal(matched,targets.size);
  for(const pair of pairs.values()){
    const expected=sum(bites.filter(b=>b.victim===pair.id),b=>b.amount);
    assert.ok(Math.abs(expected-(pair.counts.gain??0))<1e-5);
  }
  return {seed:world.end.seed,id,arrival,stay,prior:opening.prey,to,from:visit.from,
    matched,counts,ticks,self,poses,food:last.food-opening.food,light:last.light-opening.light,
    pairs:[...pairs.values()]};
}

// Reference labels are fixed, even when climate affects the local habitat.
function areasFor(w){return i=>Math.max(0,w.map.sites[i][0])}

export function metrics(rows){
  const count=f=>rows.filter(f).length;
  const n=k=>count(r=>r.ticks[k]>0);
  const totals={};
  for(const r of rows)for(const [key,v] of Object.entries(r.counts))add(totals,key,v);
  const missed=rows.filter(r=>r.ticks.armedPhysical&&!r.ticks.range);
  return {visits:rows.length,subjects:new Set(rows.map(r=>r.seed+'/'+r.id)).size,
    ticks:sum(rows,r=>r.stay-1),matched:sum(rows,r=>r.matched),
    arrivalFang:count(r=>r.poses[0]?.[1]>0),
    contactOutOfRange:missed.length,
    singleFangOutOfRange:missed.filter(r=>r.poses.every(p=>p[1]<=1)).length,
    near:n('near'),physical:n('physical'),close:n('close'),armed:n('armed'),active:n('active'),
    projected:n('projected'),armedNear:n('armedNear'),armedClose:n('armedClose'),armedPhysical:n('armedPhysical'),
    range:n('range'),powered:n('powered'),aligned:n('aligned'),
    physicalPowered:n('physicalPowered'),physicalAligned:n('physicalAligned'),
    contact:n('contact'),link:n('link'),spared:n('spared'),pull:n('pull'),strike:n('strike'),paid:n('paid'),
    residentClose:count(r=>r.pairs.some(p=>p.resident&&p.ticks.close)),
    residentPhysical:count(r=>r.pairs.some(p=>p.resident&&p.ticks.physical)),
    residentArmedPhysical:count(r=>r.pairs.some(p=>p.resident&&p.ticks.armedPhysical)),
    residentPaid:count(r=>r.pairs.some(p=>p.resident&&p.ticks.paid)),totals};
}

export function reportContacts(w,observed){
  const trips=journeys(w,areasFor(w)).filter(t=>t.deep);
  const crossings=trips.filter(t=>t.outcome==='cross');
  const prior=crossings.filter(t=>at(w.lives.get(t.id),t.arrival).prey>0);
  const controls=trips.filter(t=>t.outcome==='return'&&prior.some(c=>c.id===t.id&&c.depart>t.arrival));
  const inspect=t=>encounter(t,w,observed.get(t.id));
  const rows=crossings.map(inspect);
  const shore=[];
  for(const t of crossings){
    const r=w.lives.get(t.id),bank=areasFor(w);
    for(const b of r.bites){
      if(b.t<t.depart||b.t>t.arrival||bank(b.contact)!==t.to)continue;
      const victim=at(w.lives.get(b.victim),b.t-1);
      shore.push({id:t.id,arrival:t.arrival,...b,victimOnBank:!!victim&&bank(victim.i)===t.to});
    }
  }
  return {seed:w.end.seed,all:metrics(rows),armed:metrics(rows.filter(r=>r.ticks.armed)),
    longArmed:metrics(rows.filter(r=>r.ticks.armed>=600)),
    prior:metrics(rows.filter(r=>r.prior>0)),shore,rows,controls:controls.map(inspect)};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [dir,...slices]=process.argv.slice(2);
  const world=readHunt(dir);
  console.log(JSON.stringify(reportContacts(world,readIntervals(world,slices))));
}
