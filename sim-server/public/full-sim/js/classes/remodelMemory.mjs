// The controller can survive the addition or loss of a channel. Reindex
// observations and sampled action pairs by the SAME unambiguous organ
// matches as the weights. New channels have no history. Hidden activations
// stay as originally observed. Never run a past state through a new brain.
export const REMAPPED = Symbol('remapped recurrent experience');

function vector(values, size) {
  return Array.isArray(values) && values.length === size;
}

export function remapExperience(nd, old, inputs, outputs) {
  const h = nd.hiddenLayerSize;
  if (!vector(nd.hiddenState, h) || !Array.isArray(nd.experienceBuffer)) return false;
  if (nd.previousHiddenState && !vector(nd.previousHiddenState, h)) return false;
  if (outputs.length % 2 || old.outputs.length % 2) return false;
  const destination = new Map();
  for (let i = 0; i < outputs.length; i += 2) {
    const j = outputs[i];
    if (j == null && outputs[i + 1] == null) continue;
    // Discard both halves of a lost or ambiguous mean / scale pair.
    if (
      !Number.isInteger(j) ||
      j < 0 ||
      j >= old.outputs.length ||
      j % 2 ||
      outputs[i + 1] !== j + 1 ||
      destination.has(j)
    )
      return false;
    destination.set(j, i);
  }
  function sensors(values) {
    if (!vector(values, old.inputs.length)) return null;
    const result = new Array(inputs.length);
    for (let i = 0; i < result.length; i++) {
      const j = inputs[i];
      result[i] = j == null ? 0 : values[j];
    }
    return result;
  }
  const pending = nd.pendingState == null ? null : sensors(nd.pendingState);
  if (nd.pendingState != null && (!pending || !nd.previousHiddenState)) return false;
  const actions = [];
  for (const a of nd.currentFrameActionDetails ?? []) {
    if (
      !a ||
      !Number.isInteger(a.outputIndex) ||
      a.outputIndex % 2 ||
      a.outputIndex < 0 ||
      a.outputIndex >= old.outputs.length
    )
      return false;
    const index = destination.get(a.outputIndex);
    if (index != null) actions.push({ ...a, outputIndex: index });
  }
  const history = [];
  for (const step of nd.experienceBuffer) {
    const state = sensors(step.state);
    if (
      !state ||
      !vector(step.prior, h) ||
      !vector(step.hidden, h) ||
      !vector(step.actionDetails, old.outputs.length / 2)
    )
      return false;
    const actionDetails = Array(outputs.length / 2).fill(null);
    for (const [from, to] of destination) {
      const a = step.actionDetails[from / 2];
      if (a && a.outputIndex !== from) return false;
      if (a) actionDetails[to / 2] = { ...a, outputIndex: to };
    }
    history.push({ ...step, state, actionDetails });
  }
  // Commit only after all shapes were validated. The next neural turn
  // finishes the outstanding reward using the original energy reading.
  nd.pendingState = pending;
  nd.currentFrameActionDetails = actions;
  nd.experienceBuffer = history;
  nd.currentFrameInputVectorWithLabels = [];
  nd.rawOutputs = null;
  return true;
}
