import { validShape } from './growthShape.mjs';
import { NodeType } from '../classes/constants.js';
import { SEQUENCE_RULES, copySequence, validSequence } from './sequenceGene.mjs';
import { RETURN_RULES, returnIndex, validAddress } from './growthReturn.mjs';

// Only the chance is needed until the growth roll succeeds.
export function instructionGrowthChance(profile, patch) {
    const chance = patch
        ? Number(profile.growthChancePerTick || 0) * Math.max(0.1, Math.min(4, Number(patch.chanceScale) || 1))
        : profile.growthChancePerTick;
    return Math.max(0, Math.min(1, chance));
}

export const SITE_RATE_RULES = 163;

// Swapping the two birth draws gives the reciprocal multiplier. At one,
// neither side can clip, even with the largest mutation setting.
export function shiftedSiteRate(rate, amount, delta) {
  const step = Math.max(0, Math.min(1, amount)) * delta;
  return Math.max(0.1, Math.min(4, rate * 4 ** step));
}

// One visit consumes at most this many eligible instruction ticks. A
// terminal GROW repeats indefinitely unless it can return to an earlier site.
const MAX = 512;
export function attempts(n) {
  return Number.isFinite(n) ? Math.max(1, Math.min(MAX, Math.floor(n))) : 1;
}

// Attempts are per-site, inherited independently of the live instruction
// cursor. No field is needed for the historical single-call behavior.
export function varyAttempts(program, chance, magnitude, rng = Math.random) {
  if (!(chance > 0 && magnitude > 0)) return false;
  let changed = false;
  for (const item of program) {
    if (item.op !== 'GROW' || rng() >= chance) continue;
    const from = attempts(item.attempts);
    const next = attempts(from + Math.round((rng() * 2 - 1) * magnitude * MAX));
    if (from === next) continue;
    if (next === 1) delete item.attempts;
    else item.attempts = next;
    changed = true;
  }
  return changed;
}

// A missing period keeps every visit independent. Mutation can enable,
// alter or remove a repeat without changing the underlying site identity.
const MAX_PERIOD = 3;
export function validPeriod(n) {
  return Number.isInteger(n) && n >= 1 && n <= MAX_PERIOD;
}

export function varyPeriods(program, chance, rng = Math.random) {
  if (!(chance > 0)) return false;
  let changed = false;
  for (const item of program) {
    if (item.op !== 'GROW' || rng() >= chance) continue;
    const from = validPeriod(item.patternPeriod) ? item.patternPeriod : 0;
    const next = (from + 1 + Math.floor(rng() * MAX_PERIOD)) % (MAX_PERIOD + 1);
    if (next) item.patternPeriod = next;
    else delete item.patternPeriod;
    changed = true;
  }
  return changed;
}

// Only existing GROW insertions can be copies. The source keeps its
// identity. Admission names the new instruction even if the copy came first.
export function duplicateGrow(program, rng = Math.random) {
  return planGrowCopy(program, 0, false, rng)?.instruction ?? null;
}

// A tandem copy shares the source's fallthrough path. Inserting after
// the final GROW would steal its implicit self-loop, so keep the original
// uniform draw in that case. Never redirect an existing jump to the copy.
export function planGrowCopy(program, index, tandem, rng = Math.random) {
  const sites = program.filter((op) => op.op === 'GROW' && op.site);
  if (!sites.length) return null;
  const source = sites[Math.floor(rng() * sites.length)];
  if (tandem) {
    const next = program.indexOf(source) + 1;
    if (next < program.length) index = next;
  }
  const site = { ...source.site, id: null };
  if (site.stroke) site.stroke = { ...site.stroke };
  if (site.sequence) site.sequence = copySequence(site.sequence);
  if (site.mount) site.mount = { ...site.mount };
  // An unnamed source has no reliable address. Never substitute its ancestor.
  delete site.copiedFrom;
  return { index, sourceId: source.site.id, instruction: { ...source, site } };
}

// Preserve the target instruction of every existing absolute jump. If the
// target itself was deleted, fall through, saturating at the last line.
export function editProgram(program, i, insert = null) {
  const size = program.length;
  for (const op of program) {
    if (!Number.isInteger(op.line)) continue;
    const line = Math.min(size - 1, op.line);
    op.line = insert ? line + Number(line >= i) : Math.min(size - 2, line - Number(line > i));
  }
  if (insert) program.splice(i, 0, insert);
  else program.splice(i, 1);
}

// Check both the inherited program (also carried in pollen and seeds)
// and progress within a visit. A consumed counter may persist at zero.
export function validGrowthTiming(body, rules, dryLand, spawnEyes = true, spawnNeurons = true, dyes = true, fields = true) {
  const genome = body.growthGenome;
  const program = genome?.growthProgram ?? [];
  if (!Array.isArray(program)) return false;
  const permitted = type => (spawnEyes || type !== NodeType.EYE) && (spawnNeurons || type !== NodeType.NEURON) &&
    (dyes || type !== NodeType.EMITTER) &&
    (fields || (type !== NodeType.ATTRACTOR && type !== NodeType.REPULSOR));
  if ((!spawnEyes || !spawnNeurons || !dyes || !fields) && genome) {
    const allowed = profile => Array.isArray(profile?.newNodeTypeWeights) &&
      profile.newNodeTypeWeights.every(e => Number.isInteger(e?.nodeType) && permitted(e.nodeType));
    if (!allowed(genome) || !Array.isArray(genome.growthStages) ||
        !genome.growthStages.every(stage => allowed(stage?.profile))) return false;
  }
  for (const op of program) {
    if (!validShape(op, rules)) return false;
    if (!permitted(op?.newNodeType)) return false;
    if (op?.site?.sequence !== undefined && (rules < SEQUENCE_RULES ||
        op.op !== 'GROW' || !validSequence(op.site.sequence, dryLand, spawnEyes, spawnNeurons, dyes, fields))) return false;
    const target = op?.site?.resumeAt;
    if (target !== undefined && (rules < RETURN_RULES || op.op !== 'GROW' || !validAddress(target)))
      return false;
    if (rules >= SITE_RATE_RULES && op?.chanceScale !== undefined &&
        (op.op !== 'GROW' || !Number.isFinite(op.chanceScale) || op.chanceScale < 0.1 || op.chanceScale > 4))
      return false;
    const n = op?.attempts;
    if (op?.patternPeriod !== undefined && (rules < 37 || op.op !== 'GROW' || !validPeriod(op.patternPeriod)))
      return false;
    if (n !== undefined && (rules < 34 || op.op !== 'GROW' || !Number.isInteger(n) || n < 2 || n > MAX))
      return false;
  }
  const state = body.growthProgramState;
  const left = state?.growRemaining;
  if (left === undefined) return true;
  if (rules < 34 || !Number.isInteger(left) || left < 0) return false;
  if (!left) return true;
  const { ip, halted, waitRemaining } = state;
  return (
    Number.isInteger(ip) &&
    ip >= 0 &&
    (ip < program.length - 1 ||
      (ip === program.length - 1 && rules >= RETURN_RULES && returnIndex(program) >= 0)) &&
    !halted &&
    !waitRemaining &&
    left < program[ip]?.attempts
  );
}
