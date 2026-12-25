// A projected tip meets the exposed side of a span. Its two rounded caps
// already lie entirely inside the endpoint cells tested by considerSurface.
import { feedingActivity } from '../classes/dyeChemistry.mjs';
import { surfaceOpenness } from '../classes/claspGenes.mjs';
import { debitCell, linkTransport } from './circulation.mjs';
import { meal, layerWork } from '../classes/livingSurface.mjs';
import { addPressure } from '../classes/pressureBearing.mjs';
import { injectVenom } from '../classes/thornVenom.mjs';
import { linkRadius } from './linkTissue.mjs';
import { woundSpan } from './fracture.mjs';

// A ray of rounded centers meets the expanded strip one radius before its
// axis. Clip the projection to the finite link. x,y are fang coordinates
// in the target's continuous periodic image. Ties favor the endpoint cell,
// then the filter, then the lower body ID and spring index.
export function considerLinks(tooth, fang, other, x, y, candidates) {
  const { tip, ux, uy } = tooth;
  let limit = Math.min(tooth.first, tooth.length);
  if (!(limit >= 0) || !tip) return;
  const ex = x + limit*ux, ey = y + limit*uy;
  const left = Math.min(x,ex)-tip, right = Math.max(x,ex)+tip;
  const top = Math.min(y,ey)-tip, bottom = Math.max(y,ey)+tip;
  const count = candidates ? candidates.length : other.springs.length;
  for (let k = 0; k < count; k++) {
    const i = candidates ? candidates[k] : k;
    const edge = other.springs[i], { p1:a, p2:b } = edge;
    if (a === fang || b === fang || edge.detached || a.detached || b.detached) continue;
    const r = linkRadius(edge);
    if (Math.max(a.pos.x,b.pos.x) < left-r || Math.min(a.pos.x,b.pos.x) > right+r ||
        Math.max(a.pos.y,b.pos.y) < top-r || Math.min(a.pos.y,b.pos.y) > bottom+r) continue;
    const dx = b.pos.x-a.pos.x, dy = b.pos.y-a.pos.y;
    const ax = a.pos.x-x, ay = a.pos.y-y, d2 = dx*dx+dy*dy;
    if (!(d2 > 1e-14)) continue;
    const across = dx*uy-dy*ux, cross = dx*ay-dy*ax;
    const offset = (r+tip)*Math.sqrt(d2);
    // A tooth starting inside an overlapping strand cannot reach through
    // it. Nor does overlap alone provide a closing speed or cutting work.
    if (Math.abs(cross) <= offset) {
      const t = -(ax*dx+ay*dy)/d2;
      if (t > 0 && t < 1 && Math.max(ax*ux+ay*uy,(ax+dx)*ux+(ay+dy)*uy)>0) {
        tooth.item = null;
        tooth.first = -Infinity;
        return;
      }
      continue;
    }
    if (!across) continue;
    const first = (cross-Math.sign(across)*offset)/across;
    if (!(first >= 0 && first <= limit)) continue;
    const t = ((first*ux-ax)*dx+(first*uy-ay)*dy)/d2;
    if (t < 0 || t > 1) continue;
    const old = tooth.item;
    if (first === tooth.first && (!old.link || old.bodyRef.id < other.id ||
        (old.bodyRef.id === other.id && old.index <= i))) continue;
    tooth.first = limit = first;
    tooth.x = ax+t*dx;
    tooth.y = ay+t*dy;
    tooth.d2 = tooth.x*tooth.x+tooth.y*tooth.y;
    tooth.radius = r;
    // The load acts on the near surface, not the centerline. Its signed
    // offset supplies the missing torque when the tip slides sideways.
    tooth.item = { bodyRef:other, link:edge, index:i, a, b, fraction:t, bend:-Math.sign(across)*r };
  }
}

// A link carries tension and conducts reserves. It has no independent
// liquid stock to drain. Injury impairs both channels and can tear it free.
// A thorn discharges one finite bolus into the two ends, biased toward
// the nearer cell. The same work cannot both wear the coat and cut fibers.
export function strikeLink(tooth, body, fang, grid, load) {
  const { bodyRef:prey, link:edge, a, b, fraction:t } = tooth.item;
  const { targetLoad, fangLoad, nx, ny } = load;
  if (fangLoad > 0) addPressure(fang,fangLoad,nx,ny,true);
  if (targetLoad > 0) {
    addPressure(a,targetLoad*(1-t),-nx,-ny,true);
    addPressure(b,targetLoad*t,-nx,-ny,true);
  }
  const prior = edge.fray ?? 0, before = edge.coat ?? edge.armor ?? 0;
  const sharpness = (1-(fang.fouling ?? 0)) * (1-(fang.edgeWear ?? 0));
  const hardness = prey.surfaceGenes?.hardness ?? 0;
  const cost = layerWork(load.width,hardness);
  const work = edge.isRigid ? 0 : load.work * sharpness;
  if (before > 0 && work > 0) {
    edge.coat = Math.max(0,before-work/cost);
    if (hardness > 0) fang.fouling = Math.min(1,(fang.fouling ?? 0)+.65*(before-edge.coat)*hardness);
  }
  load.cutWork = Math.max(0,work-before*cost);
  if (load.cutWork > 0) {
    if (!grid.omitLinkCut?.(body,fang,prey,edge)) woundSpan(prey,edge,t,load,grid);
    if (tooth.thorn && fang.venomStock > 0) {
      const dose = Math.min(2*fang.venomStock*fang.radius*fang.radius,load.cutWork/load.width);
      injectVenom(body,fang,prey,a,dose*(1-t),grid);
      injectVenom(body,fang,prey,b,dose*t,grid);
    }
  }
  if (before > edge.coat || edge.fray > prior) {
    edge.cutAt = t;
    edge.cutTick = grid.surfaceTick ?? 0;
  }
  grid.observeLinkStrike?.(body,fang,prey,edge,tooth,load,before,prior);
}

// The same liquid that moves through a living span can leave through
// an exposed bite. Interpolate the local supply at the actual contact.
// Use opening continuity so the stroke that severs a span can still eat.
export function drawThroughLink(tooth,body,fang,grid,source,receiver,sap,fray) {
  const {bodyRef:prey,link:edge,a,b,fraction:t} = tooth.item;
  if (body === prey || tooth.thorn || (edge.coat ?? edge.armor ?? 0) > 0) return 0;
  fang.feedingContact = true;
  const left = (1-t) * (a.localReserve ?? source.share) * surfaceOpenness(a);
  const right = t * (b.localReserve ?? source.share) * surfaceOpenness(b);
  const available = left+right;
  if (!(available > 0)) return 0;
  const rate = Math.min(1,sap*(1-.3*(fang.shell ?? 0))) * feedingActivity(fang);
  // Use the seated fang's quarter-share rate at unit conductance. Even
  // the widest intact conduit cannot supply more than its two ends own.
  const flow = available * Math.min(1,.25 * linkTransport(edge) * (1-fray)) * rate;
  const donor = left >= right ? a : b;
  const before = body.creatureEnergy;
  const paid = meal(tooth,body,fang,grid,Math.min(flow,receiver.room,source.stock,
    prey.creatureEnergy,body.currentMaxEnergy-before),donor);
  if (!(paid > 0)) return 0;
  const fromLeft = paid * (left / available);
  debitCell(prey,a,source.share,fromLeft);
  debitCell(prey,b,source.share,paid-fromLeft);
  receiver.room -= paid;
  source.stock -= paid;
  const income = body.creatureEnergy-before;
  grid.observePartnerWound?.(body,prey,fang,donor,paid,income,false);
  return income;
}
