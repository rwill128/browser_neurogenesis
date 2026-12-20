// The history estimate uses two transforms of the last settled reward.
// R135 adds a separate correction from the current mouth readings. Both
// are frozen before motor sampling. Neither model supplies a direction.
import { OUTLOOK_RULES, validOutlook } from './mouthOutlook.mjs';
import { FRINGE_RULES } from './mouthFringe.mjs';
import { issueFringe, settleFringe, validFringe } from './fringeForecast.mjs';
export const EXPECTATION_RULES = 121;

// Keep sensitivity to small upkeep changes and large payoffs without
// giving a single large meal an arbitrarily large training step.
const fine = reward => Math.tanh(reward / 2);
const broad = reward => Math.tanh(reward / 30);
const output = (e, x, y) => e.offset + e.fine * x + e.broad * y;
const initial = () => ({ offset: 0, fine: 0, broad: 0, count: 0, error2: 0, base2: 0 });

export function issueExpectation(nd, body, signal) {
  const e = nd.expectation ??= initial();
  const prior = nd.lastReward ?? 0;
  e.room = Math.max(0, body.currentMaxEnergy - body.creatureEnergy);
  e.pending = Math.min(e.room, nd.pendingForecast + output(e, fine(prior), broad(prior)));
  if (signal !== undefined) issueFringe(e, body, signal);
}

// Called BEFORE lastReward changes. Score the frozen prediction first.
// Normalized least mean squares with clipped residual and small weight
// decay fits the correction to the original room-limited forecast. Fit
// before projecting onto room, so a full reserve cannot hide overshoot.
export function settleExpectation(nd, reward, base, body) {
  const e = nd.expectation;
  const prior = nd.lastReward ?? 0, x = fine(prior), y = broad(prior);
  const predicted = e.pending;
  e.last = predicted;
  e.count++;
  e.error2 += (reward - predicted) ** 2;
  e.base2 += (reward - base) ** 2;
  if (e.fringe) settleFringe(e, reward, body);
  const residual = reward - base - output(e, x, y);
  const update = .12 * Math.max(-6, Math.min(6, residual)) / (1 + x*x + y*y);
  e.offset = .9998 * e.offset + update;
  e.fine = .9998 * e.fine + update*x;
  e.broad = .9998 * e.broad + update*y;
  return predicted;
}

export function validExpectation(nd, rules, weight = 1) {
  const e = nd.expectation, rows = nd.experienceBuffer;
  const active = rules >= EXPECTATION_RULES && nd.weightsHH && nd.pendingForecast !== undefined;
  if (!e) return e === undefined && !active && !rows?.some(r => r?.immediateForecast !== undefined);
  if (rules < EXPECTATION_RULES || !nd.weightsHH || !Array.isArray(rows) ||
      !Number.isSafeInteger(e.count) || e.count < 0 || e.count < rows.length ||
      ![e.offset,e.fine,e.broad,e.error2,e.base2].every(Number.isFinite) ||
      e.error2 < 0 || e.base2 < 0) return false;
  if (rules >= FRINGE_RULES ? !validFringe(e, !!nd.pendingState, nd.lastReward) : e.fringe !== undefined) return false;
  const longer = rules >= OUTLOOK_RULES;
  if (longer ? !validOutlook(e, weight, !!nd.pendingState) : e.outlook !== undefined) return false;
  const boundary = e.outlook?.boundary;
  if (boundary && (boundary.at !== e.count-rows.length || boundary.span !== nd.maxExperienceBufferSize)) return false;
  if (!rows.every(r => longer ? Number.isFinite(r.outlookCredit) && Math.abs(r.outlookCredit) <= 128 :
    r.outlookCredit === undefined)) return false;
  // Even a maximal update every tick is bounded by the geometric sum.
  if ([e.offset,e.fine,e.broad].some(v => Math.abs(v) > 3601)) return false;
  if (e.count === 0) {
    if (e.last !== undefined || e.offset || e.fine || e.broad || e.error2 || e.base2) return false;
  } else if (!Number.isFinite(e.last) || !Number.isFinite(nd.lastReward) ||
      !Number.isFinite(nd.lastForecast) || e.error2 < (nd.lastReward-e.last)**2 ||
      e.base2 < (nd.lastReward-nd.lastForecast)**2) return false;
  if (nd.pendingState) {
    const prior = nd.lastReward ?? 0;
    if (!(Number.isFinite(e.room) && e.room >= 0 && e.room >= nd.pendingForecast &&
        Number.isFinite(nd.pendingForecast) && Number.isFinite(prior) &&
        Number.isFinite(e.pending) && e.pending <= e.room)) return false;
    // Chrome and native V8 can differ at the last bit of tanh. Bound
    // roundoff before cancellation and keep the original frozen estimate.
    const x = fine(prior), y = broad(prior);
    const check = Math.min(e.room, nd.pendingForecast + output(e, x, y));
    const scale = Math.max(Math.abs(nd.pendingForecast), Math.abs(e.offset), Math.abs(e.fine*x), Math.abs(e.broad*y));
    if (Math.abs((e.fringe?.ordinary ?? e.pending) - check) > 8 * Number.EPSILON * scale) return false;
  } else if (e.pending !== undefined || e.room !== undefined) return false;
  if (!rows.every(r => Number.isFinite(r.immediateForecast) &&
      Math.abs(r.immediateForecast - r.forecast) <= 3*3601 + (e.fringe ? 128 : 0))) return false;
  const last = rows.at(-1);
  if (longer && last && last.outlookCredit !== 0 && last.outlookCredit !== e.outlook.lastCredit) return false;
  return !last || last.immediateForecast === blendForecast(last.forecast, e.last, weight) || last.immediateForecast === last.forecast ||
    (!!e.fringe && last.immediateForecast === blendForecast(last.forecast, e.fringe.before, weight));
}

// A separate inherited coefficient weights this learner's estimate
// against the old mean. It changes only the current choice's score.
export const ANTICIPATION_RULES = 122;
export const validAnticipation = a => Number.isFinite(a) && a >= 0 && a <= 1;
export function blendForecast(mean, learned, weight) {
  return weight === 1 ? learned : weight === 0 ? mean : mean + weight * (learned - mean);
}
export function seedAnticipation(population, draw) {
  for (const body of population) {
    const weight = body.temporalGene.anticipation = draw();
    const circuit = body.brain?.brainNode?.neuronData?.temporal;
    if (circuit) circuit.gene.anticipation = weight;
  }
}
export function varyAnticipation(gene, probability, random) {
  const weight = gene.anticipation ?? 1;
  const draw = random.anticipation ?? random;
  if (!(probability > 0) || draw() >= probability) return weight;
  return Math.max(0, Math.min(1, weight + .15 * (draw() - draw())));
}
