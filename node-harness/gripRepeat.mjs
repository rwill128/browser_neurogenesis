// Call after the cohort reader has checked both boundaries and observed
// every transfer block. Earlier history has exact first wash ticks, even
// when the payment and a child's admission fall in the same block.
import assert from 'node:assert/strict';
import { BLOCK } from './gripCohort.mjs';

const direction = (a,b) => a+'/'+b;
const sortedPair = (a,b) => a<b ? direction(a,b) : direction(b,a);

function clock(child,tick) {
  assert(Number.isSafeInteger(child.release) && Number.isSafeInteger(child.fertilized) &&
    child.release<=child.fertilized && child.fertilized<=child.born, 'Missing or invalid seed timing');
  if (child.fertilized < tick) return 'before';
  if (child.fertilized === tick) return 'sameTick';
  return child.release <= tick ? 'earlierPollen' : 'laterPollen';
}

export function gripRepeat({from,end,people,pairs},blocks) {
  assert.equal(blocks.at(-1).tick,end);
  const firstWash = new Map();
  for (const {washes} of blocks) for (const w of washes) {
    const key = direction(w.payer,w.target);
    if (!firstWash.has(key)) firstWash.set(key,w.first);
  }

  // Share sets for single-parent births. A pollen ancestor can bridge two
  // superficially distinct lines even after many subsequent direct births.
  const roots = [], shared = new Map();
  for (const p of people) {
    const a = roots[p.parent], b = roots[p.donor];
    if (p.parent==null) roots[p.id] = new Set([p.id]);
    else roots[p.id] = !b || a===b ? a : new Set([...a,...b]);
    if (p.donor != null) {
      const key = sortedPair(p.parent,p.donor);
      if (!shared.has(key)) shared.set(key,[]);
      shared.get(key).push(p);
    }
  }

  // Both individuals must be replaced by their own immediate children.
  // The bearer defines the line. A donor is recorded but never substituted.
  function parents(x,y) {
    const a = x.parent, b = y.parent;
    if (a==null || b==null) return;
    const p = pairs.get(sortedPair(a,b));
    const before = Math.min(x.born,y.born);
    if (!p || p.first >= before) return;
    const wash = firstWash.get(direction(a,b));
    return {x:people[a],y:people[b],grip:p.first,wash:wash < before ? wash : null};
  }
  function event({x,y,grip,wash}) {
    // Follow the whole available history for a case study. A germination
    // after a wash can come from pollen and even a seed already in flight.
    const joint = (shared.get(sortedPair(x.id,y.id))??[]).map(child=>({
      id:child.id,parent:child.parent,donor:child.donor,release:child.release,
      fertilized:child.fertilized,born:child.born,relativeToWash:clock(child,wash),
    }));
    return {payer:x.id,target:y.id,born:[x.born,y.born],donors:[x.donor??null,y.donor??null],
      grip,wash,observedThrough:end,joint};
  }

  const report = {
    firstGrips:0,partial:0,excluded:{closeKin:0,sharedPrimary:0,sharedPollen:0,founder:0},
    offspringPairs:0,parentsMet:0,prior:{directions:0,paid:0},noPrior:{directions:0,paid:0},
    repeatingPairs:0,episodes:[],
    jointAdmissions:{before:0,sameTick:0,earlierPollen:0,laterPollen:0},
  };
  const skip = report.excluded;
  for (const p of pairs.values()) {
    if (p.first <= from) continue;
    if (p.first+BLOCK-1 > end) { report.partial++; continue; }
    report.firstGrips++;
    const {u,v} = p;
    if (u.family.some(id => v.family.includes(id))) { skip.closeKin++; continue; }
    if (u.root===v.root) { skip.sharedPrimary++; continue; }
    if (!roots[u.id].isDisjointFrom(roots[v.id])) { skip.sharedPollen++; continue; }
    if (u.parent==null || v.parent==null) { skip.founder++; continue; }
    report.offspringPairs++;
    // Compare equal windows across all eligible pairs. Each shared
    // offspring enters once, regardless of how many directions washed.
    for (const child of shared.get(sortedPair(u.id,v.id))??[]) {
      if (child.born<=p.first || child.born>p.first+BLOCK-1) continue;
      report.jointAdmissions[clock(child,p.first)]++;
    }
    const forward = parents(u,v);
    if (!forward) continue;
    report.parentsMet++;
    let repeated = false;
    for (const [x,y,d] of [[u,v,p.ab],[v,u,p.ba]]) {
      let prior = x===u ? forward : parents(x,y);
      const group = prior.wash ? report.prior : report.noPrior;
      group.directions++;
      const w = d.meeting.wash, first = firstWash.get(direction(x.id,y.id));
      assert.equal(w.first,first < p.first+BLOCK ? first : 0,'Missing or inconsistent wash trace');
      if (!w.n) continue;
      group.paid++;
      if (!prior.wash) continue;
      repeated = true;
      // Only the final pair has a common 600-tick measurement window.
      const chain = [{...event({x,y,grip:p.first,wash:w.first}),paidTicks:w.n,cost:w.amount}];
      while (prior?.wash) {
        chain.push(event(prior));
        prior = parents(prior.x,prior.y);
      }
      report.episodes.push(chain.reverse());
    }
    if (repeated) report.repeatingPairs++;
  }
  return report;
}
