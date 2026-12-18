import { PERIODIC_RULES, nearestImage, wrap } from '../full-sim/js/engine/topology.mjs';

// Show at most one period along each axis. At Fit this preserves the
// familiar letterbox and avoids illustrating a false second population.
export function chart(world, view) {
  if (!(world.rules >= PERIODIC_RULES)) return null;
  const { x, y, z, w, h } = view, { width, height } = world;
  const hw = Math.min(width, w / z) / 2, hh = Math.min(height, h / z) / 2;
  return { width, height, left: x - hw, right: x + hw, top: y - hh, bottom: y + hh };
}

// The local box may straddle either canonical edge. Only emit translations
// whose full box touches the chart. Never wrap individual spring endpoints.
export function images(c, x0, y0, x1, y1, paint, item) {
  if (!c) return paint(0, 0, item);
  const dx = Math.ceil((c.left - x1) / c.width) * c.width;
  const dy = Math.ceil((c.top - y1) / c.height) * c.height;
  // Even malformed recording coordinates must terminate. A local body
  // and its markings span less than a period in either direction.
  for (let j = 0; j < 3; j++) {
    const v = dy + j * c.height;
    if (v > c.bottom - y0) break;
    for (let i = 0; i < 3; i++) {
      const u = dx + i * c.width;
      if (u > c.right - x0) break;
      paint(u, v, item);
    }
  }
}

// Minimum covering interval on a circle. Used for fitting sampled sites,
// independent of which event was recorded first.
export function cover(values, span) {
  const a = values.map(v => wrap(v, span)).sort((u, v) => u - v);
  let gap = span + a[0] - a.at(-1), at = 0;
  for (let i = 1; i < a.length; i++) {
    if (a[i] - a[i - 1] > gap) {
      gap = a[i] - a[i - 1];
      at = i;
    }
  }
  return [a[at], at ? span + a[at - 1] : a.at(-1)];
}

// A shortest segment in screen coordinates can leave the chart and
// re-enter on the opposite side. Clip each piece to the displayed period.
export function lineImages(world, view, a, b, draw) {
  if (!(world.rules >= PERIODIC_RULES)) return draw(a, b);
  const width = world.width * view.z, height = world.height * view.z;
  const left = (view.w - width) / 2, top = (view.h - height) / 2;
  const right = left + width, bottom = top + height;
  const x = nearestImage(b.x, a.x, width), y = nearestImage(b.y, a.y, height);
  const dx = x - a.x, dy = y - a.y;
  images({ width, height, left, top, right, bottom }, Math.min(a.x,x), Math.min(a.y,y),
    Math.max(a.x,x), Math.max(a.y,y), (u, v) => {
      const x0 = a.x + u, y0 = a.y + v;
      let lo = 0, hi = 1;
      if (dx) {
        lo = Math.max(lo, ((dx > 0 ? left : right) - x0) / dx);
        hi = Math.min(hi, ((dx > 0 ? right : left) - x0) / dx);
      }
      if (dy) {
        lo = Math.max(lo, ((dy > 0 ? top : bottom) - y0) / dy);
        hi = Math.min(hi, ((dy > 0 ? bottom : top) - y0) / dy);
      }
      if (hi > lo) draw({ x: x0 + dx * lo, y: y0 + dy * lo }, { x: x0 + dx * hi, y: y0 + dy * hi });
    });
}
