// Replay evidence only. A payment need not improve the recipient's energy
// balance. Multiple cell links can occupy a single tick of attachment.
import assert from 'node:assert/strict';

export const familyArms = ['normal','unclean','closed','grip-only','apart'];

function receipts(r, pair) {
  const { links,sites,frames } = r.measure;
  assert.equal(frames.length,r.to-r.from);
  for (const [i,f] of frames.entries()) assert.equal(f.tick,r.from+i+1);
  const linkedTicks=new Set(), washes=new Map(), contacts=[];
  let prior=r.from;
  for (const {tick,row,i,j,radiusP,radiusQ} of links) {
    assert.ok(tick>r.from && tick>=prior && tick<=r.to);
    prior=tick;
    assert.deepEqual([row.a,row.b].sort((x,y)=>x-y), [pair.a.id,pair.b.id]);
    assert.equal(sites[i].body,row.a);
    assert.equal(sites[j].body,row.b);
    linkedTicks.add(tick);
    contacts.push([tick,row.a,row.i,row.b,row.j,row.age,i,j]);
    // scrubA is the load removed FROM A, paid for by B. The cost scales
    // with the radius of the recipient on this tick, even during growth.
    function count(from,to,amount,radius) {
      if (!amount) return;
      assert.ok(amount>0 && radius>0);
      const k=from+'/'+to;
      if(!washes.has(k)) washes.set(k,{payer:sites[from],target:sites[to],
        first:tick,last:tick,strokes:0,cost:0});
      const entry=washes.get(k);
      entry.strokes++;
      entry.last=tick;
      entry.cost+=2*amount*(radius*radius);
    }
    count(j,i,row.scrubA,radiusP);
    count(i,j,row.scrubB,radiusQ);
  }
  assert.equal(linkedTicks.size,pair.attached);
  return {contacts,washes:[...washes.values()]};
}

// Select receiving motors on the *ordinary* opening tick. Later grips may
// switch points, even on the same bodies. Follow each physical site up to
// the ordinary pair's first wash, with the same interval for every arm.
function openingMotors(base,trial,firstWash) {
  const out=[];
  if(firstWash<=base.from+2)return out;
  for(const {tick,i,j,row} of base.measure.links){
    if(tick!==base.from+1)break;
    if(!row.flow)continue;
    const seed=base.measure.sites[row.flow>0?j:i];
    if(!['JET','SWIMMER'].includes(seed.kind))continue;
    const site=trial.measure.sites.find(s=>s.first===tick&&s.body===seed.body&&s.slot===seed.slot);
    if(!site)continue; // No matching contact means we have no cell trace.
    assert.equal(site.locus,seed.locus);
    assert.equal(site.kind,seed.kind);
    const motor={body:seed.body,cell:seed.slot+1,kind:seed.kind,from:tick+1,to:firstWash-1,
      measured:0,active:0,impulse:0};
    for(const frame of trial.measure.frames){
      if(frame.tick<=tick)continue;
      if(frame.tick>=firstWash)break;
      const cell=frame.cells.find(c=>c.site===site.index);
      if(!cell)continue;
      const value=cell.impulse??0;
      assert(Number.isFinite(value)&&value>=0);
      motor.measured++;
      if(value)motor.active++;
      motor.impulse+=value;
    }
    out.push(motor);
  }
  return out;
}

export function familyReport(trials) {
  const {a,b}=trials[0].results[0];
  assert.ok(b.parent===a.id || b.donor===a.id,'Choose a direct parent followed by its child');
  const {ids,reports,...report}=pairReport(trials);
  for(const r of Object.values(reports)){
    [r.parentSent,r.childSent]=r.sent;
    delete r.sent;
  }
  return {...report,parent:ids[0],child:ids[1],reports};
}

