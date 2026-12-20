import {
  LATE_POLICY_RULES,
  snapshotPolicy,
} from "../full-sim/js/classes/policySnapshot.mjs";

export const inheritanceTreatment = [
  "Test parental learning",
  "Both copies start with the same inherited blueprint. Before the first neuron grows, the second drops the learned changes carried by the parent. Both can learn from their own experience.",
  "Without parental learning",
  "first controllers tested",
];

// Bounds on feedback and mutation can depend on the live weights.
// Compare the actual baseline after expression, including local neurons.
// This stays inside the worker. Only the result travels with the replay.
export function compareInnate() {
  let first;
  const same = (a, b) =>
    a === b ||
    (a?.length === b?.length && a.every((v, i) => Object.is(v, b[i])));
  return (nd) => {
    const next = snapshotPolicy(nd).template;
    if (!first) {
      first = next;
      return true;
    }
    return (
      first.hidden === next.hidden &&
      ["inputs", "outputs", "origins", "proofs", "innate"].every((k) =>
        same(first[k], next[k]),
      )
    );
  };
}

// The chosen parent can be dead by the time this animal grows a neuron.
// Only the detached snapshot can participate. Its immutable prefix contains
// the innate core, motors and local rows. An empty suffix decodes as zero
// learned sensory connections, including products.
export function firstController(w, body, baseline, mark, checkInnate) {
  const saved = body.latePolicy;
  if (w.rules < LATE_POLICY_RULES || !saved || body.brain?.brainNode)
    throw new Error(
      "Choose an animal still waiting to express a parent’s neural weights.",
    );
  const donor = body.policyParentId;
  let receipt, thrust;
  return {
    begin() {
      if (baseline)
        body.latePolicy = {
          template: saved.template,
          live: saved.template.innate.slice(),
        };
    },
    push(p, x, y) {
      if (x || y)
        (thrust ??= []).push([
          body.massPoints.indexOf(p) + 1,
          p.pos.x,
          p.pos.y,
          x,
          y,
        ]);
    },
    sample(dead) {
      const brain = !dead && body.brain?.brainNode;
      const nd = brain?.neuronData;
      if (!receipt && nd?.latePolicyAge !== undefined) {
        receipt = {
          tick: w.tick,
          age: nd.latePolicyAge,
          count: nd.inheritedParameters,
          shift: nd.inheritedLearning,
          ...(checkInnate && { sameInnate: checkInnate(nd) }),
        };
        if (baseline) mark();
      }
      const data = {
        cell: brain ? body.massPoints.indexOf(brain) + 1 : 0,
        updates: nd?.learningUpdates ?? 0,
        ...(thrust && { thrust }),
      };
      thrust = undefined;
      return data;
    },
    close() {
      if (baseline && body.latePolicy) body.latePolicy = saved;
    },
    result() {
      return { donor, receipt };
    },
  };
}
