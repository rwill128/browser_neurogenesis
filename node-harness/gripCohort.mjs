// One world at a time. Founding records identify prior encounters, including
// short lives. Exact post-fork receipts supply times and amounts per direction.
import assert from 'node:assert/strict';

export const BLOCK = 600;
const roles = ['energy', 'wash'];
const key = (a,b) => a < b ? a+'/'+b : b+'/'+a;
const sum = (rows,fn) => rows.reduce((total,row) => total + fn(row), 0);
const count = (rows,fn) => sum(rows,row => Number(!!fn(row)));
const unique = (rows,fn) => new Set(rows.map(fn)).size;
const describe = (groups,fn) => Object.fromEntries(Object.entries(groups).map(([k,v]) => [k,fn(v)]));
const order = (x,y) => x.first-y.first || x.a-y.a || x.b-y.b;
const parents = p => [p.parent,p.donor].filter(i => i!=null);
const closeKin = (a,b) => a.family.some(id => b.family.includes(id));
const earlier = () => ({energy:Infinity,wash:Infinity});

function origin(person,from) {
  if (person.born <= from) return 'existing';
  if (person.donor == null) return 'direct';
  if (person.fertilized <= from) return 'preFertilized';
  return person.release <= from ? 'prePollen' : 'newPollen';
}

function ledger() {
  const zero = () => ({first:0,last:0,n:0,amount:0,start:0});
  const column = () => ({energy:zero(),wash:zero()});
  return {atBirth:column(),meeting:column(),initial:column(),extension:column()};
}

function add(row,tick,amount,first) {
  row.first ||= tick;
  if (row.last !== tick) row.n++; // Multiple links may pay on one tick.
  row.last = tick;
  row.amount += amount;
  if (tick === first) row.start += amount;
}

// An upper bound on held ticks. A pause in payments alone never proves
// separation. There must have been a tick without any link between them.
export function forcedGap(segments,first,last) {
  if (!first || last <= first+1) return false;
  let covered = 0;
  for (const s of segments) {
    const span = Math.min(s.last,last)-Math.max(s.first,first)+1;
    if (span > 0) covered += Math.min(s.ticks,span);
  }
  return covered < last-first+1;
}

function note(rec,flow,wash,end) {
  if (flow > 0) rec.energy = Math.min(rec.energy,end);
  if (wash) rec.wash = Math.min(rec.wash,end);
}

function newPair(site,people,end) {
  const {a,b,first,firstRegion} = site;
  const u = people[a], v = people[b];
  assert(u.born <= v.born, 'Unexpected admission order');
  const route = a === v.parent ? 'parent' : a === v.donor ? 'donor' : null;
  const valid = Array.isArray(firstRegion) && firstRegion.length === 2 &&
    firstRegion.every(x => Number.isSafeInteger(x) && x >= 0);
  const pair = {a,b,u,v,first,end,route,initial:site,reg:valid ? firstRegion.join('/') : null,
    early:earlier(),reverse:earlier(),segments:[]};
  u.firstAny = Math.min(u.firstAny,first);
  v.firstAny = Math.min(v.firstAny,first);
  if (route) v.parentGrips.push(pair);
  return pair;
}

// Index once using all complete blocks through the verified end, then feed
// each checked 600-tick trace into observe in order. No survivor filter.
export function indexGrips(blocks,from) {
  const people = blocks.flatMap(b => b.roster).map(p => ({
    ...p,origin:origin(p,from),parentGrips:[],firstAny:Infinity,otherBefore:earlier(),childBefore:earlier(),
  }));
  for (const p of people) {
    assert(Number.isSafeInteger(p.anatomy) && p.anatomy > 0, 'Missing inherited anatomy');
    const ids = parents(p);
    p.family = [p.id,...ids,...ids.flatMap(i => parents(people[i]))];
    p.root = p.parent == null ? p.id : people[p.parent].root;
  }
  const pairs = new Map();
  for (const block of blocks) {
    const washes = new Set(block.washes.map(w => w.payer+'/'+w.target));
    for (const s of block.pairs) {
      const {a,b} = s;
      const id = key(a,b);
      if (!pairs.has(id)) pairs.set(id,newPair(s,people,block.tick));
      const p = pairs.get(id);
      const ab = washes.has(a+'/'+b), ba = washes.has(b+'/'+a);
      note(p.early,s.ab,ab,block.tick);
      note(p.reverse,s.ba,ba,block.tick);
      if (p.route) note(p.u.childBefore,s.ab,ab,block.tick);
      else if (!closeKin(p.u,p.v)) {
        note(p.u.otherBefore,s.ab,ab,block.tick);
        note(p.v.otherBefore,s.ba,ba,block.tick);
      }
      if (block.tick > from) {
        p.segments.push(s);
        p.ab ??= ledger();
        p.ba ??= ledger();
      }
    }
  }
  function record(tick,a,b,kind,amount) {
    const p = pairs.get(key(a,b)), d = a < b ? p.ab : p.ba;
    // Birth itself is excluded. The first held tick counts toward the
    // encounter window. The duration sensitivity ends at the block boundary.
    if (tick <= p.v.born+BLOCK) add(d.atBirth[kind],tick,amount,p.first);
    if (tick < p.first+BLOCK) add(d.meeting[kind],tick,amount,p.first);
    if (tick <= p.end) add(d.initial[kind],tick,amount,p.first);
    add(d.extension[kind],tick,amount,p.first);
  }
  function observe({flows,payments}) {
    for (const [t,a,,b,,f] of flows) record(t,f>0?a:b,f>0?b:a,'energy',Math.abs(f));
    for (const [t,a,,b,,cost] of payments) record(t,a,b,'wash',cost);
  }
  return {from,end:blocks.at(-1).tick,people,pairs,observe};
}

