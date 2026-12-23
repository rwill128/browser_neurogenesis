import { offerBirthTurn } from './birthTurns.mjs';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';

// A receipt belongs to an individual. It never enters the controller,
// contact solver, germline or a descendant's opening reserves.
export const GRIP_HISTORY_RULES = 156;
export const WASH_HISTORY_RULES = 166;
const KEEP = 4;

export function gripHistory(body) {
  const h = body?.observation?.gripHistory;
  return h && h.recent.length > KEEP ? { ...h, recent:h.recent.slice(0,KEEP) } : h;
}

// Use the same gross lifetime counters as the Diet view. Eating includes
// seeds. A net transfer subtracts exports to all partners, even energy
// passed on to a third animal. Washing belongs to upkeep, not the pore.
export function gripSupply(body, path) {
  const h = body.observation?.gripHistory;
  if (!h || !(h.received > h.sent)) return;
  const net = h.received - h.sent;
  const gathered = body.energyGainedFromPhotosynthesis + body.energyGainedFromEating + body.energyGainedFromPredation;
  if (!Number.isFinite(gathered) || gathered < 0 || !Number.isFinite(net)) return;
  // Only selected animals carry a path in the live display. A missing
  // opening reading must not change whether the finder selects a body.
  const opening = path?.energy?.[0];
  return { net, gathered, larger: net > gathered,
    opening: Number.isFinite(opening) && opening >= 0 ? opening : undefined };
}

function history(body) {
  return body.observation.gripHistory ??= {
    ticks:0, meetings:0, sent:0, received:0, cleaned:0, cleared:0, cost:0, returns:0, recent:[],
  };
}

// Physical contacts can push a paid wash out of the recent encounter list
// before these partners meet again. Only a new payment moves this list.
function remember(body, id, side, tick, from, to, mask, cost, before, after) {
  const list = history(body).washes ??= [];
  let i = 0;
  while (i < list.length && list[i].id !== id) i++;
  const pair = list[i] ?? {id};
  for (; i > 0; i--) list[i] = list[i - 1];
  list[0] = pair;
  if (list.length > KEEP) list.length = KEEP;
  const s = pair[side] ??= {};
  s.tick = tick;
  s.from = from;
  s.to = to;
  s.mask = mask;
  s.cost = cost;
  s.before = before;
  s.after = after;
}

// Wash recordings reserved 10 for thorns before the foot was introduced.
const washRole = p => isThorn(p) ? 10 : p.nodeType === NodeType.FOOT ? 11 : p.nodeType;

export function recordWash(tick, a, p, b, q, mask, cost, before, after) {
  const from = washRole(p), to = washRole(q);
  remember(a, b.id, 'out', tick, from, to, mask, cost, before, after);
  remember(b, a.id, 'in', tick, from, to, mask, cost, before, after);
}

function note(body, partner, tick, flow, cleaned, cleared, otherCell) {
  const h = history(body);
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
    if (!r.cleaned && r.combat && (r.combat.suffered.bites || r.combat.suffered.thorns))
      h.attackedWhileCleaning=(h.attackedWhileCleaning??0)+1;
    h.cleaned+=cleaned; r.cleaned+=cleaned;
  }
  if (cleared>0) { h.cleared+=cleared; r.cleared+=cleared }
  if (!prior && r.cleaned>0 && r.received>0) h.returns++;
}

