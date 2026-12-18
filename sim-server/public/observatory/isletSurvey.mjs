// A resident is counted by its current center. Each germination receipt
// is independent of the location of either parent now.
import { collectIslets, islandShape } from './islets.mjs';

export function isletSnapshot(world) {
  if (world.buffers) return world.islets;
  const survey = collectIslets(world.referenceBanks);
  if (!survey) return null;
  for (let slot = 0; slot < world.population.length; slot++) {
    const b = world.population[slot],
      p = b.getAveragePosition();
    survey.locate(slot, b, p.x, p.y);
  }
  return survey.finish();
}

export function islandResidents(world, row) {
  const shape = islandShape(world, row);
  const residents = [];
  for (let j = 0; j < row.members.length; j += 3) {
    const b = world.population[row.members[j]];
    residents.push({
      id: b.id,
      age: b.absoluteAgeTicks,
      parent: b.parentBodyId,
      donor: b.pollenParentId,
      seed: row.members[j + 1],
      pollen: row.members[j + 2],
      ...shape.project(b.getAveragePosition()),
    });
  }
  residents.sort((a, b) => a.id - b.id);
  // Both parental paths count. Every member of an unbroken chain has to
  // be here right now. Never bridge a gap with an inferred ancestor.
  const seen = new Map();
  const ties = [];
  let best,
    arrivals = 0;
  for (const b of residents) {
    if (b.seed || b.pollen) arrivals++;
    b.depth = 1;
    for (const from of [b.parent, b.donor]) {
      const parent = seen.get(from);
      if (!parent || parent === b || from >= b.id) continue;
      ties.push([parent, b]);
      if (parent.depth + 1 > b.depth || (parent.depth + 1 === b.depth && parent.id > b.previous.id)) {
        b.depth = parent.depth + 1;
        b.previous = parent;
      }
    }
    seen.set(b.id, b);
    if (!best || b.depth >= best.depth) best = b;
  }
  const family = [];
  if (ties.length)
    for (let b = best; b; b = b.previous) {
      b.linked = true;
      family.push(b.id);
    }
  const ages = residents.map((b) => b.age).sort((a, b) => a - b);
  const middle = ages.length / 2;
  const median = (ages[Math.floor(middle)] + ages[Math.ceil(middle) - 1]) / 2;
  return { shape, residents, ties, arrivals, median, family: family.reverse() };
}

export function frameIsland({ left, top, rects }) {
  // Give the camera every endpoint. At a periodic seam it finds the
  // shortest covering interval and frames one continuous island.
  const sites = [];
  for (const [x, y, w, h] of rects) {
    sites.push({ x: left + x, y: top + y }, { x: left + x + w, y: top + y + h });
  }
  return sites;
}
