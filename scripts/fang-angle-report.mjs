// Reconstruct summaries from independent point, frame and body receipts.
import assert from 'node:assert/strict';

export const arms = ['original', 'plus', 'minus', 'observed'];
const sum = (rows, field) => rows.reduce((n,r) => n+(r[field]??0), 0);
const count = (rows, test) => rows.filter(test).length;
const close = (x,y) => Number.isFinite(x+y) && Math.abs(x-y)<=1e-7*Math.max(1,Math.abs(x),Math.abs(y));
const valid = n => Number.isFinite(n) && n>=0;

function contactTotals(rows) {
  return {
    contacts: rows.length, loaded: count(rows,r=>r.loaded), work: sum(rows,'work'),
    positive: count(rows,r=>r.paid>0), paid: sum(rows,'paid'), liquid: sum(rows,'liquid'),
    roomZero: count(rows,r=>r.room<=0),
  };
}

// A seed released earlier can emerge now. In journey metadata release
// means release of *pollen*. The fertilization tick dates the actual seed.
function offspring(s) {
  const born=s.offspring;
  return {
    events: s.reproductiveEvents, admissions: born.length, living: count(born,x=>x.alive),
    direct: count(born,x=>x.fertilized==null),
    alreadyFertilized: count(born,x=>x.fertilized!=null&&x.fertilized<=s.from),
    olderPollen: count(born,x=>x.release!=null&&x.release<=s.from&&x.fertilized>s.from),
    pendingBefore: s.pendingAtStart.length, pendingAfter: s.pendingAtEnd.length,
    newPending: count(s.pendingAtEnd,x=>x.fertilized>s.from),
  };
}

function validate({summary:s,frames,sites,contacts,seeds,wounds,fragments}) {
  assert(arms.includes(s.arm)&&s.from===18000&&Number.isSafeInteger(s.to)&&s.to>s.from);
  const {native,observed,used}=s;
  assert(native===-1.630658624459876&&observed===-1.4622718516261113);
  assert.equal(used,{original:native,plus:native+.4,minus:native-.4,observed}[s.arm]);
  assert.equal(s.origin,'locus/491/4');
  assert.equal(frames.length,s.to-s.from+1);
  assert.equal(frames[0].reserve,s.opening);
  assert.equal(frames.at(-1).reserve,s.closing);
  assert.equal(frames.at(-1).alive,s.alive);
  assert.equal(frames.find(f=>!f.alive)?.tick??null,s.death);
  assert.equal(s.applied,count(frames,f=>f.pass));
  for (const [i,f] of frames.entries()) {
    assert.equal(f.tick,s.from+i);
    if (!f.pass) continue;
    assert.equal(f.pass.angle,used);
    // A wound can kill the body after this pass and before the final frame.
    assert(i>0&&frames[i-1].alive&&(s.firstAbsent==null||f.tick<=s.firstAbsent));
  }
  const inWindow = t=>Number.isSafeInteger(t)&&t>s.from&&t<=s.to;
  const ticks=new Set();
  for (const c of contacts) {
    assert(inWindow(c.tick)&&!ticks.has(c.tick)&&frames[c.tick-s.from].pass,'missing or duplicate contact pass');
    ticks.add(c.tick);
    assert.equal(c.self,c.body===5035);
    assert(c.web||sites[c.target]?.body===c.body,'wrong target');
    assert(valid(c.paid)&&valid(c.liquid)&&(!c.loaded||valid(c.work)&&c.work>0));
    if(c.self||c.web)assert.equal(c.liquid,0);
    if(c.paid>0){
      assert(c.loaded&&!c.web);
      assert(wounds.some(w=>w.tick===c.tick&&w.from===5035&&w.to===c.body&&w.source===s.origin&&
        w.target===sites[c.target].origin&&w.removed===c.paid&&!w.thorn),'missing tissue receipt');
    }
  }
  for(const e of seeds){
    assert(inWindow(e.tick)&&e.contacts>=e.matches&&e.matches>=e.draws.length);
    assert(close(e.paid,sum(e.draws,'removed')),'seed credit');
  }
  for(const r of fragments){
    assert(inWindow(r.tick)&&valid(r.amount));
    assert(r.takes.every(e=>inWindow(e.tick)&&e.tick>=r.tick&&valid(e.n)));
    assert(sum(r.takes,'n')<=r.amount+1e-7,'fragment overdraw');
  }
  for(const c of s.offspring)assert(inWindow(c.tick)&&(c.bearer===5035||c.donor===5035),'wrong child');
  assert(close(sum(wounds.filter(w=>w.to===5035),'removed'),s.ledger.injuries));
  assert(close(sum(wounds.filter(w=>w.from===5035&&w.to===5035),'removed'),s.ledger.bySelf));
  assert(close(sum(wounds.filter(w=>w.from===5035&&w.to!==5035&&!w.thorn),'removed'),s.prey));
  assert(close(Object.values(s.ledger.paid).reduce((a,b)=>a+b),s.ledger.charged));
  if(s.alive){
    const l=s.ledger;
    const predicted=s.opening+s.usable+s.food+s.prey+l.netFlow-l.charged-l.injuries-l.excess;
    assert(close(s.closing-predicted,l.residual),'incorrect ledger residual');
  }
}

