// This is a census of residents at the displayed tick. It is independent
// of the major-bank passage totals and needs no state in the saved world.
import { arrivalRoute, BY_POLLEN, BY_SEED } from './passages.mjs';
import { cover } from './viewImages.mjs';
import { PERIODIC_RULES, nearestImage } from '../full-sim/js/engine/topology.mjs';

export function collectIslets(banks) {
  if (!banks?.small) return;
  const occupied = new Map();
  function locate(slot, body, x, y) {
    const id = -banks.patchAt(x, y);
    if (!(id > 0)) return;
    let row = occupied.get(id);
    if (!row) {
      row = { id, runs: banks.outline(id, x, y), members: [] };
      occupied.set(id, row);
    }
    // Credit only a verified germination on the island of current
    // residence. A nearby seed or a later swim is insufficient evidence.
    const r = body.observation.journey;
    let seed = 0,
      pollen = 0;
    if (r && banks.patchAt(r[13], r[14]) === -id) {
      const release = banks.patchAt(r[1], r[2]),
        contact = banks.patchAt(r[4], r[5]),
        launch = banks.patchAt(r[6], r[7]);
      const route = arrivalRoute(release, contact, launch, -id);
      if (route & BY_SEED) seed = launch;
      if (route & BY_POLLEN) pollen = release;
    }
    row.members.push(slot, seed, pollen);
  }
  return {
    locate,
    finish: () => ({ total: banks.small, rows: [...occupied.values()].sort((a, b) => a.id - b.id) }),
  };
}

export function readIslets(packet) {
  const islands = packet.islets;
  if (islands === undefined) return null;
  const n = packet.fluid.size,
    bodies = packet.counts.bodies,
    major = packet.passages?.banks;
  const valid = (test) => {
    if (!test) throw new Error('Invalid small island census.');
  };
  valid(
    islands &&
      Number.isSafeInteger(major) &&
      Number.isSafeInteger(islands.total) &&
      islands.total > 0 &&
      islands.total + major <= n * n &&
      Array.isArray(islands.rows) &&
      islands.rows.length <= Math.min(islands.total, bodies),
  );
  // An archive cannot claim a microscopic cell size to bypass the
  // area bound on expanded map geometry. Live and recorded frames
  // carry the same world dimensions.
  if (packet.meta) {
    valid(packet.fluid.scaleX === packet.meta.width / n && packet.fluid.scaleY === packet.meta.height / n);
  }
  const seen = new Set();
  let prev = 0,
    surface = 0;
  const source = (x, id) => Number.isSafeInteger(x) && x >= -islands.total && x <= major && x !== -id;
  for (const row of islands.rows) {
    valid(row && Number.isSafeInteger(row.id) && row.id > prev && row.id <= islands.total);
    prev = row.id;
    const { runs, members } = row;
    valid(
      Array.isArray(members) &&
        members.length > 0 &&
        members.length % 3 === 0 &&
        members.length <= 3 * bodies,
    );
    for (let j = 0; j < members.length; j += 3) {
      const slot = members[j];
      valid(
        Number.isSafeInteger(slot) &&
          slot >= 0 &&
          slot < bodies &&
          !seen.has(slot) &&
          source(members[j + 1], row.id) &&
          source(members[j + 2], row.id),
      );
      seen.add(slot);
    }
    valid(Array.isArray(runs) && runs.length > 0 && runs.length <= n * n);
    let end = 0,
      size = 0;
    for (const code of runs) {
      const start = Math.floor(code / n),
        len = (code % n) + 1;
      valid(Number.isSafeInteger(code) && start >= end && start < n * n && (start % n) + len <= n);
      end = start + len;
      size += len;
    }
    surface += size;
    valid(surface <= n * n && size * packet.fluid.scaleX * packet.fluid.scaleY < 40000);
  }
  return islands;
}

// Reconstruct the exact starting footprint at cell resolution. A component
// crossing a wrap edge is compact in its own chart and in the main camera.
export function islandShape(world, row) {
  const { size: n, scaleX: sx, scaleY: sy } = world.fluid;
  const torus = world.rules >= PERIODIC_RULES;
  const xs = [],
    ys = [],
    spans = [];
  for (const code of row.runs) {
    const start = Math.floor(code / n),
      len = (code % n) + 1,
      x = start % n,
      y = Math.floor(start / n);
    spans.push([x, y, len]);
    for (let i = 0; i < len; i++) xs.push(x + i);
    ys.push(y);
  }
  const bounds = (v) => (torus ? cover(v, n) : [Math.min(...v), Math.max(...v)]);
  const [x0, x1] = bounds(xs),
    [y0, y1] = bounds(ys);
  const left = x0 * sx,
    top = y0 * sy,
    width = (x1 - x0 + 1) * sx,
    height = (y1 - y0 + 1) * sy;
  const rects = [];
  for (let [x, y, len] of spans) {
    if (x < x0) x += n;
    if (y < y0) y += n;
    rects.push([(x - x0) * sx, (y - y0) * sy, len * sx, sy]);
  }
  const project = (p) => ({
    x: (torus ? nearestImage(p.x, left + width / 2, world.width) : p.x) - left,
    y: (torus ? nearestImage(p.y, top + height / 2, world.height) : p.y) - top,
  });
  return { left, top, width, height, rects, project, area: xs.length * sx * sy };
}
