import { frameSite } from '../full-sim/js/engine/embryonicStroke.mjs';
import { makeShapeReader } from './displayGeometry.mjs';

// Surviving cells can change index after shedding. A bud's material
// address can mention its supports, but cannot match an entire frame key.
export function armSite(plan, p, i) {
  if (p.detached) return;
  if (!plan) return p.frameSite; // Display geometry already matched at capture.
  const key = p.policyOrigin;
  if (!key) return;
  if (plan[i]?.policyLocus === key) return plan[i].frameSite;
  if (key.startsWith('locus/')) {
    for (const q of plan) if (q.policyLocus === key) return q.frameSite;
  }
}

// Only the finder and the selected animal need these measurements. The
// recording reader borrows one shape, so a search never wakes a whole frame.
const read = makeShapeReader();
const slots = new Int32Array(9 * 16);

function linked(springs, a, b) {
  for (const s of springs)
    if ((s.p1 === a && s.p2 === b) || (s.p1 === b && s.p2 === a)) return true;
  return false;
}

function measure(body, detail) {
  const shape = read(body), points = shape.massPoints;
  if (!points?.length) return 0;
  let tissue = 0, rays = 0, reflected = 0;
  for (let i = 0; i < points.length; i++) {
    const site = armSite(shape.blueprintPoints, points[i], i);
    if (site === undefined) continue;
    if (!frameSite(site)) return 0;
    const key = Math.abs(site), bit = 1 << (key >> 4);
    if (!rays) slots.fill(-1);
    if (slots[key] >= 0 || ((rays & bit) && !!(reflected & bit) !== (site < 0))) return 0;
    slots[key] = i;
    rays |= bit;
    if (site < 0) reflected |= bit;
    if (key) tissue++;
  }
  if (detail) detail.surviving = tissue;
  if (!rays || slots[0] < 0 || !shape.springs?.length) return 0;

  // Require the two inner links of the same ray. Extra branches at a
  // fork count as tissue, never as independent arms. A brace between
  // neighboring rays cannot substitute for a missing link to the hub.
  const hub = points[slots[0]];
  let linkedRays = 0, arms = 0, cos = 0, sin = 0, shortest = Infinity, longest = 0;
  for (let ray = 1; ray <= 8; ray++) {
    const bit = 1 << ray;
    if (!(rays & bit)) continue;
    const a = points[slots[ray * 16 + 1]], b = points[slots[ray * 16 + 2]];
    if (!a || !b || !linked(shape.springs, hub, a) || !linked(shape.springs, a, b)) continue;
    // Match the display's Float32 coordinates even when reading the local
    // simulation. A body occupies one contiguous image across a seam.
    const x = Math.fround(a.pos.x), y = Math.fround(a.pos.y);
    const ux = x - Math.fround(hub.pos.x), uy = y - Math.fround(hub.pos.y);
    const vx = Math.fround(b.pos.x) - x, vy = Math.fround(b.pos.y) - y;
    const d = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
    if (!(d > 0)) continue;
    const reach = (ux + vx) ** 2 + (uy + vy) ** 2;
    shortest = Math.min(shortest, reach);
    longest = Math.max(longest, reach);
    cos += (ux * vx + uy * vy) / d;
    sin += (ux * vy - uy * vx) / d * (reflected & bit ? -1 : 1);
    linkedRays |= bit;
    arms++;
  }
  if (detail) detail.linked = arms;
  if (arms < 2 || (reflected && (!(linkedRays & reflected) || !(linkedRays & ~reflected)))) return 0;

  // Order examples by inner extension, matching turns (undo reflection),
  // comparable reach and the number of linked arms. No shape threshold.
  const extension = (1 + cos / arms) / 2;
  const agreement = Math.sqrt(cos * cos + sin * sin) / arms;
  const balance = longest > 0 ? Math.sqrt(shortest / longest) : 0;
  const rank = 1 + Math.round(100 * (extension + agreement + balance) + 8 * arms);
  return reflected ? -rank : rank;
}

export function armRank(body, filter) {
  const rank = measure(body);
  return Math.max(0, filter === 'mirroredArms' ? -rank : rank);
}

export function inspectArms(body) {
  let total = 0, arms = 0, seen = 0, reflected = false;
  for (const p of body.blueprintPoints) {
    const site = p.frameSite;
    if (!site || !frameSite(site)) continue;
    const bit = 1 << (Math.abs(site) >> 4);
    if (!(seen & bit)) arms++;
    seen |= bit;
    if (site < 0) reflected = true;
    total++;
  }
  if (!total) return;
  const detail = { total, arms, reflected, surviving: 0, linked: 0 };
  measure(body, detail);
  return detail;
}

export function armCaption(detail, alive) {
  if (!detail) return '';
  const { total, arms, reflected, surviving, linked } = detail;
  if (![total, arms, surviving, linked].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !arms || arms > 8 || arms > total || surviving > total || linked > arms || 2 * linked > surviving) return '';
  const title = arms === 1 ? 'One arm in the plan' :
    (reflected ? 'Mirror pattern' : 'Rotational pattern') + ' · ' + arms + ' arms in the plan';
  return `<div class="branch-measure"><strong>${title}</strong>
    <small>${alive ? 'Now' : 'Last seen'} · ${surviving} of ${total} original arm cells · ${linked} ${linked === 1 ? 'arm' : 'arms'} with both inner links</small></div>`;
}
