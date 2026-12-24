// Local response of a tooth socket to the impulse already applied by
// toothLoad. All distances and impulses use the solver's Verlet units.
import { fangProjection } from '../classes/fangControl.mjs';
import { localPower } from '../classes/tissuePower.mjs';
import { availableLocal, spendLocal } from './localEnergy.mjs';
import { axialScale } from './linkTissue.mjs';

export const FANG_MECHANICS_RULES = 153;
export const FANG_REACH_RULES = 200;
export const fangEfficiency = p =>
  (1 - (p.edgeWear ?? 0)) * (1 - (p.rootStrain ?? 0)) * (1 - (p.toxinLoad ?? 0));

// The actuator turns the socket relative to the inherited insertion angle.
export function socketAngle(fang, rules) {
  const angle = fang.fangAngle ?? 0;
  return rules >= FANG_REACH_RULES && !fang.thorn ? angle + (fang.fangBend ?? 0) : angle;
}

// Slide a fixed-radius tip in its socket. A fully withdrawn tooth and a
// tooth without a resolvable support axis only have passive body collision.
// A sensory probe can ask about the full stroke on a fresh geometry
// record while the live socket remains at its actual position.
export function applyExtension(tooth, fang, angle = fang.fangAngle,
    fraction = fang.thorn ? 1 : fangProjection(fang)) {
  if (!tooth.tip || !(fraction > 0)) return null;
  // The insertion angle lives in the socket's moving frame. Keep the
  // original support vector for angular velocity and reaction torque.
  if (angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const {ux,uy} = tooth;
    tooth.rootX = ux;
    tooth.rootY = uy;
    tooth.ux = c*ux - s*uy;
    tooth.uy = s*ux + c*uy;
  }
  if (fang.thorn) {
    // A slender rigid spine with the same outer reach as the open tooth.
    // Concentrate work by reducing contact width, never by adding impulse.
    const tip = fang.radius * (.09 + .12 * tooth.strength);
    tooth.length += tooth.tip - tip;
    tooth.tip = tip;
    tooth.thorn = true;
  }
  if (fraction < 1) {
    const rim = fang.radius - tooth.tip;
    tooth.length = rim + fraction * (tooth.length - rim);
  }
  return tooth;
}

// Linearized compliance of a soft socket in parallel with the actual
// load-bearing links. Each contributes k u u^T along its present axis.
// Normalize stiffness to a 160-unit spring between touching cells. A long,
// thin link transmits less force. A perpendicular link contributes zero
// stiffness in the load direction. A and -A have identical axial stiffness.
// The inverse also accounts for the sideways give of oblique supports.
export function rootSupport(body, fang, dx, dy) {
  let xx=.32, yy=.32, xy=0;
  for (const s of body.springs) {
    const q=s.p1===fang ? s.p2 : s.p2===fang ? s.p1 : null;
    if (!q || q.detached || s.detached || !(s.stiffness>0)) continue;
    const x=q.pos.x-fang.pos.x, y=q.pos.y-fang.pos.y;
    const d2=x*x+y*y;
    if (d2<=1e-12) continue;
    const reach=Math.min(1,(q.radius+fang.radius)/Math.sqrt(d2));
    const neck=Math.min(1,q.radius/fang.radius);
    // Use the same stiffness as Spring.applyForce for an inherited
    // support. A flexible stem gives more under the same socket load.
    const k=(s.stiffness*axialScale(s)/160)*reach*neck*neck/d2;
    xx+=k*x*x; xy+=k*x*y; yy+=k*y*y;
  }
  const inverse=1/(xx*yy-xy*xy);
  return {
    axial:(yy*dx*dx+xx*dy*dy-2*xy*dx*dy)*inverse,
    lateral:(xx*dx*dx+yy*dy*dy+2*xy*dx*dy)*inverse,
  };
}

// The contact impulse has a normal and a signed friction component. The
// lever runs to the actual contact at first tangency, not the end of the
// projection. Off-axis contact twists the root even on a thick tooth.
export function stressFang(body, fang, tooth, load, penetration, grid) {
  const t=Math.sign(load.signed)*load.friction;
  const ix=load.impulse*load.nx-t*load.ny, iy=load.impulse*load.ny+t*load.nx;
  const square=ix*ix+iy*iy;
  if (!(square>0)) return;
  const mag=Math.sqrt(square), dx=ix/mag, dy=iy/mag;
  const support=rootSupport(body,fang,dx,dy);
  const arm=(tooth.first*(tooth.ux*dy-tooth.uy*dx)+tooth.tip*(load.nx*dy-load.ny*dx))/fang.radius;
  const mass=fang.mass ?? (fang.invMass>0 ? 1/fang.invMass : 1);
  const shock=square/(mass*fang.radius*fang.radius);
  const flex=support.axial+arm*arm*support.lateral;
  // A research control skips only socket fatigue. It leaves the impact,
  // edge abrasion, fouling, local costs and every subsequent contact intact.
  const dose=grid.omitRootStrain?.(body,fang) ? 0 : 9*shock*flex;
  const old=fang.rootStrain??0, edge=fang.edgeWear??0;
  const abrasion=(load.work+.001*penetration)/load.width;
  fang.rootStrain=Math.min(1,old+dose);
  fang.edgeWear=Math.min(1,edge+abrasion);
  grid.observeFangStress?.(body,fang,tooth,load,shock,flex,fang.rootStrain-old,fang.edgeWear-edge);
}

// Repair draws only from this tooth and cannot spend its next meal. A
// withdrawn edge is easier to resharpen. Even a disabled fang can heal.
export function mendFang(body, p, dt, remaining) {
  const root=p.rootStrain??0, edge=p.edgeWear??0;
  if (!(root>0 || edge>0)) return 0;
  const power=localPower(p), area=p.radius*p.radius;
  const recover=Math.min(root,.05*dt*power);
  const sharpen=Math.min(edge,(.12-.09*fangProjection(p))*dt*power);
  const price=area*(3*recover+2*sharpen);
  if (!(price>0)) return 0;
  const paid=spendLocal(body,p,Math.min(price,availableLocal(body,p),.1*remaining));
  body.spatialGrid?.weaponAudit?.spend(body,p,'repair',paid);
  const fraction=paid/price;
  if (recover>0) p.rootStrain=Math.max(0,root-fraction*recover);
  if (sharpen>0) p.edgeWear=Math.max(0,edge-fraction*sharpen);
  return paid;
}
