import { LINK_RULES, MOUTH_LINK_RULES, linkRadius } from './linkTissue.mjs';
import { segmentLinkKey } from './segmentPlan.mjs';
import { matchedRows } from './embryonicStroke.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';
import { mulberry32 } from './random.mjs';

export { LINK_RULES, MOUTH_LINK_RULES };
// Earlier worlds draw one of exactly seven fields on mutation and omit
// the pore gene entirely from the genome, repair templates and live body.
export const LINK_FIELDS_183 = ['girth', 'flex', 'conductivity', 'armor', 'barb', 'venom', 'photo'];
export const LINK_FIELDS = [...LINK_FIELDS_183, 'mouth'];
const unit = x => Number.isFinite(x) && x >= 0 && x <= 1;
export const validLinkGenes = edge => ('mouth' in edge ? LINK_FIELDS : LINK_FIELDS_183).every(key => unit(edge[key]));

// Copy only germline fields. A new or regrown spring never receives an
// injury, an exhausted venom store, or the amount of armor left on its model.
const plain = { girth: .5, flex: .5, conductivity: .5, armor: 0, barb: 0, venom: 0, photo: 0 };
export function copyLinkGenes(target, source = plain, rules) {
  for (const key of LINK_FIELDS_183) target[key] = unit(source[key]) ? source[key] : plain[key];
  if (source.mouth !== undefined || rules >= MOUTH_LINK_RULES)
    target.mouth = unit(source.mouth) ? source.mouth : 0;
  return target;
}

export function linkCost(s, length = s.restLength) {
  return length / 6 * (.035 + .14 * s.girth ** 2 + .08 * s.conductivity ** 2 +
    .14 * s.armor + .12 * s.barb + .12 * s.venom * s.barb + .13 * s.photo + .04 * s.flex ** 2 +
    .14 * (s.mouth ?? 0));
}

export function linksCost(edges, start = 0) {
  let total = 0;
  for (let i = start; i < edges.length; i++) total += linkCost(edges[i]);
  return total;
}

const active = rng => .16 + .74 * rng();
const surfaces = ['armor', 'barb', 'photo', 'mouth'];
function material(rng, rules) {
  if (rules >= MOUTH_LINK_RULES) {
    // Give all four surfaces equal chances. Start some rows with bare
    // fibers, some with one specialization and some sharing two. Each
    // intensity can subsequently vary independently or switch off.
    const genes = {
      girth: .15 + .7 * rng(), flex: rng(), conductivity: .15 + .75 * rng(),
      armor: 0, barb: 0, venom: 0, photo: 0, mouth: 0,
    };
    const choice = rng();
    if (choice < .32) return genes;
    const i = Math.floor(rng() * surfaces.length);
    genes[surfaces[i]] = active(rng);
    if (choice >= .82) {
      const j = (i + 1 + Math.floor(rng() * (surfaces.length - 1))) % surfaces.length;
      genes[surfaces[j]] = active(rng);
    }
    if (genes.barb && rng() < .28) genes.venom = active(rng);
    return genes;
  }
  const barb = rng() < .12 ? active(rng) : 0;
  return {
    girth: .15 + .7 * rng(), flex: rng(), conductivity: .15 + .75 * rng(),
    armor: rng() < .16 ? active(rng) : 0, barb,
    venom: barb && rng() < .28 ? active(rng) : 0, photo: rng() < .16 ? active(rng) : 0,
  };
}

// Rotation and reflection preserve the row within an arm. Keep fork
// tips, chords and longitudinal segments distinct even at the same depth.
// Unaddressed sites mutate separately, including those on a central stem.
function group(points, edge) {
  const key = segmentLinkKey(points[edge.p1Index], points[edge.p2Index]);
  if (key !== undefined) return key;
  const a = Math.abs(points[edge.p1Index].frameSite), b = Math.abs(points[edge.p2Index].frameSite);
  if (!Number.isFinite(a + b)) return edge;
  const i = a & 15, j = b & 15;
  return ((a >> 4) === (b >> 4) ? 256 : 0) + 16 * Math.min(i,j) + Math.max(i,j);
}

