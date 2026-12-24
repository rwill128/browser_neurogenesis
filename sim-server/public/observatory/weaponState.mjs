import { NodeType } from '../full-sim/js/classes/constants.js';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { JAW_RULES, validReach, validBend } from '../full-sim/js/classes/jawGenes.mjs';

// A locus can carry an angle and thorn allele even in a neuron. The view
// records only expressed anatomy and any venom received by a living cell.
export function recordWeapon(row,slot,i,p,rules) {
  const angle = p.nodeType === NodeType.PREDATOR ? p.fangAngle ?? 0 : 0;
  const thorn = isThorn(p);
  // Preserve the sparse row stride for venom and thorn scans. Only a
  // mobile fang with a nonstandard reach or turn needs the extra values.
  const socket = rules >= JAW_RULES && p.nodeType === NodeType.PREDATOR && !thorn &&
    ((p.fangReach ?? 1) !== 1 || p.fangBend) ? [angle,p.fangReach ?? 1,p.fangBend ?? 0] : angle;
  if (socket || thorn || p.venomLoad > 0) {
    row ??= [slot];
    row.push(i,socket,thorn,thorn ? p.venom ?? 0 : 0,thorn ? p.venomStock ?? 0 : 0,p.venomLoad ?? 0);
  }
  return row;
}

const fraction = v => Number.isFinite(v) && v >= 0 && v <= 1;
export function readWeaponRow(row,count,role,rules) {
  if (!Array.isArray(row) || row.length < 7 || row.length > 1+count*6 || (row.length-1)%6)
    throw Error('Invalid thorn state.');
  let last=-1;
  for (let k=1; k<row.length; k+=6) {
    const i=row[k], socket=row[k+1], thorn=row[k+2], venom=row[k+3], stock=row[k+4], load=row[k+5];
    const moving=Array.isArray(socket), angle=moving ? socket[0] : socket;
    if (moving && (!(rules >= JAW_RULES) || thorn || socket.length!==3 ||
        !validReach(socket[1]) || !validBend(socket[2]))) throw Error('Invalid fang socket.');
    if (!Number.isSafeInteger(i) || i<=last || i>=count || typeof thorn!=='boolean' ||
        !Number.isFinite(angle) || Math.abs(angle)>Math.PI || !fraction(venom) ||
        !fraction(stock) || stock>venom || !fraction(load) || (!thorn && venom>0) ||
        ((thorn || socket) ? role(i)!==NodeType.PREDATOR : !load))
      throw Error('Invalid thorn state.');
    last=i;
  }
  return row;
}

export function readWeaponPoint(p,i,row,k) {
  if (row && row[k]===i) {
    const socket=row[k+1], moving=Array.isArray(socket);
    p.fangAngle=moving ? socket[0] : socket;
    p.fangReach=moving ? socket[1] : undefined;
    p.fangBend=moving ? socket[2] : undefined;
    p.thorn=row[k+2];
    p.venom=row[k+3];
    p.venomStock=row[k+4];
    p.venomLoad=row[k+5];
    return k+6;
  }
  if (p.fangAngle!==undefined)
    p.fangAngle=p.fangReach=p.fangBend=p.thorn=p.venom=p.venomStock=p.venomLoad=undefined;
  return k;
}

export function recordedThorn(row,i) {
  if (row) for (let k=1; k<row.length && row[k]<=i; k+=6)
    if (row[k]===i) return row[k+2];
  return false;
}
