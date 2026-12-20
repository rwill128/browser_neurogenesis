import { NodeType as N } from './constants.js';
import { SECTOR_ANGLE, SECTORS, arcMean } from './shellRing.mjs';
import { traceAt, traceResponse } from './foodScent.mjs';

// A cell can concentrate some of its existing receptors on one arc of
// the rim. The rest keep the distributed reading from rules 131. The
// contact material moves with the cell, independent of the current axis
// of its supports. Integrate over the intersected sectors, including
// fractional overlap at both ends, so turning the joint is continuous.
export const SITE_SECTORS = 4;
export function siteCoat(point, x, y) {
  const ring = point.ring;
  if (!ring) return point.shell ?? 0;
  const u = (Math.atan2(y,x) - ring.angle) / SECTOR_ANGLE - (SITE_SECTORS - 1) / 2;
  if (ring.arcs) return arcMean(ring.arcs,u,SITE_SECTORS);
  const first = Math.floor(u), t = u - first, mask = SECTORS - 1;
  const a = ring.thickness;
  let total = (1-t)*a[first & mask] + t*a[(first+SITE_SECTORS) & mask];
  for (let j=1; j<SITE_SECTORS; j++) total += a[(first+j) & mask];
  return total / SITE_SECTORS;
}

// Scratch for one synchronous sensory pass. No fields on a saved cell,
// no retained reference to a spring or to the animal. Rebuild all axes
// from the live mesh after growth, breakage, rotation or remodeling.
const sites = new WeakMap();
export const traceSite = point => sites.get(point);
function reset(p) {
  let s = sites.get(p);
  if (!s) {
    s = { x:0, y:0, share:0, trace:0, coat:0, center:0, distributed:0, patch:0, baseline:0 };
    sites.set(p,s);
  }
  s.x=s.y=0;
}

// A limb end has one outward unit vector. Opposing supports cancel.
// Intact bodies already span periodic joins in continuous coordinates.
export function aimTraceSites(body, single) {
  if (single) reset(single);
  else for (const p of body.massPoints) if (p.nodeType !== N.EYE) reset(p);
  for (const link of body.springs ?? []) {
    const {p1:a,p2:b} = link;
    if (link.detached || a.detached || b.detached || (single && a!==single && b!==single)) continue;
    const x=a.pos.x-b.pos.x, y=a.pos.y-b.pos.y, length=Math.sqrt(x*x+y*y);
    if (length <= 1e-8) continue;
    const dx=x/length, dy=y/length;
    if (a.nodeType !== N.EYE && (!single || a===single)) {
      const s=sites.get(a);
      s.x+=dx; s.y+=dy;
    }
    if (b.nodeType !== N.EYE && (!single || b===single)) {
      const s=sites.get(b);
      s.x-=dx; s.y-=dy;
    }
  }
}

// Return ONE scalar in the original food-trace slot. No side, signal
// difference, direction of a gradient, or target enters the controller.
export function sampleTraceSite(p, water, density, polarity) {
  const s=sites.get(p), norm=Math.sqrt(s.x*s.x+s.y*s.y);
  const bias=2*polarity-1;
  s.center=traceAt(water,p.pos.x,p.pos.y);
  s.distributed=traceResponse(s.center,density,p.shell ?? 0);
  if (!(norm > 1e-8 && bias)) {
    s.x=s.y=s.share=0;
    s.trace=s.center;
    s.coat=p.shell ?? 0;
    return s.patch=s.distributed;
  }
  const sign=bias < 0 ? -1 : 1;
  s.x=sign*s.x/norm;
  s.y=sign*s.y/norm;
  s.share=Math.abs(bias)*Math.min(norm,1);
  s.coat=siteCoat(p,s.x,s.y);
  s.trace=traceAt(water,p.pos.x+p.radius*s.x,p.pos.y+p.radius*s.y);
  s.patch=traceResponse(s.trace,density,s.coat);
  if (s.share === 1) return s.patch;
  return s.distributed + s.share*(s.patch-s.distributed);
}
