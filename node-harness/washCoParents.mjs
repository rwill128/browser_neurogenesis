// Input: a complete washExposure history. Classify admitted joint children
// even if they were conceived or born before the pair had paid both ways.
const WINDOW = 3000;
const timing = (t, at) => t < at ? 'before' : t > at ? 'after' : 'sameTick';
const order = {before:0, sameTick:1, after:2};
const outcome = c => c.within === true ? 0 : c.within === false ? 1 : 2;

function summarize(rows) {
  const complete = rows.filter(c=>c.complete);
  return {
    pairs:new Set(rows.map(c=>c.pair)).size, children:rows.length,
    reproduced:rows.filter(c=>c.firstGrandchild).length,
    complete:complete.length, succeeded:complete.filter(c=>c.within).length,
    earlySuccess:rows.filter(c=>!c.complete && c.within).length,
    unresolved:rows.filter(c=>c.within===null).length,
  };
}

export function washCoParents({seed,tick,pairs,roster}) {
  const two = new Map(pairs.filter(p=>p.directions===2).map(p=>[p.name,p.firstTwoWay]));
  const children = [];
  for(const {id,parents,release,fertilized,born,children:next} of roster) {
    if(parents.length!==2)continue;
    const [parent,donor] = parents;
    const pair = parent<donor ? parent+'/'+donor : donor+'/'+parent;
    if(!two.has(pair))continue;
    const firstTwoWay = two.get(pair);
    // Either route, including a single-parent birth or acting as pollen donor.
    let firstGrandchild = null;
    for(const other of next) {
      const c = roster[other];
      if(!firstGrandchild || c.born<firstGrandchild.born ||
          (c.born===firstGrandchild.born && c.id<firstGrandchild.id))
        firstGrandchild = {id:c.id,born:c.born,parents:[...c.parents]};
    }
    const complete = tick>=born+WINDOW;
    const within = firstGrandchild ? firstGrandchild.born<=born+WINDOW : complete ? false : null;
    children.push({pair,id,parent,donor,firstTwoWay,release,fertilized,born,
      fertilization:timing(fertilized,firstTwoWay), pollen:timing(release,firstTwoWay),
      admission:timing(born,firstTwoWay), firstGrandchild,complete,within});
  }
  children.sort((a,b)=>order[a.fertilization]-order[b.fertilization] ||
    order[a.pollen]-order[b.pollen] || outcome(a)-outcome(b) ||
    (a.fertilized-a.firstTwoWay)-(b.fertilized-b.firstTwoWay) || a.id-b.id);
  // Nested subsets, never sum their pair counts. A pair can produce several
  // offspring, alternate pollen donors, and cross timing boundaries.
  return {seed,tick,window:WINDOW,twoWayPairs:two.size,
    all:summarize(children), bornAfter:summarize(children.filter(c=>c.admission==='after')),
    fertilizedAfter:summarize(children.filter(c=>c.fertilization==='after')),
    releasedAfter:summarize(children.filter(c=>c.pollen==='after')), children};
}
