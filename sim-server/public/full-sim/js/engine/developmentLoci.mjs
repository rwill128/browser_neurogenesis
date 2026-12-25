import { MOUNT_RULES, validMount, varyMount } from './mountGene.mjs';
import { RETURN_RULES, validAddress, varyReturn } from './growthReturn.mjs';
import { STROKE_RULES, validStroke, varyStroke } from './growthStroke.mjs';
import { SEQUENCE_RULES, copySequence, validSequence, varySequence } from './sequenceGene.mjs';
import { SITE_RATE_RULES, shiftedSiteRate } from './developmentTiming.mjs';
import { CLOSING_REACH_RULES, closingReach, newClosingReach, varyClosingReach } from './closingReach.mjs';
import { braceSkew, copyTurns, mutateAffinity, mutateShape, mutateTurns, siteAffinity } from './growthShape.mjs';
import config from '../config.js';
import { compactOrigin } from './materialIdentity.mjs';
import { assignOrigin } from '../classes/MassPoint.js';
export const ROLE_RETRY_RULES = 147;
const valid = /^site-[0-9]+-[0-9]+$/;
const clamp = (x) => Math.max(0, Math.min(1, x));
// The developmental gene is inherited separately from this animal's counters.
export function cleanSite(gene) {
  if (
    !Number.isInteger(gene?.seed) ||
    gene.seed < 0 ||
    gene.seed > 0xffffffff ||
    !Number.isFinite(gene.fidelity)
  )
    return undefined;
  const affinity = config.EVOLUTION_RULES >= 67 ? siteAffinity(gene.anchorAffinity) : 0;
  const skew = config.EVOLUTION_RULES >= 52 ? braceSkew(gene.braceSkew) : 0;
  return {
    id: typeof gene.id === 'string' && valid.test(gene.id) ? gene.id : null,
    seed: gene.seed,
    fidelity: clamp(gene.fidelity),
    ...(affinity ? { anchorAffinity: affinity } : {}),
    ...(config.EVOLUTION_RULES >= CLOSING_REACH_RULES && Number.isFinite(gene.closingReach)
      ? { closingReach: closingReach(gene.closingReach) } : {}),
    ...(config.EVOLUTION_RULES >= STROKE_RULES && validStroke(gene.stroke) ? { stroke: { ...gene.stroke } } : {}),
    ...(config.EVOLUTION_RULES >= SEQUENCE_RULES && validSequence(gene.sequence, config.DRY_LAND,
      config.SPAWN_EYES, config.SPAWN_NEURONS, config.DYES_ENABLED, config.FIELD_ORGANS_ENABLED)
      ? { sequence: copySequence(gene.sequence) } : {}),
    ...(config.EVOLUTION_RULES >= MOUNT_RULES && validMount(gene.mount) && validStroke(gene.stroke)
      ? { mount: { ...gene.mount } } : {}),
    ...(config.EVOLUTION_RULES >= RETURN_RULES && validAddress(gene.resumeAt)
      ? { resumeAt: gene.resumeAt } : {}),
    ...(skew ? { braceSkew: skew } : {}),
    ...(config.EVOLUTION_RULES >= 53 ? copyTurns(gene) : {}),
    ...(config.EVOLUTION_RULES >= 46 &&
    typeof gene.copiedFrom === 'string' &&
    gene.copiedFrom !== gene.id &&
    valid.test(gene.copiedFrom)
      ? { copiedFrom: gene.copiedFrom }
      : {}),
  };
}
export function markSites(body, rng = Math.random) {
  const program = body.growthGenome?.growthProgram ?? [];
  // An accidental duplicate has no known original. Disqualify both.
  // Deliberate copies should clear the new copy's site.id at duplication.
  const reserved = new Set(),
    ambiguous = new Set();
  for (const op of program)
    if (op.op === 'GROW' && op.site?.id) {
      if (reserved.has(op.site.id)) ambiguous.add(op.site.id);
      reserved.add(op.site.id);
    }
  for (let i = 0; i < program.length; i++) {
    const op = program[i];
    if (op.op !== 'GROW') continue;
    const inherited = cleanSite(op.site);
    const g = (op.site = inherited ?? {
      id: null,
      seed: Math.floor(rng() * 4294967296),
      fidelity: rng(),
    });
    // A new, uncopied GROW first gets a site here. Birth draws are
    // scoped to conception, never to later admission or germination.
    if (!inherited && config.EVOLUTION_RULES >= CLOSING_REACH_RULES && rng.closingReach)
      g.closingReach = newClosingReach(rng.closingReach);
    if (!g.id || ambiguous.has(g.id)) {
      if (body.id < 0) g.id = null;
      else {
        let n = i;
        do {
          g.id = 'site-' + body.id + '-' + n++;
        } while (reserved.has(g.id));
        reserved.add(g.id);
      }
    }
  }
}
export function mutateSites(program, chance, amount, rng = Math.random) {
  let mutated = config.EVOLUTION_RULES >= RETURN_RULES &&
    varyReturn(program, chance, amount, rng.growthReturn);
  for (const op of program)
    if (op.op === 'GROW' && op.site) {
      if (rng() < chance) {
        op.site.fidelity = clamp(op.site.fidelity + (2 * rng() - 1) * amount);
        mutated = true;
      }
      if (rng() < chance) {
        op.site.seed = Math.floor(rng() * 4294967296);
        mutated = true;
      }
      if (config.EVOLUTION_RULES >= STROKE_RULES && varyStroke(op.site, chance, amount, rng.growthStroke ?? rng))
        mutated = true;
      if (config.EVOLUTION_RULES >= SEQUENCE_RULES && rng.sequence &&
          varySequence(op.site, chance, amount, rng.sequence)) mutated = true;
      if (config.EVOLUTION_RULES >= CLOSING_REACH_RULES && rng.closingReach &&
          varyClosingReach(op.site, chance, amount, rng.closingReach)) mutated = true;
      if (config.EVOLUTION_RULES >= MOUNT_RULES && rng.mount &&
          varyMount(op.site, chance, amount, rng.mount)) mutated = true;
      // Named instructions survived program edits. New and duplicated
      // instructions keep their creation rate until a later generation.
      if (config.EVOLUTION_RULES >= SITE_RATE_RULES && op.site.id && rng.growthRate &&
          chance > 0 && amount > 0 && rng.growthRate() < chance) {
        const before = op.chanceScale ?? 1;
        const after = shiftedSiteRate(before, amount, rng.growthRate() - rng.growthRate());
        if (after !== before) {
          op.chanceScale = after;
          mutated = true;
        }
      }
      if (config.EVOLUTION_RULES >= 67 && mutateAffinity(op.site, chance, amount, rng.growthAnchor ?? rng))
        mutated = true;
      if (config.EVOLUTION_RULES >= 53 && mutateTurns(op.site, chance, amount, rng.growthTurns ?? rng))
        mutated = true;
      if (config.EVOLUTION_RULES >= 52 && mutateShape(op.site, chance, amount, rng.growthShape ?? rng))
        mutated = true;
    }
  return mutated;
}
// Hashes select a quantile only. Identity is compared by exact structural keys.
const mix = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
};
function rank(seed, name) {
  for (let i = 0; i < name.length; i++) seed = Math.imul(seed ^ name.charCodeAt(i), 16777619);
  return (mix(seed) + 0.5) / 4294967296;
}
function material(p) {
  const id = p?.policyOrigin;
  if (typeof id !== 'string' || !(id.startsWith('locus/') || id.startsWith('dev/'))) return null;
  return id + '.' + p.nodeType;
}
// A site can recognize its own last paid material, even after compaction
// or removal of other points. Ignore reflections, other sites and older
// uses. An ambiguous last slot has no identifiable successor.
function previousAnchor(points, id, use) {
  const prefix = 'dev/' + id + '/' + (use - 1) + '/';
  let highest = -1,
    anchor;
  for (const p of points) {
    if (p.detached || typeof p.policyOrigin !== 'string' || !p.policyOrigin.startsWith(prefix)) continue;
    const slot = /^(0|[1-9]\d*)\/0\/(?:tip|brace)\//.exec(p.policyOrigin.slice(prefix.length));
    if (!slot || !Number.isSafeInteger(+slot[1])) continue;
    const n = +slot[1];
    if (n === highest) anchor = undefined;
    if (n > highest) {
      highest = n;
      anchor = p;
    }
  }
  return anchor;
}

