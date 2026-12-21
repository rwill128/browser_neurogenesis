import { tissueActivity } from '../classes/dyeChemistry.mjs';
import { addPressure } from '../classes/pressureBearing.mjs';
import { toothLoad } from './toothLoad.mjs';
import { DEPLOYED, filterMidpoint } from './filterShape.mjs';

// Anchor positions use the same continuous image as the animal's springs.
// The two straight halves can extend outside the body box at the bend.
export function filterSpan(body) {
  const web = body.filterWeb;
  if (!web || web.integrity < DEPLOYED || body.isUnstable) return;
  const a = body.massPoints[web.a], b = body.massPoints[web.b];
  if (!a || !b || a.detached || b.detached) return;
  if ((b.pos.x-a.pos.x)**2 + (b.pos.y-a.pos.y)**2 <= 1e-16) return;
  return filterMidpoint(a,b,web.bow,{bodyRef:body,a,b,web});
}

// Keep first contact with the rounded tip. A cell wins a tie. Competing
// strands at the exact same distance use the stable organism ID.
function record(tooth, span, first, x, y, fraction) {
  if (!(first >= 0 && first <= tooth.length)) return;
  if (first > tooth.first || (first === tooth.first &&
      (!tooth.item?.web || tooth.item.bodyRef.id <= span.bodyRef.id))) return;
  tooth.first = first;
  tooth.item = { ...span, fraction, bend:span.web.bow * (1-Math.abs(2*fraction-1)) };
  tooth.x = x;
  tooth.y = y;
  tooth.d2 = x*x + y*y;
  tooth.radius = 0;
}

// In fang-local coordinates, meet the infinite strip one tip radius
// before its centerline. Only the projection on the finite half counts.
function half(tooth, span, ax, ay, bx, by, offset) {
  const dx = bx-ax, dy = by-ay, d2 = dx*dx+dy*dy;
  const across = dx*tooth.uy - dy*tooth.ux;
  if (!across) return;
  const first = (dx*ay - dy*ax)/across - tooth.tip*Math.sqrt(d2)/Math.abs(across);
  if (first < 0 || first > tooth.length || first > tooth.first) return;
  const t = ((first*tooth.ux-ax)*dx + (first*tooth.uy-ay)*dy)/d2;
  if (t >= 0 && t <= 1) record(tooth, span, first, ax+dx*t, ay+dy*t, offset + t*.5);
}

export function considerFilter(tooth, span, x, y) {
  if (!tooth.tip) return;
  const { a, b } = span, mx = span.x-x, my = span.y-y;
  half(tooth,span,a.pos.x-x,a.pos.y-y,mx,my,0);
  half(tooth,span,mx,my,b.pos.x-x,b.pos.y-y,.5);
  // Round the exposed corner. The anchor caps are inside the mouths
  // and have already been visited by the ordinary tissue pass.
  const along = mx*tooth.ux + my*tooth.uy;
  const side = mx*tooth.uy - my*tooth.ux;
  if (along > 0 && Math.abs(side) <= tooth.tip)
    record(tooth,span,along-Math.sqrt(tooth.tip**2-side**2),mx,my,.5);
}

// Competing teeth see the same initial geometry, but only a thread
// that remains joined can carry another impulse. A snapped strand
// releases its food through the world, never directly to the attacker.
export function cutFilter(tooth, body, fang, grid, onTear) {
  const { web, bodyRef: prey, a, b, fraction } = tooth.item;
  if (web.integrity < DEPLOYED) return;
  const load = toothLoad(tooth,body,fang);
  if (!load) return;
  const { nx, ny, targetLoad, fangLoad } = load;
  if (fangLoad > 0) addPressure(fang,fangLoad,nx,ny,true);
  if (targetLoad > 0) {
    addPressure(a,targetLoad*(1-fraction),-nx,-ny,true);
    addPressure(b,targetLoad*fraction,-nx,-ny,true);
  }
  // Narrow teeth concentrate real mechanical work. A dense secretion
  // takes more work per unit width and leaves more debris on the tip.
  const before = web.integrity, mucus = prey.surfaceGenes.mucus;
  const price = load.width * (.0015 + .003*mucus);
  const removed = Math.min(before, tissueActivity(fang)*load.work/price);
  web.integrity -= removed;
  fang.fouling = Math.min(1,(fang.fouling ?? 0) + removed*mucus);
  grid.observeFilterCut?.(body,prey,fang,web,before,web.integrity,load);
  if (web.integrity < DEPLOYED) onTear?.(prey,web,body,fang);
  return load;
}
