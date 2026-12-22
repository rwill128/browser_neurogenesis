import { layerWork } from '../classes/livingSurface.mjs';
import { addPressure } from '../classes/pressureBearing.mjs';
import { add, rotation, toothLoad } from './toothLoad.mjs';

// The widest chord already inside the wound grows up to the equator.
export function caughtRadius({ head, depth }) {
  const h = Math.min(head, depth);
  return Math.sqrt(h*(2*head-h));
}

// The head must clear the shaft before it can catch. Adhesive tissue
// can also cling to a smooth neck.
function shoulder(hold) {
  return Math.max(0,caughtRadius(hold)-hold.shaft) + hold.shaft*hold.grip;
}

// Use the same point of tangency and support derivatives as the strike.
// Recompute contact velocity after any closing impulse. A round target
// with no supports has no spin variable to receive a tangential couple.
function peel(body, fang, prey, target, tooth, budget, flank, sign, load) {
  const { first, ux, uy, tip, x, y } = tooth;
  const side = (x*uy-y*ux)/(target.radius+tip);
  const normal = Math.sqrt(Math.max(0,1-side*side));
  const nx = ux*normal+uy*side, ny = uy*normal-ux*side;
  const rows = [];
  add(rows,fang,nx,ny,-ny,nx);
  add(rows,target,-nx,-ny,ny,-nx);
  if (!rotation(rows,body,fang,tooth,-first*side,first*normal+tip)) return;
  const spin = rotation(rows,prey,target,null,0,target.radius);
  let closing = 0, lateral = 0, kn = 0, kt = 0, cross = 0;
  for (const a of rows) if (a.im) {
    const p = a.p, dx = p.pos.x-p.prevPos.x, dy = p.pos.y-p.prevPos.y;
    closing += dx*a.nx + dy*a.ny;
    lateral += dx*a.tx + dy*a.ty;
    kn += a.im*(a.nx*a.nx + a.ny*a.ny);
    kt += a.im*(a.tx*a.tx + a.ty*a.ty);
    cross += a.im*(a.nx*a.tx + a.ny*a.ty);
  }

  // Resist withdrawal, then resist only slip farther up the loaded
  // flank. Sliding back toward the entry bearing can unload it freely.
  const jn = closing < 0 && kn > 0 ? closing/kn : 0;
  const slip = lateral-jn*cross;
  const jt = spin && kt > 0 && slip*sign < 0 ? flank*slip/kt : 0;
  const full = jn*(closing-.5*kn*jn) + jt*(slip-.5*kt*jt);
  if (!(full > 0 && Number.isFinite(full))) return;

  // Scaling both impulses by s dissipates s*linear - s²*(linear-full).
  // Stop at the first root if the wound gives before slip is arrested.
  const linear = jn*closing + jt*lateral;
  load.released = full >= budget;
  const scale = load.released
    ? 2*budget/(linear+Math.sqrt(Math.max(0,linear*linear-4*(linear-full)*budget))) : 1;
  load.work = scale*(linear-scale*(linear-full));
  load.normal = jn*scale;
  load.tangent = jt*scale;
  load.impulse = Math.hypot(jn,jt)*scale;
  for (const a of rows) if (a.im) {
    const p = a.p;
    const dx = a.im*scale*(jn*a.nx+jt*a.tx), dy = a.im*scale*(jn*a.ny+jt*a.ty);
    p.prevPos.x += dx;
    p.prevPos.y += dy;
    const amount = Math.hypot(dx,dy);
    if (amount > 0) addPressure(p,amount,-dx/amount,-dy/amount,true);
  }
}

export function loadBarb(body, fang, prey, target, tooth, hold, grid, span, retreat, angle, geometry) {
  const side = 2*tooth.length*Math.sin(.5*(angle-hold.angle));
  const slide = Math.abs(side), lip = shoulder(hold);
  const travel = Math.max(0,span-hold.span) + retreat + Math.max(0,slide-lip);
  const remaining = Math.min(hold.depth-travel,geometry);
  const load = { impulse:0, work:0, released:!(remaining > 0) };
  if (load.released) return load;

  const grip = 1-(1-hold.grip)*(1-(target.reactionArmor ?? 0));
  const strength = 2*tooth.tip*(.0025+.009*grip);
  const crossed = Math.min(Math.abs(tooth.ux*tooth.y-tooth.uy*tooth.x),lip);
  const support = layerWork(2*crossed,grip);
  const resistance = strength+support/hold.shaft;

  // A further thrust can drive the rounded point deeper, but only
  // within its actual overlap. Dissipate closing energy once with the
  // ordinary normal solver. No new strike, withdrawal or feeding credit.
  const room = geometry-hold.depth;
  if (room > 0 && !grid.omitBarbPress?.(body,fang,prey,target)) {
    const sink = toothLoad(tooth,body,fang,true,true);
    if (sink) {
      const inserted = Math.min(room,sink.normalWork/(strength+support/target.radius));
      const fraction = inserted/(hold.depth+inserted);
      hold.depth += inserted;
      hold.angle += fraction*(angle-hold.angle);
      hold.reach = Math.max(hold.reach,tooth.length+tooth.tip);
      hold.span = Math.min(hold.span+fraction*(span-hold.span),hold.reach+target.radius-hold.depth);
      if (sink.fangLoad > 0) addPressure(fang,sink.fangLoad,sink.nx,sink.ny,true);
      if (sink.targetLoad > 0) addPressure(target,sink.targetLoad,-sink.nx,-sink.ny,true);
      load.pushed = sink.normalWork;
    }
  }
  const flank = lip > 0 && !grid.omitBarbPeel?.(body,fang,prey,target) ? Math.min(1,slide/hold.shaft) : 0;
  peel(body,fang,prey,target,tooth,remaining*resistance,flank,Math.sign(side),load);
  hold.depth = Math.max(0,hold.depth-load.work/resistance);
  return load;
}
