import { hasIntactSpine } from '../full-sim/js/engine/segmentPlan.mjs';

// Inherited plans are fixed once admitted. A birth, including a mutation,
// supplies new blueprint arrays. Injury and growth change only living tissue.
const plans = new WeakMap();
export function planClass(body) {
  const points = body.blueprintPoints;
  if (!points?.length) return 'free';
  const plan = plans.get(points);
  if (plan && plan.links === body.blueprintSprings) return plan.kind;
  const kind = classify(body);
  plans.set(points, {links:body.blueprintSprings, kind});
  return kind;
}

function classify(body) {
  let hub = false, arms = 0, reflected = false;
  for (const p of body.blueprintPoints) {
    if (p.segmentSite) return hasIntactSpine(body) ? 'segmented' : 'free';
    const site = p.frameSite;
    if (site === 0) hub = true;
    // Only the base of an arm counts. Several surviving cells on a
    // single ray no longer constitute a repeated plan.
    if (!site || (Math.abs(site) & 15) !== 1) continue;
    arms |= 1 << (Math.abs(site) >> 4);
    if (site < 0) reflected = true;
  }
  if (!hub || !(arms & (arms-1))) return 'free';
  return reflected ? 'bilateral' : 'radial';
}