export function room(points, edge) {
  const a = points[edge.p1Index], b = points[edge.p2Index];
  const dx = b.relX - a.relX, dy = b.relY - a.relY;
  const pad = linkRadius(edge, a.radius, b.radius);
  for (const p of points) if (p !== a && p !== b) {
    const x = p.relX - a.relX, y = p.relY - a.relY;
    const t = Math.min(1, Math.max(0, (x*dx + y*dy) / (dx*dx + dy*dy)));
    if ((x - t*dx) ** 2 + (y - t*dy) ** 2 < (pad + p.radius) ** 2) return false;
  }
  return true;
}

// Propose a whole ring or a single opening/closure. Every site has a
// verified radial path to the hub. Removing a cross-link cannot detach it.
// A partial ring closes on a whole-row mutation. Never shorten an overlong
// chord or accept only the easy parts of a proposed ring.
export function toggleRim(body, row, config, rng, single = false) {
  if (body.planChange) return false;
  const { blueprintPoints: points, blueprintSprings: edges } = body;
  const sites = matchedRows(points, edges).get(row);
  if (!sites || sites.length < 2) return false;
  const hub = points.find(p => p.frameSite === 0);
  const bearing = p => Math.atan2(p.relY - hub.relY, p.relX - hub.relX);
  sites.sort((a,b) => bearing(points[a.index]) - bearing(points[b.index]));
  const pairs = [];
  for (let i = 0; i < sites.length; i++) {
    const a = sites[i].index, b = sites[(i+1) % sites.length].index;
    const chord = edges.find(s => s.p1Index === a && s.p2Index === b || s.p1Index === b && s.p2Index === a);
    pairs.push({ a,b,chord });
    if (sites.length === 2) break;
  }
  const edit = single ? [pairs[Math.floor(rng() * pairs.length)]] : pairs;
  if (edit.every(pair => pair.chord)) {
    if (edges.length - edit.length < Math.floor(points.length * (config.OFFSPRING_MIN_SPRING_TO_POINT_RATIO ?? 0)))
      return false;
    body.blueprintSprings = edges.filter(s => !edit.some(pair => pair.chord === s));
    return true;
  }
  const base = sites[0].edge;
  const genes = pairs.find(pair => pair.chord)?.chord ?? material(rng, config.EVOLUTION_RULES);
  const closed = edges.slice();
  for (const {a,b,chord} of edit) if (!chord) {
    const restLength = Math.hypot(points[a].relX - points[b].relX, points[a].relY - points[b].relY);
    if (!(restLength >= 1 && restLength <= config.NEW_SPRING_REST_LENGTH_MAX)) return false;
    const s = copyLinkGenes({
      p1Index: a, p2Index: b, restLength, isRigid: false, stiffness: base.stiffness,
      damping: base.damping, activationIntervalGene: base.activationIntervalGene,
    }, genes);
    if (!room(points, s)) return false;
    closed.push(s);
  }
  if (!clearGeometry(points, closed)) return false;
  body.blueprintSprings = closed;
  return true;
}

function varyRim(body, config, rng) {
  const rows = [...matchedRows(body.blueprintPoints, body.blueprintSprings)]
    .filter(([, sites]) => sites.length >= 2);
  if (!rows.length) return;
  const [row] = rows[Math.floor(rng() * rows.length)];
  toggleRim(body, row, config, rng, rng() < .26);
}

