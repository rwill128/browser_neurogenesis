// Exact concurrent, directed, positive transfers. A run is a sequence of
// ticks between the same three bodies, not a claim of continuous site identity.
import assert from 'node:assert/strict';

const count=(rows,p)=>rows.reduce((s,r)=>s+Number(p(r)),0);
const empty=()=>({ticks:0,cost:0,material:0,first:null,last:null});
const counter=()=>({actors:0,world:0,washed:0});
const directed=(a,b)=>a+'/'+b;
function update(w,v,t){
  if(!v)return false;
  w.ticks++;w.cost+=v.cost;w.material+=v.material;w.first??=t;w.last=t;
  return true;
}
function arm(a,b) {
  return {a,b,gross:0,reverse:0,otherIncoming:0,paid:empty(),back:empty(),
    firstPair:null,slotsChanged:0,multiple:0};
}
function record(x,persons,paid,t){
  const {a,b}=x,src=persons.get(a),dest=persons.get(b),flow=src.out.get(b);
  x.gross+=flow.n;
  x.reverse+=dest.out.get(a)?.n??0;
  x.otherIncoming+=dest.total-flow.n;
  x.firstPair??=[flow.i,flow.j]; // Slots at first flow, not stable across ticks.
  if(x.firstPair[0]!==flow.i || x.firstPair[1]!==flow.j)x.slotsChanged++;
  if(flow.sites>1)x.multiple++;
  const forward=update(x.paid,paid.get(directed(a,b)),t);
  const back=update(x.back,paid.get(directed(b,a)),t);
  return forward||back;
}

// Register a pair on the previous tick before we know whether it will
// reverse or even stay connected. Count each A→B once if B supplied any
// other animal C. The same tick can involve several C's and many links.
export function nextDirection(people) {
  const births=new Map(),seeds=new Map(),fertilizations=new Map();
  function add(clock,t,id) {
    if(!clock.has(t))clock.set(t,new Set());
    clock.get(t).add(id);
  }
  for(const p of people)if(p.parent!=null){
    if(p.donor==null)add(births,p.born,p.parent);
    else {
      add(seeds,p.born,p.parent);
      // Only a sprout admitted by the end of this archive has a roster
      // entry. Date the expense to fertilization, never pollen release.
      if(p.fertilized!=null)add(fertilizations,p.fertilized,p.parent);
    }
  }
  const tally=()=>({trials:0,same:0,both:0,silent:0,reversed:0,continued:0});
  const totals={sourceBirth:tally(),middleBirth:tally(),bothBirth:tally(),
    sourceFertilized:tally(),middleFertilized:tally(),bothFertilized:tally(),sourceSeed:tally(),other:tally()};
  let prior;
  function tick(t,persons){
    const born=births.get(t),sprouts=seeds.get(t),paid=fertilizations.get(t);
    if(prior)for(const {id:b,out,incoming} of prior.values()){
      if(!out.size)continue;
      for(const a of incoming) {
        if(out.has(a))continue; // Already exchanging both ways.
        const log=born?.has(a) ? (born.has(b)?totals.bothBirth:totals.sourceBirth) :
          born?.has(b)?totals.middleBirth :
          paid?.has(a)?(paid.has(b)?totals.bothFertilized:totals.sourceFertilized) :
          paid?.has(b)?totals.middleFertilized : sprouts?.has(a)?totals.sourceSeed : totals.other;
        log.trials++;
        const forward=persons.get(a)?.out.has(b),now=persons.get(b)?.out;
        if(!now?.has(a)){if(forward)log.same++;else log.silent++;}
        else if(forward)log.both++;
        else {
          log.reversed++;
          for(const c of out.keys())if(now.has(c)){log.continued++;break;}
        }
      }
    }
    prior=persons;
  }
  return {tick,totals};
}

