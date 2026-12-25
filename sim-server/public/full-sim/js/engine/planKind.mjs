import { hasIntactSpine } from './segmentPlan.mjs';

export const PLAN_KINDS = Object.freeze(['segmented','radial','bilateral','free']);

// Use the same definition at birth and at census. A developing or injured
// body may look quite different from the blueprint it passes to offspring.
export function classifyPlan(body) {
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
