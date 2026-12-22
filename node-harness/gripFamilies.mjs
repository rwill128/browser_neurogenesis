// Input is indexGrips after observation of every checked block, plus the
// same overlap episodes as --networks. Directions are gross, never netted.
import assert from 'node:assert/strict';
import { BLOCK } from './gripCohort.mjs';

const FOLLOW_UP = 3000;
const formed = p => p.donor == null ? p.born : p.fertilized;
const route = e => [e.x,e.id,e.y]; // source, middle, recipient
const byLength = (a,b) => b.ticks-a.ticks || a.first-b.first;
const count = (rows,predicate) => rows.filter(predicate).length;
const unique = (rows,key) => new Set(rows.map(key)).size;
const roles = ['source','middle','recipient','cleaner','fork'];
const sample = e => ({ids:route(e),first:e.first,last:e.last,
  incoming:e.left.gross,outgoing:e.right.gross,upstreamWashTicks:e.left.back.ticks});

// Count each directed triple once at its earliest qualifying run. The earlier
// generation can have gripped separately or even sent on each edge without
// the simultaneous route. Birth parents define replacement, pollen is separate.
function replacements({people,pairs},chains,min) {
  const first = new Map();
  for (const e of chains) {
    const key = route(e).join('/');
    if (!first.has(key) || first.get(key).first>e.first) first.set(key,e);
  }
  const result = {distinctParents:0,linked:0,flowed:0,observedParents:0,matched:[]};
  for (const e of first.values()) {
    const ids = route(e), children = ids.map(i=>people[i]), parents = children.map(p=>p.parent);
    if (parents.some(i=>i==null || ids.includes(i)) || new Set(parents).size!==3) continue;
    result.distinctParents++;
    const cutoff = Math.min(...children.map(formed));
    const links = parents.slice(0,2).map((a,i)=>{
      const b = parents[i+1], pair = pairs.get(Math.min(a,b)+'/'+Math.max(a,b));
      const t = (a<b ? pair?.ab : pair?.ba)?.extension.energy.first;
      return {held:pair?.first<cutoff,paid:t>0 && t<cutoff};
    });
    if (links.every(p=>p.held)) result.linked++;
    if (links.every(p=>p.paid)) result.flowed++;
    const before = first.get(parents.join('/'));
    if (!before) continue;
    result.observedParents++;
    const qualified = before.first+min-1;
    if (qualified<cutoff) result.matched.push({prior:sample(before),later:sample(e),
      earlyPollen:children.some(p=>p.donor!=null && p.release<=qualified)});
  }
  return result;
}

// No requirement that the parent or the child survive to a checkpoint.
// Primary ancestry, admission region and period are only coarse controls.
// Restricting to two transfer partners additionally conditions on later events.
function follow(people,cohort,first,partners,kids) {
  const two = p => partners[p.id][1]<=p.born+FOLLOW_UP;
  const reproduced = p => kids[p.id].some(c=>c.born<=p.born+FOLLOW_UP);
  const result = {};
  for (const role of roles) {
    const prior = p => first[p.parent][role]<formed(p);
    const active = p => first[p.id][role]<=p.born+FOLLOW_UP;
    const column = g => ({n:g.length,repeat:count(g,active),two:count(g,two),newParents:count(g,reproduced),
      repeatWithOffspring:count(g,c=>reproduced(c) && active(c)),roots:unique(g,c=>people[c.id].root)});
    const strata = new Map();
    for (const c of cohort) {
      if (!Number.isSafeInteger(c.region) || c.region<0) continue;
      const key = [c.root,c.region,Math.ceil(c.born/BLOCK),c.donor!=null].join('/');
      if (!strata.has(key)) strata.set(key,[[],[]]);
      strata.get(key)[Number(prior(c))].push(c);
    }
    function compare(restrict,matchSize=false) {
      const used = [];
      for (const g of strata.values()) {
        const [a,b]=g.map(group=>group.filter(restrict));
        if (!a.length || !b.length) continue;
        if (!matchSize) used.push([a,b]);
        else {
          // The admission record carries inherited cell count, including
          // unbuilt tissue. It says nothing about actual adult size.
          for (const n of new Set(b.map(p=>p.anatomy))) {
            const controls=a.filter(p=>p.anatomy===n);
            if(controls.length)used.push([controls,b.filter(p=>p.anatomy===n)]);
          }
        }
      }
      return {strata:used.length,exposed:column(used.flatMap(g=>g[1])),others:column(used.flatMap(g=>g[0])),
        expected:used.reduce((s,[a,b])=>s+b.length*count(a,c=>active(c))/a.length,0)};
    }
    result[role] = {exposed:column(cohort.filter(prior)),others:column(cohort.filter(c=>!prior(c))),
      stratified:compare(()=>true),twoPartners:compare(two),sameSize:compare(two,true)};
    // A more restrictive opportunity check for cleaning. Both groups
    // really did receive from one body while supplying a different one.
    // The archive cannot tell whether every contacted surface was dirty.
    if (role==='cleaner') {
      const middle=p=>first[p.id].middle<=p.born+FOLLOW_UP;
      result[role].inChain=compare(middle);
      result[role].inChainSameSize=compare(middle,true);
    }
  }
  return result;
}

