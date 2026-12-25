// An observation ends at the first decision following a training batch.
// Until that update only the reward records, forecast and accumulated
// gradients can diverge. The alternate learner shares the actual senses,
// reserves, costs, memory and sampled actions throughout that interval.
import config from '../full-sim/js/config.js';
import { Brain } from '../full-sim/js/classes/Brain.js';
import { RLRewardStrategy } from '../full-sim/js/classes/constants.js';
import { issueOutlook } from '../full-sim/js/classes/mouthOutlook.mjs';
import { issueExpectation } from '../full-sim/js/classes/expectation.mjs';
import { compareMealThrust } from './foodBearing.mjs';

export function noteMeal(row, body, tick, amount) {
  const nd = body.brain?.brainNode?.neuronData;
  if (!nd?.weightsHH || !nd.pendingState || !nd.expectation ||
      body.rewardStrategy !== RLRewardStrategy.ENERGY_CHANGE ||
      (!body.numJetNodes && !body.numSwimmerNodes && !body.numFootNodes) || !(config.LEARNING_RATE > 0)) return;
  const p = row.lessonPending;
  if (p && p.source === nd && p.layout === nd.policyLayout && p.batch === nd.experienceBuffer &&
      p.next >= tick) {
    // Sum every mouth's loose receipts on the first paid tick. Later
    // payments in this batch remain in the feedback of both policies.
    if (p.meal === tick) { p.amount += amount; p.payments++; }
    return;
  }
  row.lessonPending = { meal:tick, amount, payments:1, next:tick+1,
    source:nd, state:nd.pendingState, layout:nd.policyLayout, batch:nd.experienceBuffer, length:nd.experienceBuffer.length };
}

// Nothing here is written into an animal. Train against a copy of every
// mutable parameter, including the sparse eligibility trace and local rows.
// Clone the large matrices just once, on the tick the update is due.
function ownWeights(s) {
  const copy = row => row.slice();
  s.weightsIH = s.weightsIH.map(copy);
  s.weightsHH = s.weightsHH.map(copy);
  s.weightsHO = s.weightsHO.map(copy);
  s.biasesH = s.biasesH.slice();
  s.biasesO = s.biasesO.slice();
  if (s.eligibility) s.eligibility = s.eligibility.slice();
  if (s.temporal) s.temporal.weights = s.temporal.weights.slice();
  if (s.localMemory) s.localMemory = { ...s.localMemory,
    rows:s.localMemory.rows.map(r => ({...r, theta:r.theta.slice()})) };
}

// Called immediately before the actual prior choice settles. The input
// for this tick has already been gathered, including energy and intake.
export function settleMeal(row, brain, tick) {
  const p = row.lessonPending, nd = brain.brainNode.neuronData;
  // Another experiment can intervene in the live forecast. Never run its
  // hook a second time or present that experiment as an ordinary lesson.
  if (brain.softBody.spatialGrid?.useExpectation || tick !== p.next || nd !== p.source || nd.policyLayout !== p.layout ||
      nd.experienceBuffer !== p.batch || nd.experienceBuffer.length !== p.length ||
      brain.softBody.rewardStrategy !== RLRewardStrategy.ENERGY_CHANGE ||
      !nd.pendingState || (!p.shadow && p.state !== nd.pendingState) || !(config.LEARNING_RATE > 0)) {
    row.lessonPending = undefined;
    return;
  }
  const prev = p.shadow, temporal = nd.temporal;
  const s = p.shadow = { ...nd,
    experienceBuffer:prev ? prev.experienceBuffer : nd.experienceBuffer.slice(),
    expectation:prev ? prev.expectation : { ...nd.expectation,
      ...(nd.expectation.fringe && { fringe:{ ...nd.expectation.fringe } }),
      ...(nd.expectation.outlook && { outlook:structuredClone(nd.expectation.outlook) }) },
    lastReward:prev ? prev.lastReward : nd.lastReward,
    previousEnergyForReward:nd.previousEnergyForReward + (prev ? 0 : p.amount),
    temporal:temporal && { ...temporal, products:temporal.products,
      trace:prev ? prev.temporal.trace : temporal.trace.slice(),
      gradient:prev ? prev.temporal.gradient : temporal.gradient.slice() } };
  const learner = { softBody:brain.softBody, brainNode:{neuronData:s} };
  Brain.prototype._updateBrainTrainingBuffer.call(learner,nd.pendingState);
  if (!prev) p.without = s.lastReward;
  p.next++;
  p.length++;
  if (s.experienceBuffer.length >= s.maxExperienceBufferSize &&
      s.framesSinceLastTrain + 1 >= s.maxExperienceBufferSize) {
    ownWeights(s);
    Brain.prototype._trainRecurrentPolicy.call(learner,s);
    p.trained = true;
  }
}

export function compareMeal(row, brain, tick, input, publish) {
  const p = row.lessonPending, nd = brain.brainNode.neuronData;
  if (p.next !== tick + 1 || p.source !== nd || p.layout !== nd.policyLayout || !p.shadow) {
    row.lessonPending = undefined;
    return;
  }
  if (tick === p.meal + 1) p.feedback = nd.lastReward;
  if (!p.trained) {
    // The live learner has just issued the next room-limited forecast.
    // The alternate has the same reserves and running mean but its learned
    // correction can differ because it uses the previous scalar reward.
    p.shadow.pendingForecast = nd.pendingForecast;
    issueExpectation(p.shadow,brain.softBody,nd.expectation.fringe?.pending);
    if (p.shadow.expectation.outlook) issueOutlook(p.shadow.expectation,
      nd.expectation.outlook.pending?.prior, brain.softBody.temporalGene.anticipation);
    return;
  }
  row.lessonPending = undefined;
  if (nd.experienceBuffer.length || nd.framesSinceLastTrain) return;
  const { meal, amount, payments, feedback, without } = p;
  return compareMealThrust(brain,input, motor => publish({
    meal, tick, amount, payments, feedback, without, ...motor
  }),p.shadow);
}