function activity(rows,window,side='ab') {
  const result = {n:rows.length};
  for (const kind of roles) {
    const read = p => p[side][window][kind];
    result[kind] = {
      open:count(rows,p => read(p).start > 0),
      any:count(rows,p => read(p).n > 0),
      repeat:count(rows,p => read(p).n > 1),
      renewed:count(rows,p => forcedGap(p.segments,read(p).first,read(p).last)),
      paidTicks:sum(rows,p => read(p).n),
      amount:sum(rows,p => read(p).amount),
    };
  }
  return result;
}

function opportunity(rows,window='meeting') {
  const roots = Object.groupBy(rows,p => p.u.root);
  const regions = Object.groupBy(rows,p => p.reg);
  const largest = g => Object.entries(g).map(([k,v]) => [k,v.length]).sort((a,b) => b[1]-a[1])[0] ?? null;
  return {
    n:rows.length,adults:unique(rows,p => p.a),young:unique(rows,p => p.b),
    roots:Object.keys(roots).length,largestRoot:largest(roots),largestRegion:largest(regions),
    forward:activity(rows,window),reverse:activity(rows,window,'ba'),
  };
}

function admissions({people,pairs,from,end}) {
  const all = people.filter(p => p.born > from);
  const complete = all.filter(p => p.born+BLOCK <= end);
  function summarize(rows) {
    function withParent(which) {
      const present = rows.filter(b => b[which]!=null);
      const met = present.map(b => pairs.get(key(b[which],b.id))).filter(p => p && p.first <= p.v.born+BLOCK);
      return {possible:present.length,forward:activity(met,'atBirth'),reverse:activity(met,'atBirth','ba')};
    }
    return {n:rows.length,metAnyone:count(rows,p => p.firstAny <= p.born+BLOCK),
      metEither:count(rows,p => p.parentGrips.some(x => x.first <= p.born+BLOCK)),
      bearer:withParent('parent'),pollen:withParent('donor')};
  }
  return {total:all.length,partial:all.length-complete.length,complete:summarize(complete),
    byOrigin:describe(Object.groupBy(complete,p => p.origin),summarize)};
}

const similar = (x,y) => Math.max(x,y) <= 2*Math.min(x,y);
const sizeGap = (p,q) => Math.abs(Math.log2(p.anatomy/q.anatomy));
const stratum = p => p.end+'@'+p.reg;

function distance(x,y,exposure) {
  const left = Math.abs(x.u.born-y.u.born), right = Math.abs(x.v.born-y.v.born);
  if (Math.max(left,right) > BLOCK || !similar(x.u.anatomy,y.u.anatomy) ||
      !similar(x.v.anatomy,y.v.anatomy)) return Infinity;
  const a = x.initial, b = y.initial;
  if (exposure && (!similar(a.ticks,b.ticks) || !similar(a.contacts,b.contacts) ||
      !!a.eligible !== !!b.eligible)) return Infinity;
  return (left+right+Math.abs(x.first-y.first))/BLOCK + sizeGap(x.u,y.u) + sizeGap(x.v,y.v);
}

// Chronological greedy matching. No reuse within a contrast. Only the
// exposure sensitivity conditions on post-contact duration and surfaces.
export function matchGrips(cases,others,{sameAdult=false,balanced=false,exposure=false}={}) {
  const pool = Object.groupBy(others,stratum);
  const used = new Set(), roots = new Set(), result = [];
  for (const x of [...cases].sort(order)) {
    if (!x.reg || used.has(x.a) || used.has(x.b) || (balanced && roots.has(x.u.root))) continue;
    let best = Infinity, pick;
    for (const y of pool[stratum(x)] ?? []) {
      if (used.has(y.a) || used.has(y.b) || x.a === y.b || x.b === y.a || x.b === y.b ||
          sameAdult !== (x.a === y.a)) continue;
      const score = distance(x,y,exposure);
      if (score < best || (pick && score === best && (y.a < pick.a || (y.a === pick.a && y.b < pick.b)))) {
        pick = y;
        best = score;
      }
    }
    if (!pick) continue;
    for (const id of [x.a,x.b,pick.a,pick.b]) used.add(id);
    roots.add(x.u.root);
    result.push([x,pick]);
  }
  return result;
}

