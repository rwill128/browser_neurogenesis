import { PERIODIC_RULES, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { chart, images } from './viewImages.mjs';
import { BASELINE, EXTERNAL, INCOMPLETE, LOCAL, localRun } from './ancestralRegions.mjs';

export const CENSUS_LAYER = 7;
export const censusColors = {
  outside: '#57edc4',
  local: '#ffb951',
  original: '#759bc6',
  unknown: '#d399ef',
};
export const censusLabels = {
  outside: 'Outside link',
  local: 'Local only',
  original: 'Alive then',
  unknown: 'Unresolved',
};

// An outside link is positive evidence even if another path ends early.
// A local connection alone cannot rule out an unknown second parent.
export function censusGroup(flags) {
  if (flags & BASELINE) return 'original';
  if (flags & EXTERNAL) return 'outside';
  if (flags & LOCAL && !(flags & INCOMPLETE)) return 'local';
  return 'unknown';
}

export function censusTotals(world, chosen) {
  const empty = () => ({ outside: 0, local: 0, original: 0, unknown: 0, established: 0, total: 0 });
  const rows = world.regions.areas.map(empty);
  const all = empty();
  let example, next, first;
  for (const b of world.population) {
    const row = rows[b.observation.regionId];
    const flags = b.ancestryStatus ?? world.ancestralRegions?.status(b);
    const key = censusGroup(flags);
    row[key]++;
    all[key]++;
    row.total++;
    all.total++;
    if (localRun(flags) === 3) {
      row.established++;
      all.established++;
      if (first == null || b.id < first) first = b.id;
      if (b.id === chosen) example = b.id;
      if (b.id > chosen && (next == null || b.id < next)) next = b.id;
    }
  }
  // Stable across births, deaths and reordering of the population buffer.
  return { rows, all, example: example ?? next ?? first, next: next ?? first };
}

// Map boundaries follow the same discrete region labels as the simulation.
// Group adjacent edges so that a camera gesture only strokes one cached path.
export function regionContours({ regions, fluid, width, height, rules }) {
  const { labels } = regions,
    { size: n, scaleX: sx, scaleY: sy } = fluid;
  const path = new Path2D();
  const periodic = rules >= PERIODIC_RULES;
  if (!periodic) path.rect(0, 0, width, height);
  for (let j = periodic ? 0 : 1; j < n; j++) {
    let a = -1,
      b = -1;
    for (let i = 0; i <= n; i++) {
      const x = j * n + i,
        y = i * n + j;
      if (i < n && labels[x] !== labels[j ? x - n : x + n * (n - 1)]) {
        if (a < 0) a = i;
      } else if (a >= 0) {
        path.moveTo(a * sx, j * sy);
        path.lineTo(i * sx, j * sy);
        a = -1;
      }
      if (i < n && labels[y] !== labels[j ? y - 1 : y + n - 1]) {
        if (b < 0) b = i;
      } else if (b >= 0) {
        path.moveTo(j * sx, b * sy);
        path.lineTo(j * sx, i * sy);
        b = -1;
      }
    }
  }
  return path;
}

// Only the camera and geography can change this transparent layer. Bodies
// remain in the normal live renderer and keep their ordinary hit targets.
export function censusGrid(canvas) {
  let prior, path, transform;
  return function draw(world, view, active) {
    if (canvas.hidden === active) canvas.hidden = !active;
    if (!active) {
      prior = path = transform = undefined;
      if (canvas.width) canvas.width = 0;
      return;
    }
    if (prior !== world) {
      prior = world;
      path = regionContours(world);
      transform = undefined;
    }
    const { x, y, w, h, z } = view;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const key = [x, y, w, h, z, dpr].join();
    if (key === transform) return;
    transform = key;
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2 - x * z, h / 2 - y * z);
    ctx.scale(z, z);
    ctx.lineWidth = 0.95 / z;
    ctx.strokeStyle = '#93beda68';
    const frame = chart(world, view);
    if (!frame) ctx.stroke(path);
    else {
      ctx.beginPath();
      ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
      ctx.clip();
      images(frame, 0, 0, world.width, world.height, (dx, dy) => {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.stroke(path);
        ctx.restore();
      });
    }
    ctx.restore();
    if (z > 2.5) return;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const placed = [];
    for (const area of world.regions.areas) {
      const cx = w / 2 + (frame ? wrapDelta(area.x - x, world.width) : area.x - x) * z,
        cy = h / 2 + (frame ? wrapDelta(area.y - y, world.height) : area.y - y) * z;
      if (cx < 13 || cx > w - 13 || cy < 13 || cy > h - 13) continue;
      if (placed.some(([u, v]) => (cx - u) ** 2 + (cy - v) ** 2 < 29 ** 2)) continue;
      placed.push([cx, cy]);
      ctx.beginPath();
      ctx.arc(cx, cy, area.id >= 99 ? 13 : 11, 0, 2 * Math.PI);
      ctx.fillStyle = '#081320e6';
      ctx.fill();
      ctx.strokeStyle = '#bdd2e1a0';
      ctx.stroke();
      ctx.fillStyle = '#e6f2f8';
      ctx.fillText(String(area.id + 1), cx, cy + 0.3);
    }
  };
}
