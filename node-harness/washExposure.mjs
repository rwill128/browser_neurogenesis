// Offline, full-run observation. Input is the unmodified directional witness
// from tick zero. Never reconstruct a life or a direction from the live roster.
const BLOCK = 600;
const int = n => Number.isSafeInteger(n) && n >= 0;
const check = (yes, what) => { if (!yes) throw Error('Incomplete wash history: ' + what); };
const key = (a,b) => a < b ? a+'/'+b : b+'/'+a;
const sum = (a,f) => a.reduce((n,v)=>n+f(v),0);
const count = (a,f) => sum(a,v=>Number(!!f(v)));
const mean = (a,f) => a.length ? sum(a,f)/a.length : null;

// A writer may still be appending a block. Never parse a partial line.
export function completeWashBlocks(text) {
  return text.split('\n').slice(0,-1).map(line=>JSON.parse(line));
}

export function washExposure(blocks) {
  check(blocks.length,'no complete blocks');
  const {seed,scale,rules}=blocks[0], roster=[], pairs=new Map();
  let tick=0, founders=0;
  for(const block of blocks){
    const end=tick+BLOCK;
    check(block.tick===end && block.mode==='normal' && block.seed===seed &&
      block.scale===scale && block.rules===rules && Array.isArray(block.roster) &&
      Array.isArray(block.pairs) && Array.isArray(block.washes), 'block ending '+end);
    for(const x of block.roster){
      const {id,born,parent,donor,release,fertilized}=x;
      const parents=[parent,donor].filter(i=>i!=null);
      check(id===roster.length && int(born) && born<=end && (born>tick || !born && !tick) &&
        (born>0 ? parent!=null : !parents.length) &&
        parents.every(p=>int(p)&&p<id&&roster[p].born<born) && (donor==null ||
          (parent!==donor && int(release)&&int(fertilized)&&release<fertilized&&fertilized<born)),
        'birth '+id);
      if(!born)founders++;
      roster.push({id,born,parents,release,fertilized,region:x.region??null,children:[]});
      for(const p of parents)roster[p].children.push(id);
    }
    check(founders && founders+block.births===roster.length && block.n+block.deaths===roster.length,'roster at '+end);
    const active=new Map(), directions=new Set();
    let sites=0, paid=0, simultaneous=0;
    for(const row of block.pairs){
      const {a,b,first,last,ticks,contacts,eligible,simultaneous:both=0}=row;
      const name=key(a,b);
      check(!active.has(name)&&int(a)&&int(b)&&a<b&&b<roster.length&&int(first)&&int(last)&&
        first>Math.max(tick,roster[a].born,roster[b].born)&&last<=end&&int(ticks)&&ticks>0&&ticks<=last-first+1&&
        int(contacts)&&contacts>=ticks&&int(eligible)&&eligible<=contacts&&int(both)&&both<=eligible,'grip '+name);
      active.set(name,row);
      if(!pairs.has(name)){
        const firstRegion=row.firstRegion;
        const region=Array.isArray(firstRegion)&&firstRegion.length===2&&firstRegion.every(int)
          ? [...firstRegion].sort((x,y)=>x-y).join('/') : null;
        const direct=roster[b].parents.includes(a);
        const shared=roster[a].parents.some(p=>roster[b].parents.includes(p));
        pairs.set(name,{name,a,b,bornA:roster[a].born,bornB:roster[b].born,first,region,direct,shared,
          close:direct||shared,ticks:0,contacts:0,eligible:0,simultaneous:0,washAB:null,washBA:null});
      }
      const p=pairs.get(name);
      p.last=last;p.ticks+=ticks;p.contacts+=contacts;p.eligible+=eligible;p.simultaneous+=both;
      sites+=contacts;simultaneous+=both;
    }
    for(const w of block.washes){
      const {payer,target,first,last,ticks,payments,cost}=w;
      const name=key(payer,target), link=active.get(name);
      const d=payer<target?'washAB':'washBA';
      check(int(payer)&&int(target)&&link&&!directions.has(name+d)&&int(first)&&int(last)&&
        first>=link.first&&last<=link.last&&int(ticks)&&ticks>0&&ticks<=Math.min(link.ticks,last-first+1)&&
        int(payments)&&payments>=ticks&&payments<=link.contacts&&Number.isFinite(cost)&&cost>0,'wash '+name);
      directions.add(name+d);
      const flow=pairs.get(name)[d]??={first,ticks:0,payments:0,cost:0};
      flow.last=last;flow.ticks+=ticks;flow.payments+=payments;flow.cost+=cost;
      paid+=payments;
    }
    for(const [name,row] of active){
      const n=Number(directions.has(name+'washAB'))+Number(directions.has(name+'washBA'));
      check((row.clean>0)===(n>0)&&(!row.simultaneous||n===2),'directions '+name);
    }
    check(sites===block.events?.siteTicks && paid===block.events.cleanTicks+simultaneous,'site totals at '+end);
    tick=end;
  }
  for(const p of pairs.values()){
    p.directions=Number(!!p.washAB)+Number(!!p.washBA);
    if(p.directions!==2)continue;
    // Different meetings and different tissues can close the second direction.
    const at=p.firstTwoWay=Math.max(p.washAB.first,p.washBA.first);
    const ids=new Set([...roster[p.a].children,...roster[p.b].children]);
    p.after=[...ids].filter(id=>roster[id].born>at).map(id=>{
      const {born,parents,children,release,fertilized}=roster[id];
      const reproduced=children.length?roster[children[0]].born:null;
      return {id,born,parents,release,fertilized,reproduced};
    });
  }
  return {seed,scale,rules,tick,roster,pairs:[...pairs.values()]};
}

