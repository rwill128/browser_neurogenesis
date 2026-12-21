// Fertilization spends energy before this tick's contact solve. Remember
// the last completed encounter and then measure the next transfer. No
// part of this observation is supplied to the embryo, controller or RNG.
export const PARENT_GRIP_RULES=157;

function flow(rows,parent,donor) {
  let sent=0,received=0,count=0;
  for (const r of rows) {
    const direct=r.a===parent && r.b===donor;
    if (!direct && !(r.a===donor && r.b===parent)) continue;
    const v=direct ? r.flow : -r.flow;
    if (v>0) sent+=v;
    else received-=v;
    count++;
  }
  return {sent,received,count};
}

export function beginParentGrip(seed,bearer,pollen,rows) {
  const tick=seed.journey?.[3],parent=bearer.id,donor=pollen?.id;
  if (!tick || parent===donor) return;
  // Look through all open encounters, including a fifth active partner.
  const prior=(b,id)=>b?.observation?.gripHistory?.recent.find(r=>r.end===tick-1 && r.id===id);
  const p=prior(bearer,donor);
  if (!p) return;
  const q=prior(pollen,parent);
  if (!q) return;
  const before=flow(rows,parent,donor);
  if (!before.count) return;
  const {start,count,peak,sent,received,cost,cleaned,cleared}=p;
  return seed.parentGrip={parent,donor,tick,start,count,peak,sent,received,cost,cleaned,cleared,
    otherCost:q.cost,beforeSent:before.sent,beforeReceived:before.received,
    afterCount:0,afterSent:0,afterReceived:0};
}

export function finishParentGrip(r,rows) {
  const after=flow(rows,r.parent,r.donor);
  r.afterCount=after.count;
  r.afterSent=after.sent;
  r.afterReceived=after.received;
}

export function reversedAtPollination(r) {
  if (!r) return false;
  const before=r.beforeSent-r.beforeReceived, after=r.afterSent-r.afterReceived;
  return (before>0 && after<0) || (before<0 && after>0);
}

const counts=['parent','donor','tick','start','count','peak','afterCount'];
const amounts=['sent','received','cost','cleaned','cleared','otherCost','beforeSent','beforeReceived','afterSent','afterReceived'];
const fields=[...counts,...amounts];
export function validParentGrip(r,parent,donor,maxId,tick) {
  return r && Object.getPrototypeOf(r)===Object.prototype && Object.keys(r).length===fields.length &&
    counts.every(k=>Number.isSafeInteger(r[k]) && r[k]>=0) &&
    amounts.every(k=>Number.isFinite(r[k]) && r[k]>=0) &&
    r.parent===parent && r.donor===donor && parent!==donor && Math.max(parent,donor)<maxId &&
    r.tick===tick && r.start>0 && r.start<tick && r.count>0 && r.count<=r.peak &&
    (r.cleaned>0)===(r.cost>0) && (r.cleared>0)===(r.otherCost>0) &&
    (r.afterCount || !(r.afterSent || r.afterReceived)) &&
    !(r.count===1 && r.beforeSent && r.beforeReceived) &&
    !(r.afterCount===1 && r.afterSent && r.afterReceived) &&
    r.beforeSent<=r.sent && r.beforeReceived<=r.received;
}

export function writeParentGrip(slot,r) {
  return [slot,...fields.map(k=>r[k])];
}

export function readParentGrip(row,body,now) {
  if (!Array.isArray(row) || row.length!==fields.length+1) throw Error('Invalid parental grip.');
  const r={};
  for (let i=0;i<fields.length;i++) r[fields[i]]=row[i+1];
  if (r.tick>=now || !validParentGrip(r,body.parentBodyId,body.pollenParentId,body.id,r.tick))
    throw Error('Invalid parental grip.');
  return r;
}