function relatives(book,focus,chains,kids,partners,first,cohort) {
  const {people,end} = book;
  const run = chains.filter(e=>route(e).every((x,i)=>x===focus[i])).sort(byLength)[0];
  assert(run,'No 60-tick chain in that direction in the observed interval');
  const {root,region} = people[focus[0]];
  function birth(p) {
    const phase = p.born<run.first ? 'existing' : formed(p)<run.first ? 'conceivedBefore'
      : p.donor!=null && p.release<run.first ? 'pollenBefore' : formed(p)<=run.last ? 'during' : 'later';
    return {id:p.id,born:p.born,parent:p.parent,donor:p.donor,release:p.release,fertilized:p.fertilized,phase};
  }
  const subject = p => ({...birth(p),observation:end-p.born,partners:partners[p.id].length,
    roles:first[p.id],offspring:kids[p.id].map(birth)});
  const children = new Set(focus.flatMap(i=>kids[i]));
  const family = focus.map(i=>({self:subject(people[i]),children:kids[i].map(subject)}));
  function summary(filter) {
    const g = cohort.filter(filter);
    return {n:g.length,admitted:count(g,p=>kids[p.id].some(c=>c.born<=p.born+FOLLOW_UP)),
      two:count(g,p=>partners[p.id][1]<=p.born+FOLLOW_UP),middle:count(g,p=>first[p.id].middle<=p.born+FOLLOW_UP)};
  }
  return {reference:sample(run),root,region,family,births:{family:summary(c=>children.has(c)),
    samePrimary:summary(c=>!children.has(c) && c.root===root),sameRegion:summary(c=>!children.has(c) && c.region===region),
    others:summary(c=>!children.has(c))},
    events:chains.filter(e=>route(e).some(i=>focus.includes(i) || children.has(people[i]))).map(sample)};
}

export function gripFamilies(book,episodes,focus) {
  const {from,end,people,pairs} = book;
  const roots = [], kids = people.map(()=>[]), partners = people.map(()=>[]);
  for (const {id,parent,donor} of people) {
    roots[id] = parent==null ? new Set([id]) : donor==null ? roots[parent] : new Set([...roots[parent],...roots[donor]]);
    if (parent!=null) kids[parent].push(people[id]);
    if (donor!=null) kids[donor].push(people[id]);
  }
  for (const p of pairs.values()) if (p.ab) {
    const t = Math.min(p.ab.extension.energy.first || Infinity,p.ba.extension.energy.first || Infinity);
    if (t<Infinity) { partners[p.a].push(t); partners[p.b].push(t); }
  }
  for (const ticks of partners) ticks.sort((a,b)=>a-b);
  const eligible = people.filter(p=>p.parent!=null && formed(p)>from);
  const cohort = eligible.filter(p=>p.born+FOLLOW_UP<=end);
  function report(min,selection) {
    const chains = [], first = people.map(()=>({}));
    for (const e of episodes) {
      if (e.ticks<min) continue;
      // Role starts on the qualifying tick. Washing the source may occur later.
      const t = e.first+min-1;
      function add(id,k,when=t) { first[id][k]=Math.min(first[id][k]??Infinity,when); }
      if (e.kind==='fork') { add(e.id,'fork'); continue; }
      chains.push(e);
      add(e.x,'source'); add(e.id,'middle'); add(e.y,'recipient');
      if (e.left.back.ticks) add(e.id,'cleaner',Math.max(t,e.left.back.first));
    }
    const describe = a => ({runs:a.length,triples:unique(a,e=>route(e).join('/')),middles:unique(a,e=>e.id),
      primaryRoots:unique(a,e=>people[e.id].root),
      singleRoot:count(a,e=>new Set(route(e).flatMap(i=>[...roots[i]])).size===1),
      disjoint:count(a,e=>roots[e.x].isDisjointFrom(roots[e.id]) && roots[e.id].isDisjointFrom(roots[e.y]) &&
        roots[e.x].isDisjointFrom(roots[e.y])),
      washedUpstream:count(a,e=>e.left.back.ticks>0),top:[...a].sort(byLength).slice(0,3).map(sample)});
    const direct = chains.filter(e=>people[e.id].parent===e.x);
    const categories = {all:describe(chains),fromParent:describe(direct),
      fromPollen:describe(chains.filter(e=>people[e.id].donor===e.x)),
      sibling:describe(direct.filter(e=>people[e.x].parent!=null && people[e.x].parent===people[e.y].parent)),
      grandchild:describe(direct.filter(e=>people[e.y].parent===e.id)),
      upstreamChild:describe(chains.filter(e=>people[e.x].parent===e.id))};
    return {min,from,end,categories,...replacements(book,chains,min),
      followUp:FOLLOW_UP,cohort:cohort.length,partial:eligible.length-cohort.length,
      repeated:follow(people,cohort,first,partners,kids),
      ...(selection && {focal:relatives(book,selection,chains,kids,partners,first,cohort)})};
  }
  return {sustained:report(60,focus),all:report(1)};
}