function contrast(pairs,window) {
  function report(i) {
    const rows = pairs.map(pair => pair[i]);
    const group = opportunity(rows,window);
    if (window === 'initial') {
      const held = sum(rows,p => p.initial.ticks);
      Object.assign(group,{held,sites:sum(rows,p => p.initial.contacts),bothCleaning:sum(rows,p => p.initial.eligible)});
      for (const k of roles) group.forward[k].per100 = held ? group.forward[k].paidTicks*100/held : null;
    }
    return group;
  }
  const discordant = {};
  for (const k of roles) {
    discordant[k] = {};
    for (const field of ['start','n']) {
      const paid = p => p.ab[window][k][field] > 0;
      discordant[k][field] = [count(pairs,([a,b]) => paid(a)&&!paid(b)),count(pairs,([a,b]) => !paid(a)&&paid(b))];
    }
  }
  return {family:report(0),control:report(1),discordant};
}

function comparison(cases,others,options={}) {
  const pairs = matchGrips(cases,others,options), window = options.exposure ? 'initial' : 'meeting';
  const ids = pairs.map(row => row.map(p => [p.a,p.b,p.first]));
  const result = {eligible:cases.length,matched:pairs.length,...contrast(pairs,window)};
  if (options.exposure) result.bothClean = contrast(pairs.filter(([p]) => p.initial.eligible>0),window);
  return {...result,ids};
}

function acrossChildren(cases) {
  const groups = Object.values(Object.groupBy(cases,p => p.a));
  const multiple = groups.filter(g => g.length >= 2);
  const report = {parents:groups.length,multiple:multiple.length};
  for (const k of roles) {
    const paid = g => g.filter(p => p.ab.meeting[k].n > 0);
    const repeated = multiple.filter(g => paid(g).length >= 2);
    report[k] = {any:count(groups,g => paid(g).length),amongMultiple:count(multiple,g => paid(g).length),
      repeated:repeated.length,roots:unique(repeated,g => g[0].u.root),
      examples:repeated.slice(0,4).map(g => paid(g).map(p => [p.a,p.b,p.first,p.ab.meeting[k].first]))};
  }
  return report;
}

// Within each family, compare children that received earlier service to
// those that did not. A child with two parents contributes at most once.
function siblings(contacts,k) {
  const statuses = {recipient:[],outbound:[],both:[],neither:[]};
  const groups = new Map();
  for (const r of contacts) {
    const received = r.prior.filter(p => p.early[k] < r.next.first)
      .sort((p,q) => p.early[k]-q.early[k] || order(p,q));
    const gave = r.prior.some(p => p.reverse[k] < r.next.first);
    const label = received.length ? (gave?'both':'recipient') : (gave?'outbound':'neither');
    const pays = r.next[r.side].meeting[k].n > 0;
    statuses[label].push(pays);
    const parent = (received[0] ?? r.prior[0]).a;
    if (!groups.has(parent)) groups.set(parent,{parent,paid:[],other:[]});
    groups.get(parent)[received.length?'paid':'other'].push({id:r.person.id,pays});
  }
  const families = [...groups.values()].filter(g => g.paid.length && g.other.length);
  const rate = rows => count(rows,r => r.pays)/rows.length;
  const equal = key => families.length ? sum(families,g => rate(g[key]))/families.length : null;
  return {direction:describe(statuses,x => ({n:x.length,sent:count(x,v => v)})),
    pairedFamilies:families.length,paidMean:equal('paid'),otherMean:equal('other'),families};
}

