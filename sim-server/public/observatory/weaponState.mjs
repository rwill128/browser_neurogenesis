import { NodeType } from '../full-sim/js/classes/constants.js';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';

// A locus can carry an angle and thorn allele even in a neuron. The view
// records only expressed anatomy and any venom received by a living cell.
export function recordWeapon(row,slot,i,p) {
  const angle = p.nodeType === NodeType.PREDATOR ? p.fangAngle ?? 0 : 0;
  const thorn = isThorn(p);
  if (angle || thorn || p.venomLoad > 0) {
    row ??= [slot];
    row.push(i,angle,thorn,thorn ? p.venom ?? 0 : 0,thorn ? p.venomStock ?? 0 : 0,p.venomLoad ?? 0);
  }
  return row;
}

const fraction = v => Number.isFinite(v) && v >= 0 && v <= 1;
export function readWeaponRow(row,count,role) {
  if (!Array.isArray(row) || row.length < 7 || row.length > 1+count*6 || (row.length-1)%6)
    throw Error('Invalid thorn state.');
  let last=-1;
  for (let k=1; k<row.length; k+=6) {
    const i=row[k], angle=row[k+1], thorn=row[k+2], venom=row[k+3], stock=row[k+4], load=row[k+5];
    if (!Number.isSafeInteger(i) || i<=last || i>=count || typeof thorn!=='boolean' ||
        !Number.isFinite(angle) || Math.abs(angle)>Math.PI || !fraction(venom) ||
        !fraction(stock) || stock>venom || !fraction(load) || (!thorn && venom>0) ||
        ((thorn || angle) ? role(i)!==NodeType.PREDATOR : !load))
      throw Error('Invalid thorn state.');
    last=i;
  }
  return row;
}

export function readWeaponPoint(p,i,row,k) {
  if (row && row[k]===i) {
    p.fangAngle=row[k+1];
    p.thorn=row[k+2];
    p.venom=row[k+3];
    p.venomStock=row[k+4];
    p.venomLoad=row[k+5];
    return k+6;
  }
  if (p.fangAngle!==undefined)
    p.fangAngle=p.thorn=p.venom=p.venomStock=p.venomLoad=undefined;
  return k;
}

export function recordedThorn(row,i) {
  if (row) for (let k=1; k<row.length && row[k]<=i; k+=6)
    if (row[k]===i) return row[k+2];
  return false;
}