// Visit only actual links after the solver. Trimming during insertion
// could discard a fifth partner just before its first link this tick.
export function recordGrips(links,tick,birthTurns) {
  for (const {a,p,b,q,row} of links) {
    if (birthTurns) offerBirthTurn(birthTurns,row,a,b,tick);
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

function validWashes(h,id,tick,born,nextId,rules) {
  const list = h.washes;
  if (rules < WASH_HISTORY_RULES || !(h.cleaned || h.cleared)) return list === undefined;
  if (!Array.isArray(list) || !list.length || list.length > KEEP || list.length > h.meetings) return false;
  let latest = tick, paid = 0;
  for (let i = 0; i < list.length; i++) {
    const pair = list[i];
    if (!plain(pair) || !count(pair.id,nextId-1) || pair.id === id || !(pair.out || pair.in)) return false;
    for (let j = 0; j < i; j++) if (list[j].id === pair.id) return false;
    for (const side of ['out','in']) {
      const s = pair[side];
      if (s === undefined) continue;
      if (!plain(s) || !count(s.tick,latest) || s.tick <= born || !count(s.from,rules >= FOOT_RULES ? 11 : 10) || !count(s.to,rules >= FOOT_RULES ? 11 : 10) ||
          !count(s.mask,15) || !s.mask || !amount(s.cost) || !s.cost ||
          !amount(s.before) || !amount(s.after) || s.before > s.after || s.after > 1) return false;
    }
    if (pair.out) paid += pair.out.cost;
    if (pair.in && !h.cleared) return false;
    latest = Math.max(pair.out?.tick ?? 0, pair.in?.tick ?? 0);
  }
  return paid <= h.cost + 1e-9 * h.cost;
}

export function validGripHistory(h,id,tick,born,nextId,rules=GRIP_HISTORY_RULES) {
  if (!plain(h) || !count(h.ticks,tick-born) || !h.ticks ||
      !count(h.meetings,Number.MAX_SAFE_INTEGER) || h.meetings<1 ||
      !count(h.returns,h.meetings) || !validAmounts(h) || !validWashes(h,id,tick,born,nextId,rules) ||
      !Array.isArray(h.recent) || !h.recent.length || h.recent.length>h.meetings ||
      (h.returns>0 && !(h.cleaned>0 && h.received>0))) return false;
  const n=h.attackedWhileCleaning??0;
  if (!validCombat(h.combat,h.combat,rules) || !count(n,h.meetings) ||
      (h.attackedWhileCleaning!==undefined && !(n && h.cleaned && h.combat &&
        (h.combat.suffered.bites || h.combat.suffered.thorns)))) return false;
  let end=tick,returns=0,attacked=0;
  const remaining=h.combat && {
    inflicted:{...h.combat.inflicted},suffered:{...h.combat.suffered}
  };
  const later = h.recent.length>KEEP ? new Set() : null;
  for (let i=0;i<h.recent.length;i++) {
    const r=h.recent[i];
    if (!plain(r) || !count(r.id,nextId-1) || r.id===id ||
        !count(r.end,end) || !count(r.start,r.end) || r.start<=born ||
        r.end-r.start+1>h.ticks || !count(r.peak,Number.MAX_SAFE_INTEGER) ||
        !count(r.count,r.peak) || !r.count || !validAmounts(r) ||
        !validCombat(r.combat,h.combat,rules) || quantities.some(k=>r[k]>h[k]) ||
        (h.recent.length>KEEP && r.end!==h.recent[0].end)) return false;
    if (later) {
      if (later.has(r.id)) return false;
      later.add(r.id);
    } else for(let j=0;j<i;j++){
      const other=h.recent[j];
      if (other.id===r.id && other.start<=r.end+1) return false;
    }
    if (r.cleaned>0 && r.received>0) returns++;
    if (cleanedAttacker(r)) attacked++;
    if (r.combat) for (const side of directions) for (const f of fields)
      remaining[side][f]-=r.combat[side][f];
    end=r.end;
  }
  if (remaining) for (const side of directions) for (const f of fields){
    const v=remaining[side][f];
    // Receipts are accumulated in time order. Summing grouped encounters
    // can round differently. Strike counts, in contrast, are exact.
    const eps=f==='bites' || f==='thorns' ? 0 : 1e-9*Math.max(1,h.combat[side][f]);
    if (v < -eps || (h.meetings===h.recent.length && v>eps))return false;
  }
  return attacked<=n && n-attacked<=h.meetings-h.recent.length &&
    returns<=h.returns && h.returns-returns<=h.meetings-h.recent.length;
}

// A resumed pair must continue its open meeting, even with multiple
// simultaneous attachments or a change of cells at one end.
export function hasOpenGrip(body,partner,tick,age) {
  return body.observation.gripHistory?.recent.some(
    r=>r.id===partner && r.end===tick && r.start<=tick-age+1);
}

// A packet can abbreviate the encounter list. An archive keeps both
// complete sides of every open connection, including the same strikes.
export function validOpenCombat(a,b,tick,flag) {
  const left=a?.observation?.gripHistory, right=b?.observation?.gripHistory;
  if (flag && (!left?.combat || !right?.combat)) return false;
  if (!left?.combat && !right?.combat) return true;
  const x=left?.recent.find(r=>r.id===b.id && r.end===tick);
  const y=right?.recent.find(r=>r.id===a.id && r.end===tick);
  if (flag!==undefined && ((x && !!x.combat!==flag) || (y && !!y.combat!==flag))) return false;
  if (!x || !y || !x.combat && !y.combat) return true;
  if (!x.combat || !y.combat) return false;
  return fields.every(f=>x.combat.inflicted[f]===y.combat.suffered[f] &&
    x.combat.suffered[f]===y.combat.inflicted[f]);
}

// Flatten the sparse roster for fast transfer and recording. A live worker
// sends the last encounter of each unselected animal and all four for the
// chosen animal. A recording lets the viewer select any subject later.
export function writeGripHistory(slot,h,full) {
  const row=[slot,h.ticks,h.meetings,h.sent,h.received,h.cleaned,h.cleared,h.cost,h.returns];
  if(h.combat) {
    appendCombat(row,h.combat);
    row.push(h.attackedWhileCleaning??0);
  }
  // Keep all four partners even in the short roster. Both directions
  // can be required by the finder before the player selects a body.
  if (h.washes) {
    row.push(-2,h.washes.length);
    for (const pair of h.washes) {
      row.push(pair.id,(pair.out ? 1 : 0) | (pair.in ? 2 : 0));
      for (const s of [pair.out,pair.in]) if (s)
        row.push(s.tick,s.from,s.to,s.mask,s.cost,s.before,s.after);
    }
  }
  const n=Math.min(h.recent.length,full?KEEP:1);
  for(let i=0;i<n;i++){
    const r=h.recent[i];
    row.push(r.id,r.start,r.end,r.count,r.peak,r.sent,r.received,r.cleaned,r.cleared,r.cost);
    if(r.combat)appendCombat(row,r.combat);
  }
  return row;
}

export function readGripHistory(row,id,tick,rules=GRIP_HISTORY_RULES) {
  if(!Array.isArray(row) || row.length<19 || row.length>21+21*KEEP+2+16*KEEP)
    throw Error('Invalid grip history.');
  const [,ticks,meetings,sent,received,cleaned,cleared,cost,returns]=row;
  const h={ticks,meetings,sent,received,cleaned,cleared,cost,returns,recent:[]};
  let j=9;
  if(row[j]===-1){
    h.combat=decodeCombat(row,j+1);
    if(row[j+11]!==0)h.attackedWhileCleaning=row[j+11];
    j+=12;
  }
  if (row[j] === -2) {
    const n = row[j+1];
    if (!(rules>=WASH_HISTORY_RULES && count(n,KEEP) && n)) throw Error('Invalid wash history.');
    h.washes = [];
    j += 2;
    for (let i = 0; i < n; i++) {
      const pair = {id:row[j++]}, flags = row[j++];
      if (!count(flags,3) || !flags) throw Error('Invalid wash direction.');
      for (const side of ['out','in']) if (flags & (side==='out'?1:2)) {
        pair[side] = {tick:row[j],from:row[j+1],to:row[j+2],mask:row[j+3],
          cost:row[j+4],before:row[j+5],after:row[j+6]};
        j += 7;
      }
      h.washes.push(pair);
    }
  }
  while(j<row.length){
    const r={id:row[j],start:row[j+1],end:row[j+2],count:row[j+3],peak:row[j+4],
      sent:row[j+5],received:row[j+6],cleaned:row[j+7],cleared:row[j+8],cost:row[j+9]};
    j+=10;
    if(row[j]===-1){r.combat=decodeCombat(row,j+1);j+=11}
    h.recent.push(r);
  }
  if(j!==row.length || h.recent.length>KEEP || !validGripHistory(h,id,tick,0,Number.MAX_SAFE_INTEGER,rules))
    throw Error('Invalid grip history.');
  return h;
}

// Body-level receipts cover opponents attached when a strike settles. The
// grip pass runs later, so a releasing partner still counts, but a first
// attachment made after a bite cannot turn it into an attack during a grip.
export const GRIP_COMBAT_RULES=158;

export function pairWounded(world,a,b,row) {
  if (!(world.rules>=GRIP_COMBAT_RULES)) return false;
  if (world.buffers) {
    if (row) return !!row.wounded;
    return world.clasps?.some(r=>r.wounded && ((r.a===a && r.b===b) || (r.a===b && r.b===a))) ?? false;
  }
  const h=world.living.get(a)?.observation?.gripHistory;
  return !!h?.recent.some(r=>r.id===b && r.end===world.tick && r.combat);
}

function totals() {
  return {bites:0,drain:0,liquid:0,thorns:0,wound:0};
}
function addStrike(record,key,removed,credited,thorn) {
  const combat=record.combat??={inflicted:totals(),suffered:totals()};
  const side=combat[key];
  if (thorn) { side.thorns++; side.wound+=removed }
  else { side.bites++; side.drain+=removed; side.liquid+=credited }
}
export function cleanedAttacker(r) {
  const s=r.combat?.suffered;
  return r.cleaned>0 && !!(s?.drain || s?.wound);
}
function addWound(h,r,key,removed,credited,thorn) {
  const prior=cleanedAttacker(r);
  addStrike(h,key,removed,credited,thorn);
  addStrike(r,key,removed,credited,thorn);
  if (!prior && cleanedAttacker(r)) h.attackedWhileCleaning=(h.attackedWhileCleaning??0)+1;
}

export function recordPartnerWound(tick,a,b,removed,credited,thorn) {
  if (a===b || !(removed>0)) return;
  const h=a.observation?.gripHistory, k=b.observation?.gripHistory;
  if (!h || !k || h.recent[0].end!==tick-1 || k.recent[0].end!==tick-1) return;
  const r=h.recent.find(x=>x.id===b.id && x.end===tick-1);
  if (!r) return;
  const s=k.recent.find(x=>x.id===a.id && x.end===tick-1);
  if (!s) return;
  addWound(h,r,'inflicted',removed,credited,thorn);
  addWound(k,s,'suffered',removed,credited,thorn);
}

const directions=['inflicted','suffered'];
const fields=['bites','drain','liquid','thorns','wound'];
function validCombat(c,max,rules) {
  if (c===undefined) return true;
  if (rules<GRIP_COMBAT_RULES || !plain(c) || !max) return false;
  let positive=false;
  for (const key of directions) {
    const s=c[key];
    if (!plain(s) || !count(s.bites,Number.MAX_SAFE_INTEGER) || !count(s.thorns,Number.MAX_SAFE_INTEGER) ||
        fields.some(f=>!amount(s[f]) || s[f]>max[key][f]) ||
        !!s.bites!==!!s.drain || !!s.thorns!==!!s.wound ||
        s.liquid>s.drain+1e-9*s.bites) return false;
    if (s.bites || s.thorns) positive=true;
  }
  return positive;
}

// A negative marker cannot be a partner ID. Old noncombat rows keep the
// original wire format. A selected subject only appends older encounters.
function appendCombat(row,c) {
  row.push(-1);
  for(const key of directions) for (const f of fields) row.push(c[key][f]);
}
function decodeCombat(row,j) {
  const c={inflicted:totals(),suffered:totals()};
  for(const key of directions) for(const f of fields) c[key][f]=row[j++];
  return c;
}
