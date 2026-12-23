import { rowOf } from '../full-sim/js/engine/organPattern.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';

// Stable display vocabulary shared by the simulation and its detached viewer.
export const nodeNames = [
  'Fang',
  'Mouth',
  'Chloroplast',
  'Neuron',
  'Emitter',
  'Swimmer',
  'Eye',
  'Jet',
  'Attractor',
  'Repulsor',
  'Foot',
];

const colors = [
  '#ff917a',
  '#ffd479',
  '#bde978',
  '#c1a6ff',
  '#fd93c6',
  '#6aeaca',
  '#91d7ff',
  '#779bff',
  '#f1b78d',
  '#d8def0',
  '#ffac46',
];

export function tissueColor(role) {
  return colors[role] ?? '#b1c5da';
}

export const thornColor = p => p.venomStock > 0 ? '#cb80ff' : '#ffefcb';
export const tissueName = p => isThorn(p) ? 'Thorn' : nodeNames[p.nodeType];
export const pointColor = p => isThorn(p) ? thornColor(p) : tissueColor(p.nodeType);

// Compare only sites retained at the same position and the same inherited
// locus in a direct birth. A replacement arm does not count as a new role
// at the old site. Pollen can exchange organs independently of the frame.
export function repeatedChanges(parent, child) {
  const changes = [], rows = [];
  if (child.pollenParentId != null) return changes;
  for (const q of child.blueprintPoints) {
    if (!q.organRepeat || !q.policyLocus) continue;
    const p = parent.blueprintPoints.find(p => p.policyLocus === q.policyLocus && p.frameSite === q.frameSite);
    if (!p?.organRepeat) continue;
    const row = rowOf(q);
    if (q.segmentSite && (!p.segmentSite || rowOf(p) !== row)) continue;
    const oldRole = tissueName(p), newRole = tissueName(q);
    if (oldRole === newRole) continue;
    const record = rows[row] ??= { row, oldRole, newRole, from:p.nodeType, to:q.nodeType, copies:0 };
    if (++record.copies === 2) changes.push(record);
  }
  return changes;
}
