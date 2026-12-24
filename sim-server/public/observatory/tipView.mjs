import { NodeType } from '../full-sim/js/classes/constants.js';
import { WEAPON_RULES, SURFACE_THORN_RULES, isThorn, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { socketAngle } from '../full-sim/js/engine/fangMechanics.mjs';
import { makeShapeReader } from './displayGeometry.mjs';
import { displayedPower } from './powerView.mjs';
import { visibleFang } from './fangGeometry.mjs';

export const tipChoices = [
  ['angledFang','Fang bent 30° or more'],
  ['facingFangs','Fangs facing each other'],
  ['thorn','Thorn'],
  ['surfaceThorn','Projected surface thorn'],
  ['dryThorn','Thorn without venom production'],
  ['chargedThorn','Thorn holding venom'],
  ['venomLoad','Tissue hit by venom'],
];
export const tipKeys = new Set(tipChoices.map(([key])=>key));
const read = makeShapeReader();

// Same orientation test as the contact study. The gap is the distance
// between the surfaces of the two rounded tips at the present extension.
// There need not be prey nearby or even an unobstructed line between them.
export function facingTips(world,body,angleOnly=false) {
  if (!(world.rules>=WEAPON_RULES)) return;
  const shape = read(body), power = displayedPower(world,body);
  const tips = [];
  let best;
  for (let i=0; i<shape.massPoints.length; i++) {
    const p = shape.massPoints[i];
    if (p.nodeType!==NodeType.PREDATOR || isThorn(p)) continue;
    if (angleOnly && !(Math.abs(socketAngle(p,world.rules)) >= Math.PI/6)) continue;
    const t = visibleFang(shape,p,world.rules,power?.[i] ?? 1);
    if (!t) continue;
    if (angleOnly) return true;
    const {x,y} = p.pos;
    const tx=x+t.ux*t.length, ty=y+t.uy*t.length;
    for (const a of tips) {
      const dx=x-a.x, dy=y-a.y;
      const dot=t.ux*a.ux+t.uy*a.uy;
      if (dot>-.5 || dx*t.ux+dy*t.uy>=0 || dx*a.ux+dy*a.uy<=0) continue;
      const gap = Math.max(0,Math.hypot(tx-a.tx,ty-a.ty)-t.tip-a.tip);
      if (!best || gap<best.gap)
        best={a:a.cell,b:i+1,gap,angle:Math.acos(Math.max(-1,dot))*180/Math.PI};
    }
    tips.push({cell:i+1,x,y,tx,ty,ux:t.ux,uy:t.uy,tip:t.tip});
  }
  return best;
}

function matches(key,thorn,venom,stock,load) {
  if (key==='thorn') return thorn;
  if (key==='dryThorn') return thorn && !venom;
  if (key==='chargedThorn') return thorn && stock>0;
  return key==='venomLoad' && load>0;
}

export function tipMatch(world,body,key) {
  if (!(world.rules>=WEAPON_RULES)) return false;
  if (key==='facingFangs' || key==='angledFang') return !!facingTips(world,body,key==='angledFang');
  if (key==='surfaceThorn') {
    if (!(world.rules>=SURFACE_THORN_RULES) || (world.buffers && !body.weaponState)) return false;
    // The general thorn filters include inactive and unsupported tips.
    // This choice should take the camera to a point that actually projects.
    const shape=read(body), power=displayedPower(world,body);
    return shape.massPoints.some((p,i)=>isSurfaceThorn(p,world.rules) &&
      visibleFang(shape,p,world.rules,power?.[i] ?? 1));
  }
  if (world.buffers) {
    const row=body.weaponState;
    if (row) for (let k=1;k<row.length;k+=6)
      if (matches(key,row[k+2],row[k+3],row[k+4],row[k+5])) return true;
    return false;
  }
  return body.massPoints.some(p=>{
    const surface=isSurfaceThorn(p,world.rules);
    return !p.detached && matches(key,surface || isThorn(p),surface ? 0 : p.venom,
      surface ? 0 : p.venomStock,p.venomLoad);
  });
}