export function overlap(from,watch){
  let previous=new Map(),end=from;
  const episodes=[],stats={senders:0,receivers:0,participants:0,flows:0,energy:0,paid:0,
    fork:counter(),chain:counter(),both:0};
  // A fork uses sorted recipients. A chain has ordered ends. Enumerate all
  // concurrent triples, but count each center only once per kind and tick.
  function tick(t,persons,paid){
    const current=new Map();
    const used=new Set();
    for(const {id,out,incoming} of persons.values()){
      stats.participants++;
      stats.senders+=Number(out.size>0);
      stats.receivers+=Number(incoming.size>0);
      if(!out.size || out.size+incoming.size<2) continue;
      let fork=false,chain=false,fw=false,cw=false;
      function add(kind,x,y){
        const key=kind+'/'+id+'/'+x+'/'+y;
        let ep=previous.get(key);
        if(!ep){
          ep={kind,id,x,y,first:t,ticks:0,washTicks:0,simultaneousWashTicks:0,
            left:kind==='fork'?arm(id,x):arm(x,id),right:arm(id,y),cuts:[]};
          episodes.push(ep);
        }
        ep.last=t;ep.ticks++;
        const a=record(ep.left,persons,paid,t),b=record(ep.right,persons,paid,t);
        if(a||b)ep.washTicks++;
        if(a&&b)ep.simultaneousWashTicks++;
        if(t%3000===0) {
          const sites=({a,b})=>{const {i,j,sites}=persons.get(a).out.get(b);return [i,j,sites]};
          ep.cuts.push([t,sites(ep.left),sites(ep.right)]);
        }
        current.set(key,ep);
        return a||b;
      }
      for(const y of out.keys()){
        for(const x of out.keys())if(x<y){
          fork=true;if(add('fork',x,y))fw=true;
        }
        for(const x of incoming)if(x!==y){
          chain=true;if(add('chain',x,y))cw=true;
        }
      }
      if(fork){stats.fork.actors++;used.add('fork');if(fw)stats.fork.washed++;}
      if(chain){stats.chain.actors++;used.add('chain');if(cw)stats.chain.washed++;}
      if(fork&&chain)stats.both++;
    }
    for(const kind of used)stats[kind].world++;
    previous=current;
  }
  function observe({from:start,to,flows,payments}){
    assert.equal(start,end,'Missing interval');
    assert(to>start);
    stats.flows+=flows.length;stats.paid+=payments.length;
    let i=0,j=0;
    for(let t=start+1;t<=to;t++){
      const persons=new Map(),paid=new Map();
      function person(id){
        if(!persons.has(id))persons.set(id,{id,out:new Map(),incoming:new Set(),total:0});
        return persons.get(id);
      }
      while(i<flows.length && flows[i][0]===t){
        const [,a,u,b,v,n]=flows[i++];
        assert(Number.isFinite(n)&&n!==0&&a!==b);
        const src=person(n>0?a:b),dest=person(n>0?b:a);
        const m=Math.abs(n);stats.energy+=m;
        dest.incoming.add(src.id);dest.total+=m;
        const s=src.out.get(dest.id);
        if(s){s.n+=m;s.sites++;}
        else src.out.set(dest.id,{n:m,i:n>0?u:v,j:n>0?v:u,sites:1});
      }
      while(j<payments.length && payments[j][0]===t){
        const [,a,,b,,cost,material]=payments[j++];
        const key=directed(a,b),p=paid.get(key);
        if(p){p.cost+=cost;p.material+=material;}
        else paid.set(key,{cost,material});
      }
      watch?.tick(t,persons);
      tick(t,persons,paid);
    }
    assert.equal(i,flows.length);assert.equal(j,payments.length);end=to;
  }
  return {observe,episodes,stats,from,get end(){return end;}};
}