// All eligible comparisons are averaged within each case. The case gets
// one vote regardless of control density. One control may serve many cases.
const comparable=(a,b)=>Math.max(a,b)<=2*Math.min(a,b);
export function matchWashes(pairs,{surface=false,region=false}={}){
  const byFirst=new Map(), matches=[], used=new Set();
  for(const p of pairs)if(p.directions===1){
    const k=Math.floor(p.first/BLOCK);
    if(!byFirst.has(k))byFirst.set(k,[]);
    byFirst.get(k).push(p);
  }
  let observed=0,expected=0,direct=0,expectedDirect=0;
  for(const p of pairs)if(p.directions===2){
    const k=Math.floor(p.first/BLOCK);
    const pool=[k-1,k,k+1].flatMap(i=>byFirst.get(i)??[]).filter(q=>
      Math.abs(p.first-q.first)<=BLOCK&&Math.abs(p.last-q.last)<=BLOCK&&comparable(p.ticks,q.ticks)&&
      (!surface||comparable(p.eligible,q.eligible))&&(!region||p.region!=null&&p.region===q.region));
    if(!pool.length)continue;
    observed+=Number(p.close);direct+=Number(p.direct);
    expected+=mean(pool,q=>Number(q.close));
    expectedDirect+=mean(pool,q=>Number(q.direct));
    for(const q of pool)used.add(q.name);
    matches.push({name:p.name,controls:pool.map(q=>q.name)});
  }
  return {n:matches.length,close:observed,direct,controls:used.size,
    matchedClose:matches.length?expected/matches.length:null,
    matchedDirect:matches.length?expectedDirect/matches.length:null,matches};
}

export function washStats({seed,scale,rules,tick,roster,pairs}){
  const groups=[0,1,2].map(d=>{
    const rows=pairs.filter(p=>p.directions===d);
    return {directions:d,n:rows.length,close:count(rows,p=>p.close),direct:count(rows,p=>p.direct),
      shared:count(rows,p=>p.shared),ticks:sum(rows,p=>p.ticks),contacts:sum(rows,p=>p.contacts),
      eligible:sum(rows,p=>p.eligible),withEligible:count(rows,p=>p.eligible),
      simultaneous:sum(rows,p=>p.simultaneous),withSimultaneous:count(rows,p=>p.simultaneous)};
  });
  const two=pairs.filter(p=>p.directions===2);
  const follow=(rows,fixed=false,formed=false)=>{
    // A shared child, or one counted in several dyads, is just one birth.
    const admitted=new Set(), reproduced=new Set();
    let both=0;
    for(const p of rows){
      // For fixed follow-up each child gets the same 1,500 ticks to reproduce.
      const after=p.after.filter(c=>
        (!fixed||c.born<=p.firstTwoWay+1500) && (!formed||(c.fertilized??c.born)>p.firstTwoWay));
      if([p.a,p.b].every(id=>after.some(c=>c.parents.includes(id))))both++;
      for(const c of after){
        admitted.add(c.id);
        if(c.reproduced!=null&&(!fixed||c.reproduced<=c.born+1500))reproduced.add(c.id);
      }
    }
    return {pairs:rows.length,both,admitted:admitted.size,reproduced:reproduced.size};
  };
  const mature=two.filter(p=>tick-p.firstTwoWay>=3000);
  const summarize=opts=>{const {matches,...result}=matchWashes(pairs,opts);return result};
  return {seed,scale,rules,tick,admissions:roster.length,pairs:pairs.length,groups,
    matched:summarize({}),surfaceMatched:summarize({surface:true}),
    regionMatched:pairs.length&&pairs.every(p=>p.region!=null)?summarize({surface:true,region:true}):null,
    follow:follow(two),formedFollow:follow(two,false,true),
    fixedFollow:follow(mature,true),fixedFormedFollow:follow(mature,true,true)};
}
