import { validExpectation } from './expectation.mjs';
import { RLRewardStrategy } from './constants.js';

export const FORECAST_RULES = 101;

// Freeze the estimate at the choice. A cost, meal or change in capacity
// between then and settlement must never reach back into the prediction.
export function predictChange(body, mean) {
  const room = Math.max(0, body.currentMaxEnergy - body.creatureEnergy);
  return Math.min(mean, room);
}

export function validForecast(body, rules) {
  const nd = body.brain?.brainNode?.neuronData;
  if (!nd || rules === undefined) return true;
  if (!validExpectation(nd, rules, body.temporalGene?.anticipation)) return false;
  if (nd.expectation?.fringe && nd.expectation.fringe.reach !== body.surfaceGenes?.fringe) return false;
  const expected =
    rules >= FORECAST_RULES && nd.weightsHH && body.rewardStrategy === RLRewardStrategy.ENERGY_CHANGE;
  const rows = nd.experienceBuffer;
  if (!expected) {
    return (
      nd.pendingForecast === undefined &&
      nd.lastForecast === undefined &&
      !rows?.some((row) => row?.forecast !== undefined)
    );
  }
  if (!Number.isFinite(nd.rewardBaseline) || !Array.isArray(rows)) return false;
  if (!!nd.pendingState !== (nd.pendingForecast !== undefined)) return false;
  const plausible = (value) =>
    Number.isFinite(value) && (value === nd.rewardBaseline || (value >= 0 && value < nd.rewardBaseline));
  if (nd.pendingState && !plausible(nd.pendingForecast)) return false;
  if (nd.lastForecast !== undefined && (!Number.isFinite(nd.lastForecast) || !Number.isFinite(nd.lastReward)))
    return false;
  // A training step advances the mean and empties the window together.
  for (const row of rows) {
    if (!plausible(row?.forecast) || !Number.isFinite(row.reward)) return false;
  }
  const last = rows.at(-1);
  return !last || (last.forecast === nd.lastForecast && last.reward === nd.lastReward);
}
