import { donorState } from './donor-state.mjs';
import { sameDormant } from '../full-sim/js/classes/dormantCore.mjs';
import { sameGene } from '../full-sim/js/classes/policySnapshot.mjs';
export {
  policySize, temporalCapacity, temporalSuffix, readTemporalSuffix, snapshotPolicy, unpackPolicy,
} from '../full-sim/js/classes/policySnapshot.mjs';

// A restored parent can emit another grain with a newly allocated but
// identical template. Use value equality within that donor so continuing
// across a save cannot change template IDs or the next file's bytes.
function sameTemplate(a, b) {
  const same = (x, y) => x === y || (x && y && x.length === y.length && x.every((value, i) => Object.is(value, y[i])));
  return a.hidden === b.hidden && a.controllerOrigin === b.controllerOrigin && sameDormant(a.dormant, b.dormant) &&
    same(a.inputs, b.inputs) && same(a.outputs, b.outputs) &&
    same(a.proofs, b.proofs) && same(a.origins, b.origins) && sameGene(a.temporal, b.temporal) && same(a.innate, b.innate);
}

export function policyTable(motes) {
  const rows = [], ids = new Map(), donors = new Map();
  for (const m of motes) {
    const source = m.policy?.template;
    if (!source || ids.has(source)) continue;
    const id = donorState(m.donor).record.id;
    let group = donors.get(id);
    if (!group) donors.set(id, group = []);
    let slot = group.find(i => sameTemplate(rows[i], source));
    if (slot === undefined) {
      slot = rows.push(source) - 1;
      group.push(slot);
    }
    ids.set(source, slot);
  }
  return { rows, ids };
}
