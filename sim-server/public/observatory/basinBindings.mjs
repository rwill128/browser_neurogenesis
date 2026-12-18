import config from '../full-sim/js/config.js';
import { runtimeState, syncRuntimeState } from '../full-sim/js/engine/runtimeState.js';

// A fluid identifies its basin for the lifetime of the run. Concurrent reads
// can suspend the same owner. Disposal must release it from *all* rollbacks,
// including a reader still waiting on a file or a recording writer.
const suspended = new WeakMap();

export function suspendBindings(fluid) {
  const owner = runtimeState.fluidField;
  const saved = suspended.get(owner) ?? {};
  if (owner) suspended.set(owner, saved);
  saved.state = { ...runtimeState };
  saved.settings = { ...config };
  // Claim the binding before region/reef validation can throw in createBasin.
  syncRuntimeState({ fluidField: fluid });
  return () => {
    if (runtimeState.fluidField !== fluid) {
      // A newer load may itself fail. Skip this discarded intermediate
      // without disturbing the active reader or retaining this basin.
      const next = suspended.get(fluid);
      if (next) next.previous = saved;
      return;
    }
    let prior = saved;
    while (prior.previous) prior = prior.previous;
    Object.assign(config, prior.settings);
    syncRuntimeState(prior.state);
  };
}

// A second load can suspend the first between creating its empty basin
// and installing the archive's mutation ledger.
export function restoreLedger(fluid, mutationStats) {
  const saved = suspended.get(fluid);
  if (saved) saved.state.mutationStats = mutationStats;
  if (runtimeState.fluidField === fluid) syncRuntimeState({ mutationStats });
}

export function releaseBindings(fluid) {
  const saved = suspended.get(fluid);
  if (saved) {
    saved.state = { fluidField: null, softBodyPopulation: [], mutationStats: {} };
    saved.settings = null;
    suspended.delete(fluid);
  }
}
