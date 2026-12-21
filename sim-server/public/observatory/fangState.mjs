import { NodeType } from '../full-sim/js/classes/constants.js';
import { fangProjection } from '../full-sim/js/classes/fangControl.mjs';

// One sparse row per affected body. The plot and recordings need the
// extension and damage on the actual tooth, even when a different body
// is selected. Carry only a flag for stored toxin. The selected inspector
// receives exact concentrations, avoiding another float per living cell.
export function recordFang(row, slot, i, p) {
  const changed = p.fangExtension < 1 || p.edgeWear > 0 || p.rootStrain > 0 || p.toxinLoad > 0 || p.selfWound > 0;
  if (p.toxinStock > 0 || changed) {
    row ??= [slot,false];
    if (p.toxinStock > 0) row[1] = true;
    if (changed) row.push(i,fangProjection(p),p.edgeWear ?? 0,p.rootStrain ?? 0,p.toxinLoad ?? 0,p.selfWound ?? 0);
  }
  return row;
}
const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;

export function readFangRow(row, count, role) {
  if (!Array.isArray(row) || typeof row[1] !== 'boolean' || (!row[1] && row.length === 2) ||
      row.length > count*6+2 || (row.length-2)%6) throw Error('Invalid fang state.');
  let last = -1;
  for (let k=2; k<row.length; k+=6) {
    const i = row[k], extension = row[k+1], wear = row[k+2], strain = row[k+3], toxin = row[k+4], loss = row[k+5];
    if (!Number.isSafeInteger(i) || i<=last || i>=count || !fraction(extension) || !fraction(wear) ||
        !fraction(strain) || !fraction(toxin) || !Number.isFinite(loss) || loss<0 ||
        ((extension<1 || wear || strain || toxin) ? role(i)!==NodeType.PREDATOR : !loss))
      throw Error('Invalid fang state.');
    last = i;
  }
  return row;
}

// The same proxy or borrowed point can describe a different animal after
// seeking. Always clear a previous reading when the next row omits it.
export function readFangState(p, i, row, cursor) {
  if (row && row[cursor] === i) {
    p.fangExtension = row[cursor+1];
    p.edgeWear = row[cursor+2];
    p.rootStrain = row[cursor+3];
    p.toxinLoad = row[cursor+4];
    p.selfWound = row[cursor+5];
    return cursor+6;
  }
  if (p.fangExtension !== undefined)
    p.fangExtension = p.edgeWear = p.rootStrain = p.toxinLoad = p.selfWound = undefined;
  return cursor;
}
