import { NodeType } from '../classes/constants.js';
import { toothReach } from '../classes/livingSurface.mjs';
import { addPressure } from '../classes/pressureBearing.mjs';
import { stick } from './clasps.mjs';
import { rootSupport } from './fangMechanics.mjs';
import { woundJoint } from './fracture.mjs';
import { loadBarb } from './barb.mjs';

export const EMBEDDING_RULES = 170;
export const BARB_RULES = 172;
const MAX_DEPTH = .9;
const angleTo = (tooth,x,y) => Math.atan2(tooth.ux*y-tooth.uy*x, tooth.ux*x+tooth.uy*y);
const cover = (tooth,target,x,y) => target.radius + tooth.tip -
  Math.hypot(x-tooth.ux*tooth.length, y-tooth.uy*tooth.length);

// An exposed shaft can become wedged only after the rounded tip has
// passed through the coating. Sliding over the surface may scrape it
// clean but does not push the point in. A trapped tooth cannot strike
// again until it comes free. From R178 it can feed through that wound.
export function embedTooth(body, fang, prey, target, tooth, load, grid, rules) {
  if (body === prey || fang.nodeType !== NodeType.PREDATOR || fang.thorn || tooth?.thorn ||
      fang.detached || target.detached ||
      !(tooth?.tip > 0 && tooth.first >= 0 && tooth.length > tooth.first &&
        load?.cutWork > 0 && load.width > 0 && load.normalWork > 0 && load.work >= load.normalWork)) return null;
  const { x, y } = tooth, radius = Math.min(fang.radius, target.radius);
  const axial = load.cutWork * (load.normalWork/load.work) * load.normal;
  const sunk = Math.min(MAX_DEPTH*radius, cover(tooth,target,x,y));
  const depth = sunk * -Math.expm1(-axial/(.001*load.width));
  if (!(depth > .1*radius) || grid.omitEmbedding?.(body,fang,prey,target)) return null;

  // A stiff rim can catch the shaft even after the center of its patch
  // has been pierced. Adhesive tissue can also hold an unarmored wound.
  const shell = Math.max(load.patch?.before ?? 0, target.shell ?? 0);
  const rim = (prey.surfaceGenes?.hardness ?? 0) * Math.sqrt(shell);
  const grip = 1 - (1-rim)*(1-stick(target,fang));
  const hold = { span:Math.hypot(x,y), angle:angleTo(tooth,x,y), depth,
    reach:tooth.length+tooth.tip, grip };
  if (rules >= BARB_RULES) {
    // toothAxis widens the head above a minimum 0.2r shank. Keep the
    // dimensions at entry so subsequent growth cannot widen the wound.
    hold.shaft = .2*fang.radius;
    hold.head = tooth.tip;
  }
  return hold;
}

// A growing point's radius can be larger than it was at penetration.
// Check the tighter two-body bounds once both cells have been resolved.
export function validEmbedding(hold, fang, target, rules) {
  if (!hold || !fang || fang.nodeType !== NodeType.PREDATOR || fang.thorn || fang.detached) return false;
  const { shaft, head } = hold;
  if (shaft !== undefined || head !== undefined) {
    if (rules < BARB_RULES || !(Number.isFinite(shaft) && shaft > 1e-8 &&
        shaft <= .2*fang.radius+1e-9 && Number.isFinite(head) &&
        head >= shaft && head <= 3.9*shaft+1e-9)) return false;
  } else if (rules >= BARB_RULES) return false;
  const { span, angle, depth, reach, grip } = hold;
  return Number.isFinite(span) && span > 0 && Number.isFinite(angle) && Math.abs(angle) <= Math.PI/2 &&
    Number.isFinite(depth) && depth > 0 && depth <= MAX_DEPTH*fang.radius &&
    Number.isFinite(reach) && reach > 0 && reach <= toothReach(fang,rules)*fang.radius + 1e-9 &&
    Number.isFinite(grip) && grip >= 0 && grip <= 1 &&
    (!target || (target !== fang && !target.detached && depth <= MAX_DEPTH*target.radius &&
      span+depth <= reach+target.radius+1e-9));
}

