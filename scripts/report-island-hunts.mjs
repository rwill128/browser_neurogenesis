#!/usr/bin/env node
import {readdirSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {wrapDelta} from '../sim-server/public/full-sim/js/engine/topology.mjs';
import {DEEP_WATER} from '../sim-server/public/full-sim/js/engine/deepPassage.mjs';
import {EYE_REACH} from '../sim-server/public/observatory/dimensions.mjs';

const edge=Math.fround(DEEP_WATER);
const sum=(rows,fn)=>rows.reduce((s,r)=>s+fn(r),0);
const unique=(rows,key='id')=>new Set(rows.map(r=>r[key])).size;

// The recorder writes a row on EVERY tile change, deep threshold change
// and prey transfer, plus samples every 60 ticks. Coordinates between
// samples are unknown, but the tile and deep status persist exactly.
export function readHunt(dir,through=Infinity){
  const files=readdirSync(dir).filter(s=>/^\d+\.json\.gz$/.test(s)&&parseInt(s)<=through)
    .sort((a,b)=>parseInt(a)-parseInt(b));
  const lives=new Map(),stats=[];
  let map,paid=0,head;
  for(const file of files){
    const {events,map:geo,...s}=JSON.parse(gunzipSync(readFileSync(dir+'/'+file)));
    if(!head){map=geo;head=s;assert.ok(map);}
    assert.equal(s.seed,head.seed);
    assert.equal(s.rules,head.rules);
    assert.equal(s.scale,head.scale);
    assert.equal(s.tick,parseInt(file));
    const previous=stats.at(-1)?.tick??-1;
    stats.push(s);
    for(const [key,t,id,...values] of events){
      assert.ok(t>previous&&t<=s.tick);
      const r=lives.get(id);
      if(key==='born'){
        assert.ok(!r);
        const [parent,donor,gen,journey,tile,mix]=values;
        lives.set(id,{id,born:t,parent,donor,gen,journey,tile,mix,
          path:[],bites:[],losses:[],children:[]});
      }else if(key==='at'){
        const [i,z,x,y,energy,prey,food,light,weapons,cells,motor,jets,swim,ground]=values;
        const previousSample=r.path.at(-1);
        if(previousSample)assert.ok(t>previousSample.t&&t-previousSample.t<=60,'Missed samples');
        r.path.push({t,i,z,x,y,energy,prey,food,light,weapons,cells,motor,jets,swim,ground});
      }else if(key==='bite'){
        const [victim,amount,i,contact]=values;
        assert.ok(id!==victim && amount>0);
        r.bites.push({t,victim,amount,i,contact});
        lives.get(victim).losses.push({t,attacker:id,amount});
        paid+=amount;
      }else if(key==='death'){
        r.death=t;
        [r.reason,r.reserve,r.finalPrey]=values;
      }else throw Error('Unknown event '+key);
    }
    assert.ok(Math.abs(paid-s.prey)<1e-6*Math.max(1,s.prey));
    assert.equal(lives.size,s.pop+s.deaths);
    assert.equal(lives.size-s.births,head.pop+head.deaths-head.births);
  }
  const end=stats.at(-1);
  assert.ok(end,'No complete intervals');
  const rows=[...lives.values()];
  assert.equal(rows.filter(r=>r.born>0).length,end.births);
  assert.equal(rows.filter(r=>r.death).length,end.deaths);
  for(const r of rows){
    assert.equal(r.path[0].t,r.born);
    r.last=(r.death??(end.tick+1))-1;
    assert.ok(r.last-r.path.at(-1).t<60);
    r.paid=sum(r.bites,b=>b.amount);
    assert.ok(Math.abs(r.paid-(r.finalPrey??r.path.at(-1).prey))<1e-5);
    if(!r.born)continue;
    if(r.donor!=null)assert.equal(r.journey?.[12],r.born);
    for(const id of new Set([r.parent,r.donor])){
      if(id==null)continue;
      const role=r.donor==null?'direct':id===r.parent?'seed':'pollen';
      const time=role==='direct'?r.born:r.journey?.[role==='seed'?3:0];
      assert.ok(Number.isSafeInteger(time)&&time<=r.born);
      const source=role==='direct'?null:role==='seed'?6:1;
      let origin=null;
      if(source!==null){
        const {n,sx,sy}=map;
        const u=Math.floor(r.journey[source]/sx),v=Math.floor(r.journey[source+1]/sy);
        origin=((v+n)%n)*n+(u+n)%n;
      }
      lives.get(id).children.push({id:r.id,role,at:time,born:r.born,i:r.tile,origin});
    }
  }
  return {map,lives,rows,stats,end};
}

export function at(r,t){
  if(!r||t<r.born||t>r.last)return null;
  let lo=0,hi=r.path.length;
  while(lo+1<hi){
    const mid=(lo+hi)>>1;
    if(r.path[mid].t<=t)lo=mid;else hi=mid;
  }
  return r.path[lo];
}

// One stay is an uninterrupted presence in a fixed component. X and Y
// wrap at the map seam. A brief return to the origin ends the excursion.
export function journeys(world,locate){
  const {rows,lives,map}=world;
  const trips=[];
  for(const r of rows){
    let home,trip;
    for(let j=0;j<r.path.length;j++){
      const p=r.path[j],until=(r.path[j+1]?.t??(r.last+1))-1;
      const place=locate(p.i);
      if(place){
        if(!home||home.id!==place||trip){
          if(home){
            trip??={from:home,deepTicks:0,longest:0};
            trips.push(trip);
          }
          home={id:place,start:p.t,first:p,animal:r.id};
          if(trip)trip.to=home;
          trip=null;
        }
        home.end=until;home.last=p;
      }else if(home){
        trip??={from:home,deepTicks:0,longest:0};
        if(p.z>=edge){
          trip.deep??=p;
          trip.deepTicks+=until-p.t+1;
          trip.run=(trip.run??0)+until-p.t+1;
          trip.longest=Math.max(trip.longest,trip.run);
        }else trip.run=0;
      }
    }
    if(trip)trips.push(trip);
  }
  return trips.map(({from,to,deep,deepTicks,longest})=>{
    const r=lives.get(from.animal), depart=from.end+1,arrival=to?.start;
    const prior=deep??from.last;
    const before=r.bites.filter(b=>b.t<depart);
    const destination=to?.id;
    const local=i=>destination!==undefined&&locate(i)===destination;
    const meals=to?r.bites.filter(b=>b.t>arrival&&b.t<=to.end&&local(b.i)):[];
    const previousVictims=new Set(meals.length?r.bites.filter(b=>b.t<=arrival).map(b=>b.victim):[]);
    const fresh=meals.filter(b=>!previousVictims.has(b.victim));
    const residents=fresh.filter(b=>{
      const victim=lives.get(b.victim);
      const pos=at(victim,arrival-1);
      return pos&&local(pos.i);
    });
    const here=c=>local(c.i)&&(c.origin==null||local(c.origin));
    const children=to?r.children.filter(c=>c.at>arrival&&c.at<=to.end&&here(c)):[];
    const after=(bites)=>children.filter(c=>c.at>bites[0]?.t);
    // The broader follow-up allows trips back out and later returns.
    const laterMeals=to?r.bites.filter(b=>b.t>arrival&&local(b.i)):[];
    const laterBirths=to?r.children.filter(c=>c.at>laterMeals[0]?.t&&here(c)&&local(at(r,c.at)?.i??-1)):[];
    const dx=to?wrapDelta(to.first.x-from.last.x,map.n*map.sx):null;
    const dy=to?wrapDelta(to.first.y-from.last.y,map.n*map.sy):null;
    return {id:r.id,gen:r.gen,from:from.id,to:destination,depart,arrival,stay:to?to.end-arrival+1:0,
      previousStay:from.end-from.start+1,deep:deep?.t,deepTicks,longest,
      outcome:to?from.id===destination?'return':'cross':r.death?'died':'open',
      sustained:!!to&&longest>=30&&from.end-from.start+1>=30&&to.end-arrival+1>=30,
      distance:to?Math.hypot(dx,dy):null,preyAtEntry:prior.prey,majority:prior.prey>prior.food+prior.light,
      before:sum(before,b=>b.amount),atSource:sum(before.filter(b=>locate(b.i)===from.id),b=>b.amount),
      entryEnergy:prior.energy,arrivalEnergy:to?.first.energy,reason:!to?r.reason:undefined,
      tickLast:r.last,meal:meals[0]?.t,earned:sum(meals,b=>b.amount),victims:unique(meals,'victim'),
      newVictims:unique(fresh,'victim'),residentVictims:unique(residents,'victim'),
      children,bred:after(meals),bredAfterResident:after(residents),laterMeal:laterMeals[0]?.t,laterBirths};
  });
}

// Sensitivity check for animals that stay in the water. Assign each wet
// tile to the closest land tile within one nominal eye reach. This is a
// geographic buffer, independent of a particular animal's senses.
export function coast(map,radius=EYE_REACH){
  const {n,sx,sy,sites}=map;
  const labels=new Int32Array(n*n),d2=new Float64Array(n*n).fill(Infinity);
  const offsets=[];
  for(let v=-Math.floor(radius/sy);v<=radius/sy;v++){
    for(let u=-Math.floor(radius/sx);u<=radius/sx;u++){
      const dist=(u*sx)**2+(v*sy)**2;
      if(dist<=radius*radius)offsets.push([u,v,dist]);
    }
  }
  for(let i=0;i<sites.length;i++){
    const island=sites[i][1];
    if(!island)continue;
    const x=i%n,y=Math.floor(i/n);
    for(const [u,v,d] of offsets){
      const j=(y+v+n)%n*n+(x+u+n)%n;
      if(d<d2[j]){labels[j]=island;d2[j]=d;}
    }
  }
  return i=>labels[i]??0;
}

export function areas(map){
  return {
    banks:i=>Math.max(0,map.sites[i]?.[0]??0),
    patches:i=>map.sites[i]?.[0]??0,
    land:i=>map.sites[i]?.[1]??0,
    coasts:coast(map)
  };
}

export function counts(trips){
  const count=fn=>trips.filter(fn).length;
  return {trips:trips.length,animals:unique(trips),different:count(t=>t.outcome==='cross'),
    same:count(t=>t.outcome==='return'),lost:count(t=>t.outcome==='died'),open:count(t=>t.outcome==='open'),
    sustained:count(t=>t.sustained),fed:count(t=>t.earned>0),parent:count(t=>t.children.length),
    fedThenBred:count(t=>t.bred.length),fedLater:count(t=>t.laterMeal),bredLater:count(t=>t.laterBirths.length)};
}

// Follow both seed and pollen contributions. A descendant with two paths
// to the same ancestor is still one animal.
export function family(world,id,destination,locate){
  const members=new Set([id]);
  for(const parent of members){
    for(const c of world.lives.get(parent).children)members.add(c.id);
  }
  return Array.from(members,key=>{
    const b=world.lives.get(key),p=b.path.at(-1);
    const intake=p.prey+p.food+p.light;
    const victims=new Map();
    for(const bite of b.bites){
      const {victim,t,amount}=bite;
      if(!victims.has(victim))victims.set(victim,{victim,first:t,energy:0,withinFamily:members.has(victim)});
      const v=victims.get(victim);
      v.last=t;
      v.energy+=amount;
    }
    return {id:key,parent:b.parent,donor:b.donor,born:b.born,death:b.death,
      livingHere:!b.death&&locate(p.i)===destination,lastSample:p.t,
      prey:p.prey,food:p.food,light:p.light,preyShare:intake?p.prey/intake:null,
      victims:[...victims.values()],children:b.children};
  });
}

export function report(w){
  const {end,rows}=w;
  const hunters=rows.filter(r=>r.paid>0);
  const report={seed:end.seed,scale:end.scale,rules:end.rules,tick:end.tick,pop:end.pop,births:end.births,
    deaths:end.deaths,animals:rows.length,preyEaters:hunters.length,
    preyEaterParents:hunters.filter(r=>r.children.some(c=>c.at>r.bites[0].t)).length,
    generations:Math.max(...rows.map(r=>r.gen)),geography:{}};
  for(const [name,locate] of Object.entries(areas(w.map))){
    const all=journeys(w,locate);
    const allCross=all.filter(t=>t.outcome==='cross');
    const sea=all.filter(t=>t.deep!=null);
    const pred=sea.filter(t=>t.preyAtEntry>0);
    const cross=sea.filter(t=>t.outcome==='cross');
    const early=pred.filter(t=>t.before>0);
    report.geography[name]={allCross:counts(allCross),allCrossAfterPrey:counts(allCross.filter(t=>t.before>0)),
      deep:counts(sea),cross:counts(cross),prior:counts(pred),majority:counts(pred.filter(t=>t.majority)),
      beforeDeparture:counts(early),fromSource:counts(early.filter(t=>t.atSource>0)),
      families:cross.filter(t=>t.bred.length).map(t=>({id:t.id,arrival:t.arrival,to:t.to,
        members:family(w,t.id,t.to,locate)})),
      priorCross:counts(pred.filter(t=>t.outcome==='cross')),crossings:allCross,departures:pred};
  }
  return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  for(const dir of process.argv.slice(2))console.log(JSON.stringify(report(readHunt(dir))));
}
