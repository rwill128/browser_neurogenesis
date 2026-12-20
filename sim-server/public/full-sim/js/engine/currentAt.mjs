export const CURRENT_DRIFT_RULES = 108;

// Cell-centred bilinear sample of the same velocity field that advects
// dyes. A fluid unit moves referenceSize cells per second on either axis.
// Stored carrier velocities stay in units of 100 world units/s so launch
// and rock impact impulses have their original physical interpretation.
// The very first cell on each face is a velocity boundary, not an interior
// sample. Reconstruct the component normal to that face from the first real
// cell centre to zero at the physical wall. Use the carrier's in-water center
// even in the sliver a moving rock may push it into. Leave tangential flow
// and all bulk velocities on the original bilinear stencil.
export function currentAt(fluid, pos, radius, out) {
  const x = pos.x / fluid.scaleX - 0.5,
    y = pos.y / fluid.scaleY - 0.5;
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const a = fluid.IX(ix, iy),
    b = fluid.IX(ix + 1, iy);
  const c = fluid.IX(ix, iy + 1),
    d = fluid.IX(ix + 1, iy + 1);
  const vx = fluid.Vx,
    vy = fluid.Vy,
    n = fluid.size;
  let u = (vx[a] * (1 - fx) + vx[b] * fx) * (1 - fy) + (vx[c] * (1 - fx) + vx[d] * fx) * fy;
  let v = (vy[a] * (1 - fx) + vy[b] * fx) * (1 - fy) + (vy[c] * (1 - fx) + vy[d] * fx) * fy;
  if (!fluid.periodic && !fluid.useWrapping && (x < 1 || x > n - 2)) {
    const col = x < 1 ? 1 : n - 2;
    const gap = Math.max(radius / fluid.scaleX, x < 1 ? x + 0.5 : n - 0.5 - x);
    u = (vx[fluid.IX(col, iy)] * (1 - fy) + vx[fluid.IX(col, iy + 1)] * fy) * (gap / 1.5);
  }
  if (!fluid.periodic && !fluid.useWrapping && (y < 1 || y > n - 2)) {
    const row = y < 1 ? 1 : n - 2;
    const gap = Math.max(radius / fluid.scaleY, y < 1 ? y + 0.5 : n - 0.5 - y);
    v = (vy[fluid.IX(ix, row)] * (1 - fx) + vy[fluid.IX(ix + 1, row)] * fx) * (gap / 1.5);
  }
  out.x = u * fluid.referenceSize * fluid.scaleX / 100;
  out.y = v * fluid.referenceSize * fluid.scaleY / 100;
}
