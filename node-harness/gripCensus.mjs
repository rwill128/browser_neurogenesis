// Serialized into an isolated browser. Count disk opportunities before the
// solver can reject a grip. Never use a cumulative arrow as a current flow.
export async function gripCensus(w,{ticks,parallel=true}) {
  if(!(w.rules>=158 && Number.isSafeInteger(ticks) && ticks>0))throw Error('Expected R158+ and positive ticks');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const path=parallel?'./full-sim/js/classes/':'../sim-server/public/full-sim/js/classes/';
  const {tissueActivity}=await import(path+'dyeChemistry.mjs');
  const {isThorn}=await import(path+'weaponGenes.mjs');
  const {NodeType}=await import(path+'constants.js');
  const names=new Map(Object.entries(NodeType).map(([k,v])=>[v,k]));
  const role=p=>isThorn(p)?'THORN':names.get(p.nodeType);
  const pass=w.state.claspPass,from=w.tick,births=w.births;
  const pairs=new Map(),people=new Map(),active=new Map(),sites=new WeakMap();
  // Capture nonparticipants as well. Reconstructing this roster from
  // contacts would omit every child and adult that never met anyone.
  const opening=w.population.map(b=>[b.id,b.parentBodyId??null,b.pollenParentId??null]);
  const payments=[],paid=new Map(),undo=[];
  let next=w.state.nextSoftBodyId,selected=null,serial=0;
  function subject(b){
    if(!people.has(b.id))people.set(b.id,{id:b.id,born:b.observation.tick,
      parent:b.parentBodyId??null,donor:b.pollenParentId??null,
      ancestors:b.observation.ancestors.map(x=>x.id),root:b.lineageRootId});
  }
  function pair(a,b){
    if(a.id>b.id)return pair(b,a);
    const key=a.id+'/'+b.id;
    if(!pairs.has(key)){
      subject(a);subject(b);
      pairs.set(key,{a:a.id,b:b.id,hits:0,diskTicks:0,heldAtLoad:false,episodes:[]});
    }
    return pairs.get(key);
  }
  function hook(obj,key,value){
    const prior=Object.getOwnPropertyDescriptor(obj,key);
    Object.defineProperty(obj,key,{value,configurable:true,writable:true});
    undo.push(()=>prior?Object.defineProperty(obj,key,prior):delete obj[key]);
  }
  // Capture the actual liquid payment, before other cells circulate or
  // exchange energy. Dormant seed admissions pay no such bill on sprouting.
  function watchParent(body){
    const original=body.reproduce;
    hook(body,'reproduce',function(...args){
      const before=this.creatureEnergy;
      const brood=original.apply(this,args);
      if(brood?.length){
        const grant=brood.reduce((v,c)=>v+c.creatureEnergy,0),total=before-this.creatureEnergy;
        const payment={tick:w.tick,id:this.id,total,grant,overhead:total-grant,before,after:this.creatureEnergy};
        paid.set(this.id,{payment,brood});
        payments.push(payment);
      }
      return brood;
    });
  }
  const consider=pass.consider;
  function hit(a,p,b,q){
    if(a!==b){
      const c=pair(a,b);
      c.hits++;
      if(c.lastHit!==w.tick){c.lastHit=w.tick;c.diskTicks++}
      if(!c.firstHit){c.firstHit=w.tick;c.present=c.b<next}
    }
    return consider.call(this,a,p,b,q);
  }

  // Compare each direct payment to a nonpayment tick on the exact same
  // continuous link or episode. Only the prior sign and magnitude and
  // temporal distance select a match. Retain stops and unmatched cases.
  // Every signed value is positive from the lower ID towards the higher
  // ID. "net" may change when an individual site disappears. A "site"
  // transition requires the solver's original connection to persist.
  const changes={site:[],net:[]},traces=[];
  const totals=()=>({ticks:0,reversed:0,stopped:0});
  const transitions={site:{birth:totals(),other:totals()},net:{birth:totals(),other:totals()}};
  function trace(type,c,site){
    const t={type,c,site,events:[],others:[]};
    traces.push(t);
    return t;
  }
  function move(t,flow,link){
    const prior=t.flow;
    t.flow=flow;
    if(!prior)return;
    const {type,c,site}=t;
    const birth=paid.has(c.a)||paid.has(c.b);
    const sum=transitions[type][birth?'birth':'other'];
    sum.ticks++;
    const reversed=prior>0?flow<0:flow>0;
    if(reversed)sum.reversed++;
    if(!flow)sum.stopped++;
    const point={tick:w.tick,prior,flow,reversed};
    if(!birth){t.others.push(point);return}
    const event={...point,a:c.a,b:c.b,episode:c.episodes.length,site,
      parents:[c.a,c.b].filter(id=>paid.has(id)),control:null};
    if(link)event.cells=[cell(link.a,link.p),cell(link.b,link.q)];
    t.events.push(event);
    changes[type].push(event);
  }
  function match(t){
    for(const event of t.events){
      let best=Infinity,dt=Infinity;
      for(const x of t.others){
        if((x.prior>0)!==(event.prior>0))continue;
        const factor=Math.max(x.prior/event.prior,event.prior/x.prior);
        const distance=Math.abs(x.tick-event.tick);
        if(factor<best || (factor===best && distance<dt)){
          event.control={...x,factor};
          best=factor;dt=distance;
        }
      }
    }
  }
  const netTraces=new WeakMap();
  function cell(b,p){
    return {id:b.id,slot:b.massPoints.indexOf(p),kind:role(p),locus:p.policyOrigin,
      reserve:p.localReserve,power:p.localPower??1,activity:tissueActivity(p)};
  }
  function observe(link,initial){
    const {a,b,p,q,row}=link,c=pair(a,b);
    let turn=active.get(c);
    if(!turn){
      let e=c.episodes.at(-1);
      if(!e || e.end!==w.tick-1){
        if(initial)c.heldAtLoad=true;
        else if(c.lastHit!==w.tick || row.age!==1)throw Error('Grip without a disk collision');
        e={start:initial?null:w.tick,ticks:0,ab:0,ba:0,cleanA:0,cleanB:0,
          opposingTicks:0,longest:0,receivers:{}};
        c.episodes.push(e);
        netTraces.set(e,trace('net',c));
      }
      turn={c,e,links:[],ab:0,ba:0,cleanA:0,cleanB:0};
      active.set(c,turn);
    }
    let site=sites.get(link);
    if(!site){
      site=trace('site',c,{serial:++serial,a:cell(a,p),b:cell(b,q)});
      sites.set(link,site);
    }
    const direct=a.id===c.a,flow=direct?row.flow:-row.flow;
    move(site,flow,link);
    turn.links.push(link);
    if(flow>0)turn.ab+=flow;
    if(flow<0)turn.ba-=flow;
    // cleanA is work done by the lower ID on its partner. The engine
    // instead names the recipient, so flip its scrubB and scrubA.
    turn.cleanA+=direct?row.scrubB:row.scrubA;
    turn.cleanB+=direct?row.scrubA:row.scrubB;
  }
  function finish(turn,initial){
    const {c,e,ab,ba,cleanA,cleanB,links}=turn,t=netTraces.get(e);
    e.end=w.tick;
    move(t,ab-ba);
    if(initial)return;
    e.ticks++;
    e.ab+=ab;e.ba+=ba;e.cleanA+=cleanA;e.cleanB+=cleanB;
    if(paid.has(c.a)||paid.has(c.b))e.birthTicks=(e.birthTicks??0)+1;
    if(!ab || !ba){t.run=0;return}
    e.opposingTicks++;
    t.run=(t.run??0)+1;
    e.longest=Math.max(e.longest,t.run);
    // A receiver tick is a single nonzero site on a tick of opposition.
    // Activity uses the actual post-settlement chemistry and frozen power.
    for(const {row,p,q} of links){
      if(!row.flow)continue;
      const receiver=row.flow>0?q:p;
      const r=e.receivers[role(receiver)]??={ticks:0,energy:0,activity:0};
      r.ticks++;r.energy+=Math.abs(row.flow);r.activity+=tissueActivity(receiver);
    }
    if(e.first)return;
    const frame=e.first={tick:w.tick,ab,ba,links:links.map(l=>({
      ...l.row,serial:sites.get(l).site.serial,left:cell(l.a,l.p),right:cell(l.b,l.q)}))};
    if(c.heldAtLoad || e!==c.episodes[0] || !c.present)return;
    if(selected && (selected.tick<w.tick || selected.actor<c.a ||
       (selected.actor===c.a && selected.partner<c.b)))return;
    // Retain a disjoint live comparison from the same tick whose subjects
    // already existed at the intervention boundary. Never select on outcome.
    const others=[...active.values()].filter(({c:x})=>[x.a,x.b].every(id=>
      id!==c.a && id!==c.b && people.get(id).born<c.firstHit));
    function control(value){
      const x=others.filter(v=>value(v)>0).sort((l,r)=>value(r)-value(l)||l.c.a-r.c.a||l.c.b-r.c.b)[0];
      return x?{actor:x.c.a,partner:x.c.b,ab:x.ab,ba:x.ba,cleanA:x.cleanA,cleanB:x.cleanB}:null;
    }
    selected={actor:c.a,partner:c.b,firstHit:c.firstHit,start:e.start,tick:w.tick,ab,ba,
      links:links.map(l=>({...l.row})),sites:frame.links,controls:{
        exchange:control(x=>x.ab+x.ba),cleaning:control(x=>x.cleanA+x.cleanB),opposing:control(x=>Math.min(x.ab,x.ba))}};
  }
  function scan(initial=false){
    active.clear();
    for(const link of pass.links)observe(link,initial);
    for(const turn of active.values())finish(turn,initial);
  }
  try{
    scan(true);
    hook(pass,'consider',hit);
    for(const b of w.population)watchParent(b);
    for(let i=0;i<ticks;i++){
      paid.clear();
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
      for(const {payment,brood} of paid.values())payment.children=brood.map(child=>{
        if(w.living.get(child.id)!==child || child.parentBodyId!==payment.id)throw Error('Unobserved direct birth');
        return child.id;
      });
      scan();
      while(next<w.state.nextSoftBodyId)watchParent(w.living.get(next++));
    }
  }finally{for(const restore of undo.reverse())restore()}
  for(const t of traces)match(t);
  for(const c of pairs.values())for(const e of c.episodes)e.openAtEnd=e.end===w.tick;
  return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,births:w.births-births,
    endpoint:{tick:w.tick,n:w.population.length,births:w.births,deaths:w.deaths,links:w.clasps.map(r=>({...r}))},
    opening,selected,transitions,changes,payments,subjects:[...people.values()],pairs:[...pairs.values()]};
}