export function seedLinks(body, config, founder = false) {
  const rng = mulberry32(config.EXPLORATION_SEED ^ Math.imul(1 + body.id, 0x64b3269d));
  const rows = new Map();
  for (const s of body.blueprintSprings) {
    const key = group(body.blueprintPoints, s);
    if (s.girth === undefined) copyLinkGenes(s, rows.get(key) ?? material(rng, config.EVOLUTION_RULES));
    if (config.EVOLUTION_RULES >= MOUTH_LINK_RULES) s.mouth ??= rows.get(key)?.mouth ?? 0;
    rows.set(key, s);
  }
  if (founder && rng() < .45) varyRim(body, config, rng);
}

// Germline growth can add edges without an explicit material template.
// Extend an adjacent structure in that case, including when the founder
// has only one cell. New tissue can diverge in the same birth.
export function varyLinks(body, config, rng) {
  const { blueprintPoints: points, blueprintSprings: edges } = body;
  const pores = config.EVOLUTION_RULES >= MOUTH_LINK_RULES;
  const fields = pores ? LINK_FIELDS : LINK_FIELDS_183;
  const groups = new Map();
  for (const s of edges) {
    const key = group(points, s);
    if (!groups.has(key)) groups.set(key, []);
    const row = groups.get(key);
    if (s.girth === undefined) {
      const source = row[0]?.[0] ?? edges.find(e => e.girth !== undefined &&
        (e.p1Index === s.p1Index || e.p2Index === s.p1Index ||
         e.p1Index === s.p2Index || e.p2Index === s.p2Index));
      copyLinkGenes(s, source, config.EVOLUTION_RULES);
    }
    // An exception to a repeated pattern remains independent in subsequent
    // generations unless the complete material is shared again.
    let copies = row.find(set => fields.every(k => set[0][k] === s[k]));
    if (!copies) row.push(copies = []);
    copies.push(s);
  }
  const rate = config.GLOBAL_MUTATION_RATE_MODIFIER ?? 1;
  if (!(rate > 0)) return;
  for (const row of groups.values()) for (const copies of row) {
    if (rng() >= .14 * rate) continue;
    const i = Math.floor(rng() * fields.length), key = fields[i];
    const old = copies[0][key];
    let value = Math.max(0, Math.min(1, old + .5 * (rng() - .5)));
    if (i >= 3) {
      // Keep the whole-plan mutation clock unchanged. A mutation that
      // selects a dormant surface can express it in a single generation.
      if (!old) value = rng() < (pores && key !== 'venom' ? .7 : .3) ? active(rng) : 0;
      else if (rng() < .35) value = 0;
    }
    if (copies.length > 1 && rng() < .2) copies[Math.floor(rng() * copies.length)][key] = value;
    else for (const s of copies) s[key] = value;
  }
  // A site that diverged can also supply the template for its whole row.
  for (const row of groups.values()) if (row.length > 1 && rng() < .05 * rate) {
    const source = row[Math.floor(rng() * row.length)][0];
    for (const copies of row) for (const s of copies) copyLinkGenes(s, source);
  }
  if (!body.planChange && rng() < .09 * rate) varyRim(body, config, rng);
}

// The organ tract already selects unique shared loci. Transfer material
// only along a link present in both parents with both endpoints selected.
export function copyLinkTract(frame, donor, loci) {
  if (loci.length < 2 || frame.blueprintSprings[0]?.girth === undefined) return frame.blueprintSprings;
  const rank = new Map(loci.map((l, i) => [l,i]));
  function key(plan, edge) {
    const a = rank.get(plan.blueprintPoints[edge.p1Index].policyLocus);
    const b = rank.get(plan.blueprintPoints[edge.p2Index].policyLocus);
    if (a !== undefined && b !== undefined) return Math.min(a,b) * loci.length + Math.max(a,b);
  }
  const materials = new Map();
  for (const s of donor.blueprintSprings) {
    const id = key(donor, s);
    if (id !== undefined) materials.set(id, s);
  }
  return frame.blueprintSprings.map(s => {
    const source = materials.get(key(frame,s));
    return source ? copyLinkGenes({ ...s }, source) : s;
  });
}