const repeated=x=>x.paid.ticks>=2 || x.back.ticks>=2;
const anyRepeated=r=>repeated(r.left)||repeated(r.right);
const weak=r=>Math.min(r.left.gross,r.right.gross);
export function summarize(m,repeat=[]){
  const {from,end,stats,episodes}=m;
  const generational=[];
  for(const chain of repeat){
    const {payer,target,grip}=chain.at(-1);
    const matches=[];
    for(const ep of episodes)for(const x of [ep.left,ep.right]){
      if(!((x.a===payer&&x.b===target)||(x.a===target&&x.b===payer)))continue;
      const w=x.a===payer?x.paid:x.back;
      if(w.ticks && w.first<grip+600)matches.push([ep.kind,ep.id,ep.x,ep.y,ep.first,ep.last,w.first,w.last,w.ticks]);
    }
    generational.push({payer,target,grip,matches});
  }
  function report(kind){
    const a=episodes.filter(r=>r.kind===kind).sort((x,y)=>x.ticks-y.ticks);
    const q=f=>a[Math.ceil(a.length*f)-1]?.ticks??null;
    const descending=[...a].sort((x,y)=>weak(y)-weak(x));
    return {...stats[kind],centers:new Set(a.map(r=>r.id)).size,
      centerFraction:stats.senders ? stats[kind].actors/stats.senders : null,
      triples:new Set(a.map(r=>r.id+'/'+r.x+'/'+r.y)).size,
      episodes:a.length,tripleTicks:a.reduce((s,r)=>s+r.ticks,0),
      leftEdge:count(a,r=>r.first===from+1),rightEdge:count(a,r=>r.last===end),
      p50:q(.5),p90:q(.9),p99:q(.99),max:q(1),
      atLeast:Object.fromEntries([2,12,60,120,300,600,1200].map(t=>[t,count(a,r=>r.ticks>=t)])),
      anyWash:count(a,r=>r.washTicks>0),repeatedWash:count(a,anyRepeated),
      bothRepeat:count(a,r=>repeated(r.left)&&repeated(r.right)),
      sameTickBothWash:count(a,r=>r.simultaneousWashTicks>0),
      stableSlots:count(a,r=>!(r.left.slotsChanged+r.right.slotsChanged+r.left.multiple+r.right.multiple)),
      opposed:count(a,r=>r.left.reverse+r.right.reverse>0),
      minGross:Object.fromEntries([1,5,10,20,50,100].map(t=>[t,count(a,r=>weak(r)>=t)])),
      examples:descending.slice(0,3),washedExamples:descending.filter(anyRepeated).slice(0,3)};
  }
  return {from,end,stats,fork:report('fork'),chain:report('chain'),generational};
}

// A→B→C on t, then A←B→C on t+1. The chain must end and the fork
// must start, so the switching pair never flowed both ways on either
// tick. Deduplicate multiple C's witnessing the same A,B reversal.
export function reversals(episodes,people){
  const births=new Map(),starts=new Map(),swaps=new Map();
  for(const p of people)if(p.parent!=null && p.donor==null){
    const key=p.born+'/'+p.parent;
    if(!births.has(key))births.set(key,[]);
    births.get(key).push(p.id);
  }
  for(const r of episodes)if(r.kind==='fork')starts.set([r.first,r.id,r.x,r.y].join('/'),r);
  for(const r of episodes)if(r.kind==='chain'){
    const {x:a,id:b,y:c}=r,t=r.last+1;
    const fork=starts.get([t,b,Math.min(a,c),Math.max(a,c)].join('/'));
    if(!fork)continue;
    const key=[t,a,b].join('/');
    if(!swaps.has(key))swaps.set(key,{t,a,b,childrenA:births.get(t+'/'+a)??[],childrenB:births.get(t+'/'+b)??[],continuous:[]});
    swaps.get(key).continuous.push({c,chain:r.ticks,fork:fork.ticks});
  }
  const rows=[...swaps.values()];
  const box=a=>({pairs:a.length,aBorn:count(a,r=>!!r.childrenA.length),bBorn:count(a,r=>!!r.childrenB.length)});
  return {all:box(rows),atLeast60BothSides:box(rows.filter(r=>r.continuous.some(x=>Math.min(x.chain,x.fork)>=60))),
    longest:rows.sort((a,b)=>Math.max(...b.continuous.map(x=>Math.min(x.chain,x.fork)))-Math.max(...a.continuous.map(x=>Math.min(x.chain,x.fork)))).slice(0,5)};
}