function handoffs(contacts,k,third) {
  const exposed = r => r.prior.find(p => p.early[k] < r.next.first);
  const sends = r => r.next[r.side].meeting[k];
  const gets = r => r.next[r.side==='ab'?'ba':'ab'].meeting[k];
  function group(rows) {
    const pay = rows.filter(r => sends(r).n);
    return {n:rows.length,sent:pay.length,atOpening:count(rows,r => sends(r).start > 0),
      repeat:count(pay,r => sends(r).n > 1),received:count(rows,r => gets(r).n > 0),
      countRoots:unique(pay,r => r.person.root),
      examples:pay.slice(0,6).map(r => {
        const prev = exposed(r) ?? r.prior[0];
        return {ids:[prev.a,r.person.id,r.side==='ab'?r.next.b:r.next.a],previous:prev.route,
          priorFirst:prev.first,priorPaidBy:exposed(r)?.early[k] ?? null,
          nextRelation:third?'other':r.next.route,nextFirst:r.next.first,
          ...(third?{}:{nextChildOrigin:r.next.v.origin}),...sends(r)};
      })};
  }
  const yes = contacts.filter(exposed), no = contacts.filter(r => !exposed(r));
  function prior(rows) {
    const before = r => Math.min(...r.person.parentGrips.map(p => p.first));
    return {n:rows.length,earlierThirdParty:count(rows,r => r.person.otherBefore[k] < before(r)),
      earlierChild:count(rows,r => r.person.childBefore[k] < before(r))};
  }
  // The primary exposure is an earlier *completed block*. Flag exact
  // intervening receipts and remove these ambiguous negatives for siblings.
  const already = no.filter(r => r.person.parentGrips.some(p => {
    const t = p.ab?.extension[k].first;
    return t > 0 && t < r.next.first;
  }));
  const ambiguous = new Set(already);
  return {receivedEarlier:group(yes),noPriorReceipt:group(no),
    exploratory:{siblings:siblings(contacts.filter(r => !ambiguous.has(r)),k),
      beforeAnyParentGrip:{allPrior:prior(yes),repeaters:prior(yes.filter(r => sends(r).n)),
        allUnexposed:prior(no),sendersNo:prior(no.filter(r => sends(r).n))},
      sameBlockEarlierReceipt:group(already)},
    byEarlierRoute:describe(Object.groupBy(yes,r => exposed(r).route),group)};
}

// Earliest eligible handoff per middle animal B, chosen without knowing
// receipt or subsequent payment. B may be on either side of a non-kin grip.
function succession(eligible,third) {
  const byB = new Map();
  function consider(next,person,side) {
    if (byB.has(person.id)) return;
    const prior = person.parentGrips.filter(p => p.end < next.first).sort(order);
    if (prior.length) byB.set(person.id,{next,person,prior,side});
  }
  for (const p of eligible) {
    consider(p,p.u,'ab');
    if (third) consider(p,p.v,'ba');
  }
  const contacts = [...byB.values()];
  const out = {opportunities:contacts.length,roots:unique(contacts,r => r.person.root)};
  for (const k of roles) out[k] = handoffs(contacts,k,third);
  return out;
}

function stratumReport(cases,others) {
  return {all:opportunity(cases),
    byOrigin:describe(Object.groupBy(cases,p => p.v.origin),rows => opportunity(rows)),
    controls:comparison(cases,others),byRoot:comparison(cases,others,{balanced:true}),
    sameAdult:comparison(cases,others,{sameAdult:true}),
    exposure:comparison(cases,others,{exposure:true}),multipleChildren:acrossChildren(cases)};
}

export function gripCohort(book) {
  const {from,people,pairs,end} = book;
  const all = [...pairs.values()].sort(order);
  const held = all.filter(p => p.segments.length);
  const incident = held.filter(p => p.first > from);
  const mature = incident.filter(p => p.first+BLOCK-1 <= end);
  const cases = mature.filter(p => p.route);
  const peer = mature.filter(p => !p.route && !closeKin(p.u,p.v));
  const controls = peer.filter(p => p.u.born < p.v.born);
  const family = held.filter(p => p.route), repeat = {};
  for (const k of roles) {
    const examples = family.filter(p => {
      const c = p.ab.extension[k];
      return forcedGap(p.segments,c.first,c.last);
    });
    repeat[k] = examples.slice(0,6).map(p => ({ids:[p.a,p.b],route:p.route,firstGrip:p.first,...p.ab.extension[k]}));
  }
  return {from,to:end,admissions:admissions(book),
    coverage:{populationEver:people.length,everPairs:all.length,activePairs:held.length,
      activeParentPairs:family.length,priorParentPairs:count(family,p => p.first <= from),
      newPairs:incident.length,newParentPartial:count(incident,p => p.route && p.first+BLOCK-1 > end),
      fullNew:mature.length,fullParents:cases.length,controls:controls.length},
    extension:{all:opportunity(family,'extension'),old:opportunity(family.filter(p => p.first <= from),'extension'),
      firstAfter:opportunity(family.filter(p => p.first > from),'extension'),repeat},
    parent:stratumReport(cases.filter(p => p.route==='parent'),controls),
    donor:stratumReport(cases.filter(p => p.route==='donor'),controls),
    anyParentMultiple:acrossChildren(cases),parentToChild:succession(cases,false),thirdParty:succession(peer,true)};
}
