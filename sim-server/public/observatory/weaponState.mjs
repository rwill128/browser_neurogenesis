import { NodeType } from '../full-sim/js/classes/constants.js';
import { packFang, readFangStrength } from './fangGeometry.mjs';
import { isThorn, isSurfaceThorn, SURFACE_THORN_RULES, validFangBias } from '../full-sim/js/classes/weaponGenes.mjs';
import { JAW_RULES, validReach, validBend } from '../full-sim/js/classes/jawGenes.mjs';

export const recognizesKin = (p,rules) => !p.detached && (p.nodeType===NodeType.PREDATOR
  ? !p.thorn || rules>=SURFACE_THORN_RULES : isSurfaceThorn(p,rules));

// A locus can carry an angle and thorn allele even in a neuron. The view
// records only expressed anatomy and any venom received by a living cell.
export function recordWeapon(row,slot,i,p,rules,body,power) {
  const surface = isSurfaceThorn(p,rules);
  const angle = p.nodeType === NodeType.PREDATOR || surface ? p.fangAngle ?? 0 : 0;
  const thorn = surface || isThorn(p);
  // Host tissues already use both point scalars. Keep their normal data
  // intact and store the fixed tip's width separately from mobile sockets.
  let socket = angle;
  if (surface) socket = [angle,p.fangBias,readFangStrength(packFang(body,p,rules,power)) ?? 0];
  else if (rules >= JAW_RULES && p.nodeType === NodeType.PREDATOR && !thorn &&
      ((p.fangReach ?? 1) !== 1 || p.fangBend)) socket = [angle,p.fangReach ?? 1,p.fangBend ?? 0];
  if (socket || thorn || p.venomLoad > 0) {
    row ??= [slot];
    row.push(i,socket,thorn,thorn && !surface ? p.venom ?? 0 : 0,thorn && !surface ? p.venomStock ?? 0 : 0,p.venomLoad ?? 0);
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
    if (!Number.isSafeInteger(i) || i<=last || i>=count || typeof thorn!=='boolean')
      throw Error('Invalid thorn state.');
    const tuple=Array.isArray(socket), angle=tuple ? socket[0] : socket;
    const surface=tuple && thorn;
    if (tuple && (socket.length!==3 || (surface
        ? !isSurfaceThorn({nodeType:role(i),thorn,fangBias:socket[1]},rules) ||
          !validFangBias(socket[1]) || !fraction(socket[2]) || venom!==0
        : !(rules>=JAW_RULES) || !validReach(socket[1]) || !validBend(socket[2]))))
      throw Error('Invalid fang socket.');
    if (!Number.isFinite(angle) || Math.abs(angle)>Math.PI || !fraction(venom) ||
        !fraction(stock) || stock>venom || !fraction(load) || (!thorn && venom>0) ||
        (!surface && ((thorn || socket) ? role(i)!==NodeType.PREDATOR : !load)))
      throw Error('Invalid thorn state.');
    last=i;
  }
  return row;
}

export function readWeaponPoint(p,i,row,k) {
  if (p.fangBias!==undefined) {
    p.fangBias=undefined;
    // readPoint already loaded a new dedicated fang's strength.
    if (p.nodeType!==NodeType.PREDATOR) p.fangStrength=undefined;
  }
  if (row && row[k]===i) {
    const socket=row[k+1], tuple=Array.isArray(socket), moving=tuple && !row[k+2];
    if (tuple && !moving) {
      p.fangBias=socket[1];
      p.fangStrength=socket[2];
    }
    p.fangAngle=tuple ? socket[0] : socket;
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