export function summarize(record) {
  validate(record);
  const {summary:s,frames,contacts,sites,seeds,fragments}=record;
  const self=contacts.filter(c=>c.self&&!c.web), prey=contacts.filter(c=>!c.self&&!c.web);
  const web=contacts.filter(c=>c.web), allTakes=fragments.flatMap(f=>f.takes);
  // Other weapons on this animal can also feed or wound their holder.
  assert(sum(self,'paid')<=s.ledger.bySelf+1e-7);
  assert(sum(prey,'paid')<=s.prey+1e-7);
  assert(sum(seeds,'paid')<=s.fangSeeds+1e-7);
  const bySite=Object.groupBy(contacts.filter(c=>!c.web),c=>c.target);
  const perTarget=Object.entries(bySite).map(([tag,rows])=>{
    const q=sites[tag];
    return {tag:Number(tag),body:q.body,origin:q.origin,role:q.role,firstSlot:q.slot,
      first:rows[0].tick,last:rows.at(-1).tick,...contactTotals(rows)};
  });
  const risk=frames.filter(f=>f.pass), headroom=risk.map(f=>f.pass.room);
  const final=frames.at(-1), l=s.ledger;
  return {
    arm:s.arm,from:s.from,to:s.to,radians:s.used,degrees:s.used*180/Math.PI,
    alive:s.alive,death:s.death,tissueLost:s.firstAbsent,cells:final.cells.length,applied:s.applied,
    active:count(risk,r=>r.pass.active>0),extended:count(risk,r=>r.pass.active>0&&r.pass.tip>0),
    roomRange:headroom.length?[Math.min(...headroom),Math.max(...headroom)]:null,
    self:contactTotals(self),prey:contactTotals(prey),web:contactTotals(web),perTarget,
    fangSeeds:{
      contacts:sum(seeds,'contacts'),compatible:sum(seeds,'matches'),feedingTicks:count(seeds,r=>r.paid>0),
      paid:sum(seeds,'paid'),liquid:sum(seeds,'liquid'),distinctPaid:new Set(seeds.flatMap(r=>r.draws.map(q=>q.id))).size,
    },
    selfDebris:{
      shed:sum(fragments,'amount'),capped:count(fragments,r=>r.capped),
      recovered:sum(allTakes.filter(r=>r.who===5035),'n'),scavenged:sum(allTakes.filter(r=>r.who!==5035),'n'),
    },
    body:{
      initial:s.opening,closing:s.closing,capacity:final.cap,light:s.light,usable:s.usable,prey:s.prey,
      loose:s.food-s.seeds,seeds:s.seeds,netGripFlow:l.netFlow,allCharges:l.charged,
      grants:l.paid.grants,base:l.paid.BaseNodes,renewal:s.renewal,predatorCost:l.paid.PredatorNodes,
      allInjuries:l.injuries,self:l.bySelf,external:l.injuries-l.bySelf,excess:l.excess,residual:l.residual,
    },
    reproduction:offspring(s),
  };
}
