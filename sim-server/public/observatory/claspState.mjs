import { GRIP_COMBAT_RULES, validOpenCombat } from './gripHistory.mjs';
import { CLASP_RULES, MAX_CONDUCTANCE } from '../full-sim/js/classes/claspGenes.mjs';

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
const positive = x => Number.isFinite(x) && x >= 0;

// Verify both endpoints after the living roster has been updated. On a
// recording, looking at cellCount avoids materialising any body geometry.
export function readClasps(rows, view, count) {
  if (rows === undefined) return;
  if (!(view.rules >= CLASP_RULES) || !Array.isArray(rows) || !rows.length || rows.length*2 > count)
    throw Error('Invalid clasp roster.');
  const busy = new Map();
  function available(id,i) {
    const body = view.living.get(id);
    if (!body || !Number.isSafeInteger(i) || i < 0 || i >= (body.cellCount ?? body.massPoints.length))
      return false;
    let sites = busy.get(id);
    if (!sites) busy.set(id, sites = new Set());
    if (sites.has(i)) return false;
    sites.add(i);
    return true;
  }
  for (const r of rows) {
    if (!r || !Number.isSafeInteger(r.a) || !Number.isSafeInteger(r.b) || r.a === r.b || !available(r.a,r.i) || !available(r.b,r.j) ||
        !Number.isSafeInteger(r.age) || r.age < 1 || r.age > view.tick || !fraction(r.match) || !fraction(r.conductance) ||
        r.conductance > MAX_CONDUCTANCE || !fraction(r.tension) || !positive(r.forward) || !positive(r.backward) ||
        !Number.isFinite(r.flow) || r.flow > r.forward || -r.flow > r.backward ||
        !positive(r.cleanA) || !positive(r.cleanB) || !fraction(r.scrubA) || !fraction(r.scrubB) ||
        r.scrubA > r.cleanA || r.scrubB > r.cleanB)
      throw Error('Invalid clasp state.');
    if (r.wounded!==undefined && (!(view.rules>=GRIP_COMBAT_RULES) || r.wounded!==true) ||
        view.rules>=GRIP_COMBAT_RULES && !validOpenCombat(view.living.get(r.a),view.living.get(r.b),view.tick,!!r.wounded))
      throw Error('Invalid wounded pair.');
  }
  return rows;
}

export function readArmorRow(row,count) {
  if (!Array.isArray(row) || row.length < 3 || row.length > 1+count*2 || !(row.length%2))
    throw Error('Invalid hardened tissue.');
  let last = -1;
  for (let k=1; k<row.length; k+=2) {
    const i=row[k];
    if (!Number.isSafeInteger(i) || i<=last || i>=count || !fraction(row[k+1]) || !row[k+1])
      throw Error('Invalid hardened tissue.');
    last=i;
  }
  return row;
}

export function readArmorPoint(p,i,row,k) {
  if (row && row[k] === i) {
    p.reactionArmor=row[k+1];
    return k+2;
  }
  p.reactionArmor=undefined;
  return k;
}