// Each retry has its own field. An obstructed site can try another site and
// always retains ordinary environmental vetoes. The final anchor attempts stay fresh.
export function expression(body, site, period = 0, scheduled = false) {
  if (!site?.id) return null;
  const seen = new Set(),
    dupes = new Set();
  for (const p of body.massPoints) {
    const id = material(p);
    if (seen.has(id)) dupes.add(id);
    seen.add(id);
  }
  const counts = (body.growthProgramState.siteUses ??= new Map());
  const use = counts.get(site.id) ?? 0;
  const basis = mix(site.seed ^ mix(use + 1));
  // Failure must never freeze an unaffordable size or an obstructed
  // topology. A failed patterned event gets a fresh event-wide retry.
  const retries = (body.growthProgramState.siteRetries ??= new Set());
  const retry = !scheduled && retries.delete(site.id);
  const heritable = scheduled || (!retry && site.fidelity > 0 && Math.random() < site.fidelity);
  if (heritable && !scheduled) retries.add(site.id);
  // Reuse a sequence of slot quantiles, never a previous organ or action.
  // The growth profile and age still decide what each quantile expresses.
  // The actual use number remains part of every material identity below.
  const repeat = heritable && period > 0;
  const keepRole = heritable && !repeat && config.EVOLUTION_RULES >= ROLE_RETRY_RULES;
  const phase = repeat ? mix(site.seed ^ mix((use % period) + 1)) : 0;
  let signature = repeat ? phase : basis;
  let proposal = basis,
    patterned = heritable;
  function roll(lane) {
    // Lanes 2–4 select anchor type, distance and side. They, and choose(),
    // remain local to this visit and retry. Lanes 0–1 specify construction
    // size and style. Lanes 5–11 differentiate and connect the material slots.
    if (repeat && (lane < 2 || (lane >= 5 && lane <= 11)))
      return (mix(signature ^ mix(lane + 1)) + 0.5) / 4294967296;
    // Within one proposal, looking for space should not redifferentiate
    // an inherited cell. Keep its role, eye target, grip and neuron size.
    // Preserve the random stream when placement falls back to fresh draws.
    if (keepRole && (lane === 5 || lane === 6 || lane === 7 || lane === 11)) {
      if (!patterned) Math.random();
      return (mix(signature ^ mix(lane + 1)) + 0.5) / 4294967296;
    }
    return patterned ? (mix(proposal ^ mix(lane + 1)) + 0.5) / 4294967296 : Math.random();
  }
  function choose(list, weighted = false) {
    if (!patterned) return null;
    let best = Infinity,
      selected = null;
    for (const item of list) {
      const key = material(weighted ? item.neighbor : item);
      if (!key || dupes.has(key)) return null;
      const score =
        -Math.log(rank(proposal ^ mix(weighted ? 125 : 103), key)) /
        (weighted ? item.edgePreferenceWeight : 1);
      if (score < best) {
        best = score;
        selected = item;
      }
    }
    return selected;
  }
  function mark(point, a, b, slot, kind, mirrored = false) {
    const first = material(a),
      second = material(b);
    if (!first || !second || first === second || dupes.has(first) || dupes.has(second)) return;
    let left = first,
      right = second;
    const ax = b.pos.x - a.pos.x,
      ay = b.pos.y - a.pos.y;
    const px = point.pos.x - a.pos.x,
      py = point.pos.y - a.pos.y;
    const cross = ax * py - ay * px;
    let hand = Math.abs(cross) < 1e-9 * Math.hypot(ax, ay) * Math.hypot(px, py) ? 0 : Math.sign(cross);
    if (kind === 'brace' && right < left) {
      [left, right] = [right, left];
      hand = -hand;
    }
    if (!Number.isFinite(hand) || (kind === 'brace' && !hand)) return;
    const stem = ['dev', site.id, use, slot, mirrored ? 1 : 0, kind, hand].join('/');
    const origin = stem + '/' + left.length + '_' + left + '/' + right.length + '_' + right;
    // Compact only the overflowing part of a path. Once compacted, every
    // descendant must retain the evidence even if its immediate key fits.
    if (config.EVOLUTION_RULES >= 38 && (origin.length > 216 || origin.includes('/~'))) {
      const id = compactOrigin(point, a, b, origin);
      if (id) assignOrigin(point, id);
    } else if (origin.length <= 216) assignOrigin(point, origin);
  }
  return {
    use,
    roll,
    choose,
    mark,
    // An independent quantile per site and paid use. Always draw the
    // ordinary anchor first. A failed visit still gets a fresh retry.
    revisit(ordinary, depthLimit) {
      if (!use || retry || !(site.anchorAffinity > 0)) return ordinary;
      if ((mix(basis ^ 0x414e4348) + 0.5) / 4294967296 >= site.anchorAffinity) return ordinary;
      const prior = previousAnchor(body.massPoints, site.id, use);
      if (!prior || prior === ordinary || (prior.branchDepth ?? 0) >= depthLimit) return ordinary;
      retries.add(site.id);
      return prior;
    },
    at(slot, attempt, n) {
      patterned = heritable && attempt < Math.ceil(n / 2);
      proposal = mix(basis ^ mix(slot + 11) ^ mix(attempt + 1001));
      if (repeat || keepRole) signature = mix((repeat ? phase : basis) ^ mix(slot + 11) ^ mix(1001));
    },
    commit() {
      counts.set(site.id, use + 1);
      retries.delete(site.id);
    },
  };
}