// Consume only kinetic energy lost to the pull. Off-axis levering makes
// a thin stalk more compliant. A braced jaw moves less at the socket,
// leaving the far side to absorb more of the work. The two damage shares
// sum to the measured loss; neither produces another feeding receipt.
function wrench(body, fang, prey, target, tooth, nx, ny, work, grid) {
  const root = rootSupport(body,fang,nx,ny);
  const arm = tooth.length * (tooth.ux*ny-tooth.uy*nx) / fang.radius;
  const flex = root.axial + arm*arm*root.lateral;
  const other = rootSupport(prey,target,nx,ny).axial;
  const socket = work * flex/(flex+other);
  const width = 2*tooth.tip;
  // woundJoint selects a support facing -normal. During withdrawal
  // tension runs into the stalk behind each point, opposite its pull.
  // The fang is pulled toward +n and the target toward -n.
  woundJoint(body,fang,{nx,ny,width,cutWork:socket},grid);
  woundJoint(prey,target,{nx:-nx,ny:-ny,width,cutWork:work-socket},grid);
}

// dx,dy point from fang to prey in one common periodic image. The moving
// socket, not a world bearing, defines the entry angle. A rigid rotation
// of both animals preserves it. Extension, retraction and lateral motion
// can free the tip even when neither center has appreciable velocity.
export function pullEmbedded(body, fang, prey, target, dx, dy, tooth, hold, grid) {
  const span = Math.hypot(dx,dy);
  if (!tooth || fang.detached || target.detached || body === prey || !(span > 0)) return false;
  const retreat = Math.max(0,hold.reach-tooth.length-tooth.tip);
  if (hold.shaft && !grid.omitBarb?.(body,fang,prey,target)) {
    if (!(tooth.first >= 0 && tooth.first <= tooth.length)) return false;
    const geometry = Math.min(MAX_DEPTH*Math.min(fang.radius,target.radius),cover(tooth,target,dx,dy));
    const load = loadBarb(body,fang,prey,target,tooth,hold,grid,span,retreat,angleTo(tooth,dx,dy),geometry);
    if (load.work > 0) wrench(body,fang,prey,target,tooth,dx/span,dy/span,load.work,grid);
    const { released } = load;
    grid.observeEmbeddedPull?.(body,fang,prey,target,hold,load.impulse,load.work,released,load);
    return !released;
  }
  const bend = 2*tooth.length*Math.abs(Math.sin(.5*(angleTo(tooth,dx,dy)-hold.angle)));
  const travel = Math.max(0,span-hold.span) + retreat + bend;
  const remaining = Math.min(hold.depth-travel, cover(tooth,target,dx,dy));
  if (!(remaining > 0)) {
    grid.observeEmbeddedPull?.(body,fang,prey,target,hold,0,0,true);
    return false;
  }

  // Resist only separation. A central impulse conserves linear and
  // angular momentum and cannot propel stationary animals. The current
  // pose is untouched, including during a release at the work limit.
  const nx = dx/span, ny = dy/span;
  const a = fang.isFixed ? 0 : fang.invMass, b = target.isFixed ? 0 : target.invMass;
  const normalSpeed = p => (p.pos.x-p.prevPos.x)*nx + (p.pos.y-p.prevPos.y)*ny;
  const speed = (b ? normalSpeed(target) : 0) - (a ? normalSpeed(fang) : 0), inverse = a+b;
  let impulse = 0, work = 0, released = false;
  if (speed > 0 && inverse > 0) {
    const grip = 1 - (1-hold.grip)*(1-(target.reactionArmor ?? 0));
    const resistance = 2*tooth.tip*(.0025+.009*grip);
    const budget = resistance*remaining;
    impulse = Math.min(speed, Math.min(fang.radius,target.radius)*(.08+.16*grip))/inverse;
    work = impulse*(speed-.5*impulse*inverse);
    if (work >= budget) {
      // Solve J*v - J²*(1/m1+1/m2)/2 = budget on the non-reversing branch.
      work = budget;
      impulse = 2*budget/(speed+Math.sqrt(Math.max(0,speed*speed-2*inverse*budget)));
      released = true;
    }
    if (a) {
      fang.prevPos.x -= a*impulse*nx;
      fang.prevPos.y -= a*impulse*ny;
      addPressure(fang,a*impulse,nx,ny,true);
    }
    if (b) {
      target.prevPos.x += b*impulse*nx;
      target.prevPos.y += b*impulse*ny;
      addPressure(target,b*impulse,-nx,-ny,true);
    }
    hold.depth = Math.max(0,hold.depth-work/resistance);
    wrench(body,fang,prey,target,tooth,nx,ny,work,grid);
  }
  grid.observeEmbeddedPull?.(body,fang,prey,target,hold,impulse,work,released);
  return !released;
}
