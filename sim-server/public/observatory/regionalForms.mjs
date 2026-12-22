import { makeShapeReader } from './displayGeometry.mjs';
import { pointColor, tissueName } from './tissues.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { PERIODIC_RULES, wrap } from '../full-sim/js/engine/topology.mjs';

// Keep the lowest eight independent of population order, tissue, age and
// current tick. Survivors keep their rank when the viewer changes frames.
function mix(n) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

function consider(picks, body, key) {
  const rank = mix(key ^ body.id ^ mix(Math.floor(body.id / 0x100000000)));
  let i = picks.length;
  while (i && (rank < picks[i-1].rank || (rank === picks[i-1].rank && body.id < picks[i-1].body.id))) i--;
  if (i < 8) {
    picks.splice(i, 0, {body, rank});
    if (picks.length > 8) picks.pop();
  }
}

function median(histogram, count) {
  if (!count) return null;
  let seen = 0, lower;
  for (const k of [...histogram.keys()].sort((a,b) => a-b)) {
    seen += histogram.get(k);
    if (seen * 2 >= count) lower ??= k;
    if (seen * 2 > count) return (lower + k) / 2;
  }
}

// Only the camera destination wraps. The solver translates an intact
// body as one unit at a seam, so individual cells can lie beyond the map.
// Keep their relative pose and radii in world units for a common scale.
export function describeForm(world, body, {massPoints, springs}) {
  const slots = new Map();
  let loX = Infinity, hiX = -Infinity, loY = Infinity, hiY = -Infinity;
  const points = massPoints.map((p, i) => {
    const {x, y} = p.pos, r = p.radius;
    loX = Math.min(loX, x-r);
    hiX = Math.max(hiX, x+r);
    loY = Math.min(loY, y-r);
    hiY = Math.max(hiY, y+r);
    slots.set(p, i);
    return {x, y, radius:r, role:p.nodeType, name:tissueName(p), thorn:isThorn(p), color:pointColor(p)};
  });
  for (const p of points) {
    p.x -= (hiX+loX)/2;
    p.y -= (hiY+loY)/2;
  }
  const links = [];
  for (const s of springs) {
    if (!s.detached && slots.has(s.p1) && slots.has(s.p2)) links.push([slots.get(s.p1), slots.get(s.p2)]);
  }
  let {x, y} = body.getAveragePosition();
  if (world.rules >= PERIODIC_RULES) {
    x = wrap(x, world.width);
    y = wrap(y, world.height);
  }
  return {id:body.id, x, y, count:points.length, width:points.length ? hiX-loX : 0,
    height:points.length ? hiY-loY : 0, points, links};
}

// Page and region IDs are zero-based. Explicit IDs preserve the requested
// order and include empty regions for comparisons with an earlier page.
// The returned data own no references to a world, packet or scratch mesh.
export function regionalForms(world, {page=0, size=6, salt=0, ids} = {}) {
  if (!Number.isSafeInteger(size) || size < 1 || !Number.isSafeInteger(page) || !Number.isSafeInteger(salt))
    throw new RangeError('Expected an integer page, positive page size and integer sample salt.');
  const {tick, seed} = world;
  const key = mix(seed + Math.imul(salt, 0x9e3779b1));
  const bins = new Map(world.regions.areas.map(({id, name}) =>
    [id, {id, name, count:0, histogram:new Map(), picks:[]}]));
  for (const body of world.population) {
    // Current region is tracked after wrapping each tick. Reclassifying
    // rounded movie coordinates can move a body across a region boundary.
    const bin = bins.get(body.observation.regionId);
    const n = body.cellCount ?? body.massPoints.length;
    bin.count++;
    bin.histogram.set(n, (bin.histogram.get(n) ?? 0) + 1);
    consider(bin.picks, body, key);
  }
  const describe = ({id, name, count, histogram}) => ({id, name, count, median:median(histogram,count)});
  const areas = [...bins.values()].filter(b => b.count).map(describe)
    .sort((a,b) => b.count-a.count || a.id-b.id);
  const selected = ids == null ? areas : [...new Set(ids)].filter(id => bins.has(id)).map(id => describe(bins.get(id)));
  const total = selected.length, pages = Math.ceil(total / size);
  page = Math.max(0, Math.min(page, pages - 1));
  const read = makeShapeReader();
  let width = 0, height = 0;
  const regions = selected.slice(page*size, (page+1)*size).map(area => {
    const samples = bins.get(area.id).picks.map(({body}) => {
      const sample = describeForm(world, body, read(body));
      width = Math.max(width, sample.width);
      height = Math.max(height, sample.height);
      return sample;
    });
    return {...area, samples};
  });
  return {tick, seed, salt, page, size, pages, total, population:world.population.length, width, height, areas, regions};
}
