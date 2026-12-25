import { classifyPlan } from '../full-sim/js/engine/planKind.mjs';

// Inherited plans are fixed once admitted. A birth, including a mutation,
// supplies new blueprint arrays. Injury and growth change only living tissue.
const plans = new WeakMap();
export function planClass(body) {
  const points = body.blueprintPoints;
  if (!points?.length) return 'free';
  const plan = plans.get(points);
  if (plan && plan.links === body.blueprintSprings) return plan.kind;
  const kind = classifyPlan(body);
  plans.set(points, {links:body.blueprintSprings, kind});
  return kind;
}
