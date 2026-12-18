import { PERIODIC_RULES, nearestImage } from '../full-sim/js/engine/topology.mjs';
import { cover } from './viewImages.mjs';
import { NEIGHBOR_RADIUS } from './rangeStats.mjs';

// A world-space rectangle shared by map drawing and pointer hit tests.
// Both zooms preserve world aspect and keep the frame inside the water.
export function rangeCamera(world, a, b, nearest, mode) {
  const { width, height } = world;
  if (mode === 'world' || !a.length || !b.length) return { x: 0, y: 0, width, height };
  const periodic = world.rules >= PERIODIC_RULES;
  const xs = [], ys = [];
  let left = width,
    right = 0,
    top = height,
    bottom = 0;
  const local = mode === 'neighbors' && nearest;
  for (const group of [a, b])
    for (const p of group) {
      if (local && p.id !== nearest.a && p.id !== nearest.b) continue;
      if (periodic) {
        xs.push(p.x);
        ys.push(p.y);
        continue;
      }
      left = Math.min(left, p.x);
      right = Math.max(right, p.x);
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
  if (periodic) {
    [left, right] = cover(xs, width);
    [top, bottom] = cover(ys, height);
  }
  const margin = local ? NEIGHBOR_RADIUS * 1.08 : Math.max(15, 0.1 * Math.max(right - left, bottom - top));
  const scale = Math.min(
    1,
    Math.max((right - left + 2 * margin) / width, (bottom - top + 2 * margin) / height, 90 / height),
  );
  const w = width * scale,
    h = height * scale;
  if (periodic) return {
    x: (left + right - w) / 2, y: (top + bottom - h) / 2,
    width: w, height: h, period: { width, height },
  };
  return {
    x: Math.max(0, Math.min(width - w, (left + right - w) / 2)),
    y: Math.max(0, Math.min(height - h, (top + bottom - h) / 2)),
    width: w,
    height: h,
  };
}

export function projectDot(view, point) {
  if (!view.period) return point;
  const x = nearestImage(point.x, view.x + view.width / 2, view.period.width);
  const y = nearestImage(point.y, view.y + view.height / 2, view.period.height);
  return x === point.x && y === point.y ? point : { ...point, x, y };
}

export function nearestDot(view, groups, u, v, radius) {
  let limit = radius ** 2,
    id = null;
  for (const group of groups)
    for (const raw of group) {
      const point = projectDot(view, raw);
      if (
        point.x < view.x ||
        point.x > view.x + view.width ||
        point.y < view.y ||
        point.y > view.y + view.height
      )
        continue;
      const d = (point.x - u) ** 2 + (point.y - v) ** 2;
      if (d < limit) {
        id = point.id;
        limit = d;
      }
    }
  return id;
}