// Count pairs once within each group. Later visits may involve either
// kind of first episode. The three ancestry categories partition each row.
export function censusReport(raw){
  const people=new Map(raw.subjects.map(b=>[b.id,b]));
  function family(a,b){
    const parents=b=>[b.parent,b.donor].filter(i=>i!=null);
    const left=parents(a),right=parents(b);
    if(left.includes(b.id)||right.includes(a.id)||left.some(x=>right.includes(x)))return 'direct';
    const kin=new Set([a.id,...left,...a.ancestors]);
    return [b.id,...right,...b.ancestors].some(x=>kin.has(x))?'otherRecent':'unknown';
  }
  const blank=()=>({pairs:0,disk:0,attached:0,episodes:0,eligible:0,eligibleOpposing:0,
    transfer:0,clean:0,both:0,opposing:0,opposingTicks:0,birthTicks:0,open:0});
  const bins={new:{all:blank()},held:{all:blank()},later:{all:blank()}};
  const receivers={new:{},held:{},later:{}};
  // Exploratory first-episode split only. Sharing a root cannot establish
  // recent kinship, and different roots can still share a pollen donor.
  const newByRoot={};
  function add(name,c,kin,episodes){
    const group=bins[name],target=receivers[name];
    const transfer=episodes.some(e=>e.ab||e.ba),clean=episodes.some(e=>e.cleanA||e.cleanB);
    const opposing=episodes.some(e=>e.opposingTicks);
    for(const e of episodes)for(const [role,row] of Object.entries(e.receivers)){
      const r=target[role]??={siteTicks:0,energy:0,activitySum:0};
      r.siteTicks+=row.ticks;
      r.energy+=row.energy;
      r.activitySum+=row.activity;
    }
    for(const tag of ['all',kin]){
      const b=group[tag]??=blank();
      b.pairs++;
      if(c.hits)b.disk++;
      if(episodes.length)b.attached++;
      b.episodes+=episodes.length;
      if(transfer)b.transfer++;
      if(clean)b.clean++;
      if(episodes.some(e=>(e.ab||e.ba)&&(e.cleanA||e.cleanB)))b.both++;
      if(opposing)b.opposing++;
      if(name==='new' && c.present && episodes.length){
        b.eligible++;
        if(opposing)b.eligibleOpposing++;
      }
      for(const e of episodes){
        b.opposingTicks+=e.opposingTicks;
        b.birthTicks+=e.birthTicks??0;
        if(e.openAtEnd)b.open++;
      }
    }
  }
  for(const c of raw.pairs){
    const a=people.get(c.a),b=people.get(c.b),kin=family(a,b);
    if(!c.heldAtLoad){
      const key=a.root==null || b.root==null?'unknown':a.root===b.root?'same':'different';
      const row=newByRoot[key]??={disk:0,attached:0,transfer:0,opposing:0};
      const e=c.episodes[0];
      if(c.hits)row.disk++;
      if(e)row.attached++;
      if(e?.ab || e?.ba)row.transfer++;
      if(e?.opposingTicks)row.opposing++;
    }
    add(c.heldAtLoad?'held':'new',c,kin,c.episodes.slice(0,1));
    if(c.episodes.length>1)add('later',c,kin,c.episodes.slice(1));
  }
  // A single payment can coincide with multiple sites or partners. Report
  // the number of distinct payments separately from site/episode counts.
  const payments=rows=>new Set(rows.flatMap(r=>r.parents.map(id=>id+'/'+r.tick))).size;
  const matches={},reversals={};
  for(const [key,events] of Object.entries(raw.changes)){
    const close=events.filter(e=>e.control?.factor<=1.25);
    matches[key]={birth:events.length,unmatched:events.filter(e=>!e.control).length,close:close.length,
      reversed:close.filter(e=>e.reversed).length,controlReversed:close.filter(e=>e.control.reversed).length};
    const flips=events.filter(e=>e.reversed);
    reversals[key]={payments:payments(events),paymentsWithFlip:payments(flips),
      pairsWithFlip:new Set(flips.map(e=>e.a+'/'+e.b)).size,
      towardPayer:flips.filter(e=>e.parents.length===1 && e.parents[0]===(e.flow>0?e.b:e.a)).length,
      bothPaid:flips.filter(e=>e.parents.length===2).length};
  }
  const {seed,scale,rules,from,to,selected,births,transitions}=raw;
  const subjects=selected?[people.get(selected.actor),people.get(selected.partner)]:[];
  return {seed,scale,rules,from,to,coParents:coParentReport(raw),selected,subjects,kin:selected?family(...subjects):null,
    bins,newByRoot,receivers,births,directBirths:raw.payments.reduce((s,p)=>s+p.children.length,0),
    payments:raw.payments.length,transitions,matches,reversals};
}

