import { clearGeometry } from './inheritedGeometry.mjs';

const between = (s, a, b) => (s.p1Index === a && s.p2Index === b) || (s.p1Index === b && s.p2Index === a);
const other = (s, i) => (s.p1Index === i ? s.p2Index : s.p2Index === i ? s.p1Index : -1);

// Without the pivot and the candidate chord, the two lobes must separate.
// Thus this edits an actual articulation. A cycle with another route around
// the pivot cannot silently accumulate redundant braces.
function apart(edges, pivot, a, b, chord) {
  const queue = [a];
  for (const i of queue) {
    for (const s of edges) {
      if (s === chord) continue;
      const j = other(s, i);
      if (j === b) return false;
      if (j !== -1 && j !== pivot && !queue.includes(j)) queue.push(j);
    }
  }
  return true;
}

const side = (a, b, p) => (b.relX - a.relX) * (p.relY - a.relY) - (b.relY - a.relY) * (p.relX - a.relX);

// A third spoke can lie inside a triangle without crossing its perimeter.
function empty(points, a, b, c) {
  const sign = Math.sign(side(a, b, c));
  return (
    sign !== 0 &&
    !points.some(
      (p) =>
        p !== a &&
        p !== b &&
        p !== c &&
        sign * side(a, b, p) >= 0 &&
        sign * side(b, c, p) >= 0 &&
        sign * side(c, a, p) >= 0,
    )
  );
}

// Operate on the private, fully mutated birth plan before expression.
// The a-c-b path is always retained. Old edges keep their exact identities,
// order and active contractile material. A new passive rod starts unloaded.
export function toggleBrace(body, c, a, b, config) {
  const { blueprintPoints: p, blueprintSprings: edges } = body;
  if (body.planChange || a === b || c === a || c === b || !p[c] || !p[a] || !p[b]) return false;
  if (![c, a, b].every(Number.isInteger)) return false;
  const left = edges.find((s) => between(s, a, c)),
    right = edges.find((s) => between(s, b, c));
  const chord = edges.find((s) => between(s, a, b));
  if (!left || !right || chord?.contractility > 0 || !apart(edges, c, a, b, chord)) return false;
  if (chord && edges.length - 1 < Math.floor(p.length * (config.OFFSPRING_MIN_SPRING_TO_POINT_RATIO ?? 0)))
    return false;
  const span = Math.hypot(p[a].relX - p[b].relX, p[a].relY - p[b].relY);
  if (!(span <= config.NEW_SPRING_REST_LENGTH_MAX) || !empty(p, p[a], p[b], p[c])) return false;

  let closed = edges;
  if (!chord) {
    const stiffness = Math.min(
      config.NEW_EDGE_STIFFNESS_MAX,
      Math.max(config.NEW_EDGE_STIFFNESS_MIN, (left.stiffness + right.stiffness) / 2),
    );
    const damping = (left.damping + right.damping) / 2;
    const activationIntervalGene = Math.round(
      (left.activationIntervalGene + right.activationIntervalGene) / 2,
    );
    if (![stiffness, damping, activationIntervalGene].every((x) => Number.isFinite(x) && x > 0)) return false;
    closed = [
      ...edges,
      {
        p1Index: a,
        p2Index: b,
        restLength: span,
        isRigid: false,
        stiffness,
        damping,
        activationIntervalGene,
      },
    ];
  }
  // Test the same closed geometry in either direction. This also rules out
  // an added rod through an unrelated disk and nonincident link crossings.
  if (!clearGeometry(p, closed)) return false;
  body.blueprintSprings = chord ? edges.filter((s) => s !== chord) : closed;
  body.planChange = { brace: { a, b, c, added: !chord } };
  return true;
}

// One proposal per conception. Sampling the pivot and two distinct spokes
// gives the same proposal probability for a wedge and its inverse because
// changing the chord does not change the pivot's degree. No retries.
export function varyBrace(body, config, rng) {
  const chance = config.GLOBAL_MUTATION_RATE_MODIFIER * config.MUTATION_CHANCE_BOOL;
  // As for the bending allele, a frame has one mutable site per cell.
  // Collapse simultaneous hits to one unbiased proposal per conception.
  const n = body.blueprintPoints.length;
  if (body.planChange || !(chance > 0) || rng() >= 1 - (1 - Math.min(1, chance)) ** n) return;
  const c = Math.floor(rng() * n);
  const neighbors = [];
  for (const s of body.blueprintSprings) {
    const i = other(s, c);
    if (i >= 0) neighbors.push(i);
  }
  if (neighbors.length >= 2) {
    const i = Math.floor(rng() * neighbors.length),
      j = Math.floor(rng() * (neighbors.length - 1));
    if (toggleBrace(body, c, neighbors[i], neighbors[j >= i ? j + 1 : j], config)) {
      body._bumpMutationStat(body.planChange.brace.added ? 'braceAdded' : 'braceReleased');
      return;
    }
  }
  body._bumpMutationStat('braceBlocked');
}

// These are inherited indices even if aging or development changes the live array.
export function validBrace(body) {
  const { a, b, c, added } = body.planChange.brace;
  const e = body.blueprintSprings;
  return (
    Array.isArray(e) &&
    Array.isArray(body.blueprintPoints) &&
    [a, b, c].every((i) => Number.isInteger(i) && i >= 0 && i < body.blueprintPoints.length) &&
    a !== b &&
    a !== c &&
    b !== c &&
    e.some((s) => between(s, a, c)) &&
    e.some((s) => between(s, b, c)) &&
    e.some((s) => between(s, a, b)) === added
  );
}
