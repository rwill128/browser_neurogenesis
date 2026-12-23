import { wrap } from './topology.mjs';

export const FOOT_RULES = 198;

// Continuous contact at cell centres. An intact animal can straddle both
// the shoreline and the periodic seam. Packet views have no fluid.IX.
export function groundAt(fluid, x, y) {
  if (!fluid?.land) return 0;
  const { land, size: n } = fluid;
  const u = wrap(x / fluid.scaleX - .5, n), v = wrap(y / fluid.scaleY - .5, n);
  const a = Math.floor(u), b = Math.floor(v);
  const right = a + 1 === n ? 0 : a + 1;
  const row = b * n, next = b + 1 === n ? 0 : row + n;
  const dx = u-a, dy = v-b;
  return (land[row+a]*(1-dx) + land[row+right]*dx)*(1-dy) +
    (land[next+a]*(1-dx) + land[next+right]*dx)*dy;
}

export function plantedFoot(fluid, p) {
  return p.planted ?? !!(p.canBeGrabber && p.isGrabbing && !p.reefContact?.gripped && (p.localPower ?? 1) > 0 &&
    groundAt(fluid, p.pos.x, p.pos.y) > 0);
}