// Direct descent is a special case. Two other animals can repeatedly
// meet and wash one another without sharing any recorded ancestors.
export function pairReport(trials) {
  const base=trials[0], main=base.results[0];
  assert.equal(base.mode,'normal');
  assert.equal(base.from+1,main.first,'Start immediately before the attachment');
  const {a,b}=main;
  assert.ok(a.id<b.id,'Order the two IDs from lower to higher');
  const normal=receipts(base,main);
  const firstWash=normal.washes[0]?.first;
  assert.ok(firstWash,'The ordinary pair did not wash');
  const contactOrder=JSON.stringify(normal.contacts);
  const reports={};
  for(const r of trials) {
    const name=r.control ? 'other-'+r.control.join('-') : r.mode;
    assert.ok(familyArms.includes(r.mode) && !reports[name]);
    if(r.control){
      const [x,y]=r.control;
      assert(r.control.length===2 && x<y && r.control.every(i=>Number.isSafeInteger(i)&&i>=0&&i!==a.id&&i!==b.id));
      assert(r.mode==='unclean' && Number.isSafeInteger(r.affected) && r.affected>0);
    }
    for(const k of ['seed','rules','scale','from','to'])assert.equal(r[k],base[k]);
    const pair=r.results[0];
    assert([pair.ab,pair.ba].every(x=>Number.isFinite(x)&&x>=0));
    assert.equal(r.results.length,1);
    for(const side of ['a','b'])for(const k of ['id','parent','donor','start'])
      assert.equal(pair[side][k],main[side][k]);
    const {contacts,washes}=receipts(r,pair);
    if(!r.control && ['unclean','grip-only','apart'].includes(r.mode))assert.equal(washes.length,0);
    if(['closed','grip-only','apart'].includes(r.mode))assert.equal(pair.ab+pair.ba,0);
    if(r.mode==='apart')assert.equal(pair.attached,0);
    const strikes=r.measure.strikes;
    assert(Array.isArray(strikes),'Missing strike observations');
    let last=r.from;
    for(const s of strikes){
      assert.deepEqual([s.attacker,s.target].sort((x,y)=>x-y),[a.id,b.id]);
      assert(Number.isSafeInteger(s.tick)&&s.tick>r.from&&s.tick>=last&&s.tick<=r.to);
      assert(Number.isFinite(s.removed)&&s.removed>0&&Number.isFinite(s.credited)&&s.credited>=0&&s.credited<=s.removed+1e-10);
      assert.equal(typeof s.thorn,'boolean');
      assert.equal(typeof s.attached,'boolean');
      last=s.tick;
    }
    const people=[pair.a,pair.b].map(p=>{
      const budget=r.measure.budgets.find(x=>x.id===p.id);
      assert.equal(budget.opening,p.start);
      assert.equal(budget.closing,p.end);
      const births=p.children.map(c=>({
        id:c.id,parent:c.parent,donor:c.donor,release:c.release,formed:c.fertilized??c.born,born:c.born,
        offspring:c.offspring.length,alive:c.alive
      }));
      const after=births.filter(c=>c.formed>firstWash);
      const paid=washes.filter(s=>s.payer.body===p.id);
      const inflicted=strikes.filter(s=>s.attacker===p.id);
      const firstPaid=paid[0]?.first;
      return {id:p.id,strokes:paid.reduce((sum,x)=>sum+x.strokes,0),
        inflicted:inflicted.length,thornHits:inflicted.filter(s=>s.thorn).length,
        removed:inflicted.reduce((sum,s)=>sum+s.removed,0),
        credited:inflicted.reduce((sum,s)=>sum+s.credited,0),
        injuredAfterWashing:firstPaid!=null && inflicted.some(s=>s.tick>firstPaid),
        paid:paid.reduce((sum,x)=>sum+x.cost,0),ticksAlive:p.alive,end:p.end,
        capacity:budget.endCapacity,light:budget.light,overflow:budget.lost,
        retainedLight:budget.light-budget.lost,births,
        reproducing:births.filter(c=>c.offspring).length,formedAfter:after.length,
        reproducingAfter:after.filter(c=>c.offspring).length,
        pending:p.seeds.filter(s=>s.pending).length};
    });
    reports[name]={linkedTicks:pair.attached,contacts:contacts.length,
      ...(r.control && {control:r.control,affected:r.affected}),
      sameContacts:JSON.stringify(contacts)===contactOrder &&
        JSON.stringify(r.measure.sites)===JSON.stringify(base.measure.sites),
      sent:[pair.ab,pair.ba],people,washes,strikes,
      openingMotors:openingMotors(base,r,firstWash)};
  }
  return {seed:base.seed,scale:base.scale,rules:base.rules,from:base.from,to:base.to,
    ids:[a.id,b.id],firstWash,reports};
}

export function checkFamilyFilm(trial,film) {
  assert(familyArms.includes(trial.mode));
  assert.equal(film.gripControl??'normal',trial.mode);
  const {a,b}=trial.results[0];
  for(const k of ['seed','scale','rules'])assert.equal(film[k],trial[k]);
  // Camera order controls the arrows. The solver keeps its own order
  // for each physical link, even when the camera follows the other animal.
  assert.equal(film.originTick,trial.from);
  assert.deepEqual([film.follow,film.partner].sort((x,y)=>x-y),[a.id,b.id].sort((x,y)=>x-y));
  assert.ok(film.samples.length && film.frames===film.samples.length &&
    Number.isSafeInteger(film.ticksPerFrame) && film.ticksPerFrame>=1);
  const byTick=new Map();
  for(const l of trial.measure.links){
    if(!byTick.has(l.tick))byTick.set(l.tick,[]);
    byTick.get(l.tick).push(l.row);
  }
  let links=0,sent=0,received=0;
  // The recorder also settles all transfers between sampled frames.
  // Accumulate each physics tick separately, in the original sum order.
  const ticks=[...byTick.keys()].sort((x,y)=>x-y);
  let cursor=0;
  for(const [i,f] of film.samples.entries()) {
    assert.equal(f.tick,trial.from+i*film.ticksPerFrame);
    assert.ok(f.tick<=trial.to);
    assert.deepEqual(f.exchange.links,byTick.get(f.tick)??[]);
    const x=f.exchange;
    let out=0,back=0;
    while(cursor<ticks.length && ticks[cursor]<=f.tick) {
      const tick=ticks[cursor++];
      let forward=0,reverse=0;
      for(const row of byTick.get(tick)){
        const amount=row.a===film.follow ? row.flow : -row.flow;
        if(amount>0)forward+=amount;
        else reverse-=amount;
      }
      sent+=forward;received+=reverse;
      if(tick===f.tick){out=forward;back=reverse}
    }
    if ('a' in x || 'b' in x || 'out' in x || 'back' in x || 'sent' in x || 'received' in x) {
      assert.deepEqual([x.a,x.b,x.out,x.back,x.sent,x.received],[film.follow,film.partner,out,back,sent,received]);
    }
    links+=f.exchange.links.length;
  }
  return {frames:film.frames,links,last:film.samples.at(-1).tick};
}
