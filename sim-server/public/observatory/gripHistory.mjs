// A receipt belongs to an individual. It never enters the controller,
// contact solver, germline or a descendant's opening reserves.
export const GRIP_HISTORY_RULES = 156;
const KEEP = 4;

export function gripHistory(body) {
  const h = body?.observation?.gripHistory;
  return h && h.recent.length > KEEP ? { ...h, recent:h.recent.slice(0,KEEP) } : h;
}

function note(body, partner, tick, flow, cleaned, cleared, otherCell) {
  const h = body.observation.gripHistory ??= {
    ticks:0, meetings:0, sent:0, received:0, cleaned:0, cleared:0, cost:0, returns:0, recent:[],
  };
  const list = h.recent;
  if (list[0]?.end !== tick) h.ticks++;
  // All active encounters fit even if an animal has more than four
  // partners. An encounter continues through a change of holding cells.
  let i=0;
  while (i < list.length && list[i].end >= tick-1 && list[i].id !== partner) i++;
  let r = list[i];
  if (!r || r.end < tick-1) {
    h.meetings++;
    r = { id:partner, start:tick, end:tick, count:0, peak:0,
      sent:0, received:0, cleaned:0, cleared:0, cost:0 };
    list.unshift(r);
  } else {
    if (r.end !== tick) r.count=0;
    if (i) {
      for (let j=i;j>0;j--) list[j]=list[j-1];
      list[0]=r;
    }
  }
  r.end=tick;
  r.peak=Math.max(r.peak,++r.count);
  const prior = r.cleaned>0 && r.received>0;
  if (flow>0) { h.sent+=flow; r.sent+=flow }
  if (flow<0) { h.received-=flow; r.received-=flow }
  if (cleaned>0) {
    // scrub returns a concentration. Its cost is proportional to the
    // surface area of the cell being cleaned, not the cleaner's radius.
    const cost=2*cleaned*(otherCell.radius*otherCell.radius);
    h.cost+=cost; r.cost+=cost;
    h.cleaned+=cleaned; r.cleaned+=cleaned;
  }
  if (cleared>0) { h.cleared+=cleared; r.cleared+=cleared }
  if (!prior && r.cleaned>0 && r.received>0) h.returns++;
}

// Visit only actual links after the solver. Trimming during insertion
// could discard a fifth partner just before its first link this tick.
export function recordGrips(links,tick) {
  for (const {a,p,b,q,row} of links) {
    note(a,b.id,tick,row.flow,row.scrubB,row.scrubA,q);
    note(b,a.id,tick,-row.flow,row.scrubA,row.scrubB,p);
  }
  for (const {a,b} of links) {
    trim(a.observation.gripHistory.recent,tick);
    trim(b.observation.gripHistory.recent,tick);
  }
}

function trim(rows,tick) {
  while (rows.length>KEEP && rows[rows.length-1].end<tick) rows.pop();
}

const amount = v => Number.isFinite(v) && v>=0;
const count = (v,max) => Number.isSafeInteger(v) && v>=0 && v<=max;
const quantities = ['sent','received','cleaned','cleared','cost'];
const plain = x => x && Object.getPrototypeOf(x)===Object.prototype;
function validAmounts(h) {
  return quantities.every(k=>amount(h[k])) && (h.cleaned>0)===(h.cost>0);
}

export function validGripHistory(h,id,tick,born,nextId) {
  if (!plain(h) || !count(h.ticks,tick-born) || !h.ticks ||
      !count(h.meetings,Number.MAX_SAFE_INTEGER) || h.meetings<1 ||
      !count(h.returns,h.meetings) || !validAmounts(h) ||
      !Array.isArray(h.recent) || !h.recent.length || h.recent.length>h.meetings ||
      (h.returns>0 && !(h.cleaned>0 && h.received>0))) return false;
  let end=tick,returns=0;
  const later = h.recent.length>KEEP ? new Set() : null;
  for (let i=0;i<h.recent.length;i++) {
    const r=h.recent[i];
    if (!plain(r) || !count(r.id,nextId-1) || r.id===id ||
        !count(r.end,end) || !count(r.start,r.end) || r.start<=born ||
        r.end-r.start+1>h.ticks || !count(r.peak,Number.MAX_SAFE_INTEGER) ||
        !count(r.count,r.peak) || !r.count || !validAmounts(r) ||
        quantities.some(k=>r[k]>h[k]) ||
        (h.recent.length>KEEP && r.end!==h.recent[0].end)) return false;
    if (later) {
      if (later.has(r.id)) return false;
      later.add(r.id);
    } else for(let j=0;j<i;j++){
      const other=h.recent[j];
      if (other.id===r.id && other.start<=r.end+1) return false;
    }
    if (r.cleaned>0 && r.received>0) returns++;
    end=r.end;
  }
  return returns<=h.returns && h.returns-returns<=h.meetings-h.recent.length;
}

// A resumed pair must continue its open meeting, even with multiple
// simultaneous attachments or a change of cells at one end.
export function hasOpenGrip(body,partner,tick,age) {
  return body.observation.gripHistory?.recent.some(
    r=>r.id===partner && r.end===tick && r.start<=tick-age+1);
}

// Flatten the sparse roster for fast transfer and recording. A live worker
// sends the last encounter of each unselected animal and all four for the
// chosen animal. A recording lets the viewer select any subject later.
export function writeGripHistory(slot,h,full) {
  const row=[slot,h.ticks,h.meetings,h.sent,h.received,h.cleaned,h.cleared,h.cost,h.returns];
  const n=Math.min(h.recent.length,full?KEEP:1);
  for(let i=0;i<n;i++){
    const r=h.recent[i];
    row.push(r.id,r.start,r.end,r.count,r.peak,r.sent,r.received,r.cleaned,r.cleared,r.cost);
  }
  return row;
}

export function readGripHistory(row,id,tick) {
  if(!Array.isArray(row) || row.length<19 || row.length>9+10*KEEP || (row.length-9)%10)
    throw Error('Invalid grip history.');
  const [,ticks,meetings,sent,received,cleaned,cleared,cost,returns]=row;
  const h={ticks,meetings,sent,received,cleaned,cleared,cost,returns,recent:[]};
  for(let j=9;j<row.length;j+=10)h.recent.push({
    id:row[j],start:row[j+1],end:row[j+2],count:row[j+3],peak:row[j+4],
    sent:row[j+5],received:row[j+6],cleaned:row[j+7],cleared:row[j+8],cost:row[j+9],
  });
  if(!validGripHistory(h,id,tick,0,Number.MAX_SAFE_INTEGER))throw Error('Invalid grip history.');
  return h;
}
