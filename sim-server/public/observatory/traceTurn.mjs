// Observe a real motor decision twice with the same preceding experience.
// This diagnostic targets controllers with sensory history for food trace.
// Only the current readings are averaged. Their earlier adaptation, the
// animal's vision, all inputs from other senses and the motor draws stay.
import { MEMBRANE } from '../full-sim/js/classes/temporal.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';
import { TRACE_SLOT, TRACE_LABEL } from '../full-sim/js/classes/foodScent.mjs';
import { thrustEffort } from '../full-sim/js/classes/commandFeedback.mjs';
import { compareThrust } from './foodBearing.mjs';
import { coreMean, receivedMean } from './responses.mjs';

export const TRACE_TURN_TICKS = 180;
export const TRACE_TURN_MIN = .05;
export function recentTraceTurn(turn, tick) {
  return !!turn && turn.tick <= tick && tick-turn.tick < TRACE_TURN_TICKS;
}

// History weights only. The current recurrent projection and the history
// signals (normalization and mixed products included) are held fixed in
// each column. A null receipt is known zero, undefined is unavailable.
function asReceived(nd, i, heading, ze, za) {
  const sample = (outputIndex,z) => {
    const action = {outputIndex};
    const mean = receivedMean(nd.temporal,action,coreMean(nd,action));
    const std = Math.exp(Math.max(-3,Math.min(1,nd.rawOutputs[outputIndex+1]))) + 1e-6;
    return z * std + mean;
  };
  return [thrustEffort(nd,sample(i,ze)), heading + sample(i+2,za)];
}

export function compareTraceTurn(brain,input,r,mean) {
  const b = brain.softBody, nd = brain.brainNode.neuronData, history = nd.temporal;
  if (!(history?.gene.mask & MEMBRANE) || !nd.weightsHH || !Number.isFinite(brain.heading) ||
      !(b.numJetNodes || b.numSwimmerNodes) || !history.weights.length) return;
  const points = b.massPoints;
  // Read the existing cooldown without calling the function that spends it.
  if (!points.some(p => (p.nodeType === N.JET || p.nodeType === N.SWIMMER) &&
      !(p.actuationCooldownByChannel?.node > 0))) return;
  const alternate = input.slice();
  let j = input.length-points.length*ORGAN_INPUTS+TRACE_SLOT;
  for (const p of points) {
    if (p.nodeType !== N.EYE) {
      if (!nd.policyLayout.inputs[j]?.endsWith('/'+TRACE_LABEL)) return;
      alternate[j] = mean;
    }
    j += ORGAN_INPUTS;
  }
  const heading = brain.heading;
  return compareThrust(brain,alternate,(result,shadow,i,ze,za) => {
    const {cell,jet,shift,actual,angle,reversed,reversedAngle} = result;
    if (shift < TRACE_TURN_MIN || (recentTraceTurn(r.turn,r.tick) && shift <= r.turn.shift)) return;
    // Compare the same actuator in all four cases, never the largest
    // independently selected one in each branch.
    const received = history.received === undefined ? undefined : [
      asReceived(nd,i,heading,ze,za), asReceived(shadow,i,heading,ze,za),
    ];
    // Freeze just the measured pose with the event. Nothing in this
    // record points to living cells, memory buffers or their replacements.
    const origin = points[cell-1].pos;
    const cells = points.map((p,k) => [p.nodeType,p.pos.x-origin.x,p.pos.y-origin.y,
      p.radius,p.nodeType===N.EYE ? null : r.trace[3*k]]);
    r.turn = { tick:r.tick, cell, jet, shift, mean, cells, links:r.links,
      live:[[actual,angle],[reversed,reversedAngle]], ...(received && {received}) };
  });
}
