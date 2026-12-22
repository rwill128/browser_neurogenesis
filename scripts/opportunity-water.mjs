// Keep loads, activity, location and all other inputs fixed. Vary only water
// in the recognition calculation for the first free in-range offer. This is
// a threshold screen, not a replay showing that a different link would hold.
import assert from 'node:assert/strict';

const material=(a,b)=>Math.min(a.site,b.site)+'/'+Math.max(a.site,b.site);
const increment=(o,k)=>o[k]=(o[k]??0)+1;
function clearScore(p){
  if(p.clearScore!=null)return p.clearScore;
  // Earlier observations stored both recognition scores but only one
  // adhesion score. The score is linear in recognition for a fixed pose.
  if(p.dry===p.wet)return p.score;
  return p.wet>0?p.score*p.dry/p.wet:NaN;
}
function winner(a,b,x,y){
  // Exclude ties and numerically borderline changes in either condition.
  if(!Number.isFinite(x+y)||Math.abs(Math.max(x,y)-.09)<1e-10)return;
  if(Math.max(x,y)<=.09)return -1;
  if(Math.abs(x-y)<1e-10)return;
  return x>y?a.id:b.id;
}

export function waterScreen(people,sites){
  const armed={},switches=[],rows=[],attempts=new Map(),contacts=new Map();
  let first=0;
  function offer(e){
    const {a,b}=e;
    increment(armed,'inRange');
    const dry=winner(a,b,clearScore(a),clearScore(b)),wet=winner(a,b,a.score,b.score);
    if(dry===undefined||wet===undefined)increment(armed,'ambiguous');
    else{
      assert.equal(e.owner??-1,wet);
      increment(armed,wet===-1?dry===-1?'bothFail':'waterBelow':
        dry===-1?'waterAbove':dry===wet?'sameOwner':'changedOwner');
    }
    if(e.reason){
      const endpoints=[a,b].map(p=>({site:p.site,dye:p.dye,activity:p.activity,wet:p.wet,dry:p.dry,score:p.score}));
      attempts.set(material(a,b),{tick:e.tick,reason:e.reason,endpoints});
    }
  }
  // Keep the first physical link in solver order per newly observed pair.
  // No filter uses future duration or survival. Display slots are one-based.
  function detail(p){
    const paid=p.receipt;
    return {id:p.id,site:p.site,slot:p.slot+1,role:sites.get(p.site).role,root:people.get(p.id).root,
      targetMask:paid?.mask??0,targetGain:paid?paid.after-paid.before:0,cost:paid?.cost??0,
      score:p.score,clearScore:clearScore(p),dye:p.dye,wet:p.wet,dry:p.dry};
  }
  function opening(e){
    first++;
    const {a,b}=e;
    const changed=e.paid&&Math.max(clearScore(a),clearScore(b))<.09-1e-10;
    const key=material(a,b),prior=attempts.get(key);
    attempts.delete(key);
    if(e.paid!==3&&!changed)return;
    const row={tick:e.tick,region:a.region,kin:e.kin,history:e.history,link:e.link,
      owner:detail(a),other:detail(b),release:null,flow:e.flow};
    contacts.set(e.link,row);
    if(e.paid===3)rows.push(row);
    if(changed){
      if(prior&&prior.tick<e.tick)row.firstFreeInRange=prior;
      switches.push(row);
    }
  }
  function release(e){
    const row=contacts.get(e.link);
    if(row)row.release=e.tick;
  }
  function finish(living){
    const masks={},roles={},partners=new Set();
    for(const row of contacts.values()){
      const both=!!(row.owner.cost&&row.other.cost);
      if(both)increment(roles,[row.owner.role,row.other.role].sort().join('/'));
      for(const side of [row.owner,row.other]){
        side.aliveAtEnd=living.has(side.id);
        if(both){partners.add(side.id);increment(masks,side.targetMask)}
      }
    }
    return {first,pairs:rows.length,individuals:partners.size,masks,roles,armed,rows,switches};
  }
  return {offer,opening,release,finish};
}