// Child and parents all had to be alive at opening. Compare other
// contacts of these same adults, counting each physical pair once.
// Exclude later arrivals and separate ongoing grips from new contacts.
export function coParentReport({opening,pairs}){
  if(!opening)return; // Older censuses have no complete opening roster.
  const ids=new Set(opening.map(([id])=>id)),families=new Map(),adults=new Set();
  const key=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b);
  for(const [child,a,b] of opening){
    if(a===b || !ids.has(a) || !ids.has(b) || a>=child || b>=child)continue;
    const k=key(a,b);
    if(!families.has(k))families.set(k,[]);
    families.get(k).push(child);
  }
  const empty=()=>({contacts:0,attached:0,flow:0,wash:0});
  const joint=empty(),other=empty(),held=[];
  function count(group,p){
    group.contacts++;
    if(p.episodes.length)group.attached++;
    if(p.episodes.some(e=>e.ab || e.ba))group.flow++;
    if(p.episodes.some(e=>e.cleanA || e.cleanB))group.wash++;
  }
  for(const p of pairs){
    const k=key(p.a,p.b);
    if(!families.has(k))continue;
    if(p.heldAtLoad)held.push(k);
    else if(p.hits){
      count(joint,p);
      adults.add(p.a);adults.add(p.b);
    }
  }
  for(const p of pairs){
    if(p.heldAtLoad || !p.hits || !ids.has(p.a) || !ids.has(p.b) ||
       families.has(key(p.a,p.b)) || !(adults.has(p.a)||adults.has(p.b)))continue;
    count(other,p);
  }
  return {pairs:families.size,held,adults:adults.size,joint,other};
}
