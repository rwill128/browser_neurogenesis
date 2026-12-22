// Keep site identity, ordered regions, kin class, target tissue, presence
// of target cleaning tissue and higher-scoring side fixed. The same side
// can win the adhesion ranking even if neither score clears the threshold.
const increment=(row,k)=>row[k]=(row[k]??0)+1;
const comparable=(x,y)=>Math.max(x,y)<=2*Math.min(x,y);
function measures({payer:p,target:q,wins}){
  return {
    dye:q.dye,loaded:+q.loaded,highDye:+(q.dye>=.08),bothLoaded:+(p.loaded&&q.loaded),
    partnerActivity:q.activity,activity:p.activity,gate:p.gate,wet:p.wet,dry:p.dry,
    reverseWet:q.wet,reverseDry:q.dry,owner:+wins,score:p.score,otherScore:q.score,
    quotedCost:p.quote,opportunity:+p.opportunity,potentialBoth:+(p.opportunity&&q.opportunity)
  };
}

// Select the latest strictly earlier control with another partner. A later
// payment or attachment cannot retrospectively disqualify a control. No
// animal participates twice within the same comparison.
function comparison(){
  const used=new Set(),controls=new Map();
  const out={n:0,case:{},control:{},byRegion:{},byHistory:{},byKin:{},controlReason:{},ids:[]};
  function record(r,c){
    out.n++;
    for(const [name,row] of [['case',r],['control',c]]){
      for(const [k,x] of Object.entries(measures(row)))out[name][k]=(out[name][k]??0)+x;
    }
    increment(out.byRegion,[r.payer.region,r.target.region]);
    increment(out.byHistory,[r.history,c.history]);
    increment(out.byKin,r.kin);
    increment(out.controlReason,c.reason??'held');
    out.ids.push([r.payer.id,r.payer.site,r.target.id,r.target.site,r.tick,c.target.id,c.target.site,c.tick]);
    used.add(r.payer.id);used.add(r.target.id);used.add(c.target.id);
  }
  function add(row,isCase){
    if(used.has(row.payer.id)||used.has(row.target.id))return;
    const list=controls.get(row.key);
    if(!isCase){
      if(list)list.push(row);
      else controls.set(row.key,[row]);
      return;
    }
    if(!list)return;
    for(let i=list.length-1;i>=0;i--){
      const c=list[i],delta=row.tick-c.tick;
      if(delta>600)break;
      if(!delta||c.target.id===row.target.id||used.has(c.target.id)||
        !comparable(c.target.n,row.target.n)||!comparable(c.payerAge,row.payerAge)||
        !comparable(c.targetAge,row.targetAge))continue;
      record(row,c);
      return;
    }
  }
  function prune(tick){
    for(const [k,list] of controls){
      let n=0;
      while(n<list.length&&list[n].tick<tick-600)n++;
      if(n===list.length)controls.delete(k);
      else if(n)list.splice(0,n);
    }
  }
  function finish(){
    const means=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,v/out.n]));
    return {...out,case:means(out.case),control:means(out.control)};
  }
  return {add,prune,finish};
}
export function matching(people,sites){
  const washed=comparison(),both=comparison(),held=comparison();
  function direction(e,payer,target){
    if(!payer.cleaning||payer.region==null||target.region==null)return;
    const wins=payer.score>target.score||payer.score===target.score&&payer.id<target.id;
    const key=[payer.site,payer.region,target.region,e.kin,sites.get(target.site).role,+!!target.cleaning,+wins].join('/');
    const age=p=>Math.max(1,e.tick-people.get(p.id).born);
    const row={key,tick:e.tick,payer,target,wins,kin:e.kin,history:e.history,reason:e.reason,
      payerAge:age(payer),targetAge:age(target)};
    const grip=e.kind==='grip';
    held.add(row,grip);
    if(grip){
      washed.add(row,!!payer.receipt);
      if(target.cleaning)both.add(row,!!payer.receipt);
    }
  }
  return {
    add(e){direction(e,e.a,e.b);direction(e,e.b,e.a)},
    prune(tick){for(const c of [washed,both,held])c.prune(tick)},
    finish(){return {washedVsUnwashed:washed.finish(),bothCanClean:both.finish(),heldVsRejected:held.finish()}}
  };
}

// Descriptive random pairing baseline preserving marginals. Compare the
// co-occurrence of removable load AND active cleaning tissue on both ends.
// Recognition and all other cross-endpoint signals are left out on purpose.
// No new contacts are asserted to be mechanically possible.
function ready(p){
  return +(p.loaded&&p.cleaning>0&&p.activity>0&&p.reserve>0&&p.body>0&&p.gate>0);
}
function strata(){
  const groups=new Map();
  function add(key,a,b){
    let g=groups.get(key);
    if(!g)groups.set(key,g={n:0,a:0,b:0,both:0});
    g.n++;g.a+=a;g.b+=b;g.both+=a*b;
  }
  function finish(){
    const x={n:0,a:0,b:0,both:0,expected:0,informativeGroups:0,informative:0,observedInformative:0,expectedInformative:0};
    for(const {n,a,b,both} of groups.values()){
      x.n+=n;x.a+=a;x.b+=b;x.both+=both;x.expected+=a*b/n;
      if(a!==0&&a!==n&&b!==0&&b!==n){
        x.informativeGroups++;x.informative+=n;x.observedInformative+=both;x.expectedInformative+=a*b/n;
      }
    }
    return x;
  }
  return {add,finish};
}
export function pairing(sites){
  const all=strata(),roles=strata(),once=strata(),onceRoles=strata(),used=new Set();
  const byRegion={};
  let count=0,paidBoth=0;
  return {
    add(e){
      const {a,b,tick,kin}=e;
      const r=ready(a),s=ready(b);
      count++;
      if(e.paid===3)paidBoth++;
      const key=[Math.floor((tick-1)/600),a.region,b.region,kin].join('/');
      const control=[key,sites.get(a.site).role,sites.get(b.site).role].join('/');
      all.add(key,r,s);roles.add(control,r,s);
      if(r&&s){
        const region=[a.region,b.region].sort((a,b)=>a-b).join('/');
        byRegion[region]=(byRegion[region]??0)+1;
      }
      if(used.has(a.id)||used.has(b.id))return;
      used.add(a.id);used.add(b.id);
      once.add(key,r,s);onceRoles.add(control,r,s);
    },
    finish(){return {count,paidBoth,byRegion,all:all.finish(),roles:roles.finish(),once:once.finish(),onceRoles:onceRoles.finish()}}
  };
}
