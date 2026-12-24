import { displayedPower } from './powerView.mjs';
import { fangPose } from './fangGeometry.mjs';
import { LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { FANG_REACH_RULES, MAX_TOOTH_REACH } from '../full-sim/js/classes/livingSurface.mjs';
import { BARB_RULES } from '../full-sim/js/engine/embedding.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { isThorn, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { caughtTooth, embeddedPose, liveEmbedding } from './embeddedView.mjs';

export const thornCharge = p => p.venomStock>0 ? .4+.6*p.venomStock/p.venom : 0;

// Paint the available reach *behind* rock and tissue. A projection is a
// search volume that stops at its first obstacle, never a blade through
// the neighboring animal. The inspector still measures the full envelope.
export function showTeeth(world, view, frame, read, focus, lights, paint, caught) {
  if (view.z < .84 || !(world.rules >= LOAD_RULES)) return;
  // A cell can be just off screen while its extended tip is visible.
  // Body bounds include the cell's radius (at most 12 in a body plan).
  const pad = world.rules >= FANG_REACH_RULES ? 12 * (MAX_TOOTH_REACH - 1) : 20;
  const hw = view.w / (2*view.z) + pad, hh = view.h / (2*view.z) + pad;
  const opacity = Math.min(1, (view.z - .84) * 2);
  let unsupported;
  for (const b of world.population) {
    const box = b.getBoundingBox?.();
    if (box) {
      const x = (box.minX+box.maxX)/2 - view.x, y = (box.minY+box.maxY)/2 - view.y;
      if (Math.abs(frame ? wrapDelta(x, frame.width) : x) > hw + box.width/2 ||
          Math.abs(frame ? wrapDelta(y, frame.height) : y) > hh + box.height/2) continue;
    }
    const shape = read(b);
    const held = world.embeddedTeeth?.get(b.id);
    const light = lights?.get(b.id);
    const power = displayedPower(world,b);
    for (let i=0; i<shape.massPoints.length; i++) {
      const p = shape.massPoints[i];
      const surface = isSurfaceThorn(p,world.rules);
      if (p.nodeType !== 0 && !surface) continue;
      const hold = p.embedded ? liveEmbedding(world, b, p) : held?.[i];
      const tooth = hold ? caughtTooth(shape, p, hold, world.rules) : fangPose(shape, p, world.rules, power?.[i] ?? 1);
      if (!tooth) continue;
      if (!tooth.tip) {
        unsupported ??= new Map();
        if (!unsupported.has(b)) unsupported.set(b,[]);
        unsupported.get(b)[i] = true;
        continue;
      }
      const { length, tip, ux, uy } = tooth;
      if (hold && caught) {
        const mark = embeddedPose(world, p, tooth, hold);
        if (mark) {
          mark.alpha = opacity * (focus && b !== focus && hold.id !== focus.id && !light ? .55 : 1);
          caught.push(mark);
        }
      }
      const lit = light && shape.massPoints[light.index] === p;
      const thorn = surface || isThorn(p);
      const shaft = world.rules >= BARB_RULES && !thorn ? hold?.shaft ?? .2 * p.radius : undefined;
      paint(p.pos, length, hold?.head ?? tip, Math.atan2(uy, ux), opacity * (focus && b !== focus && !light ? .55 : 1),
        lit ? 1-light.phase : 0, b.fouledFangs?.[i] ?? p.fouling ?? 0, p.edgeWear ?? 0,
        surface ? 0 : thorn ? thornCharge(p) : undefined, shaft);
    }
  }
  return unsupported;
}

export function canvasTooth(ctx, at, pos, length, tip, bearing, opacity, glow, fouling, wear, charge, shaft) {
  at(pos, length+tip, (dx, dy) => {
    const ux = Math.cos(bearing), uy = Math.sin(bearing);
    const x = pos.x + dx, y = pos.y + dy;
    const tx = x + length*ux, ty = y + length*uy;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * opacity;
    ctx.beginPath();
    const width = shaft ?? tip*.74;
    ctx.moveTo(x + uy*width, y - ux*width);
    if (shaft) ctx.lineTo(tx + uy*width, ty - ux*width);
    ctx.arc(tx, ty, tip, bearing-Math.PI/2, bearing+Math.PI/2);
    if (shaft) ctx.lineTo(tx - uy*width, ty + ux*width);
    ctx.lineTo(x - uy*width, y + ux*width);
    ctx.fillStyle = charge === undefined ? '#ab0d32' : charge ? '#be78ff' : '#ffefcb';
    ctx.fill();
    ctx.beginPath();
    if (shaft) ctx.arc(tx, ty, tip * .8, bearing-Math.PI/2, bearing+Math.PI/2);
    else ctx.arc(tx, ty, tip * .8, 0, Math.PI*2);
    ctx.fillStyle = charge !== undefined ? charge ? '#f1ceff' : '#fffaf0' : glow ? '#fff4d2' : '#ff695c';
    ctx.fill();
    if (fouling) {
      ctx.globalAlpha *= fouling;
      ctx.fillStyle = '#f1bdff';
      ctx.fill();
      ctx.globalAlpha = alpha * opacity;
    }
    ctx.beginPath();
    ctx.arc(tx + tip*(.23*ux+.25*uy), ty + tip*(.23*uy-.25*ux), tip*.29, 0, Math.PI*2);
    ctx.fillStyle = '#fff4e2';
    ctx.fill();
    if (wear) {
      ctx.globalAlpha *= Math.sqrt(wear);
      ctx.beginPath();
      ctx.arc(tx,ty,tip*.76,bearing-1,bearing+1);
      ctx.strokeStyle = '#5b2c34';
      ctx.lineWidth = tip*.42;
      ctx.stroke();
    }
    ctx.globalAlpha = alpha;
  });
}

export function canvasVenom(ctx,p,z) {
  const load=p.venomLoad;
  const r=p.radius;
  ctx.save();
  ctx.globalAlpha *= Math.min(1,.2+1.4*Math.sqrt(load));
  ctx.fillStyle='#ff50b9';
  for (let i=0; i<6; i++) {
    const angle=Math.PI*i/3;
    ctx.beginPath();
    ctx.arc(p.pos.x+.63*r*Math.cos(angle),p.pos.y+.63*r*Math.sin(angle),
      Math.max(.62/z,(.09+.11*load)*r),0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}

// Marks stay inside the physical disk. The socket can remain strained
// after a tooth withdraws and can still be seen when projection is zero.
export function canvasSocket(ctx,p,unsupported,z) {
  const { x,y } = p.pos, r = p.radius;
  const alpha = ctx.globalAlpha;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(.13*r,.75/z);
  if (p.rootStrain > 0) {
    ctx.globalAlpha = alpha*Math.min(1,2*Math.sqrt(p.rootStrain));
    ctx.strokeStyle = '#ffce64';
    ctx.beginPath();
    ctx.moveTo(x-.45*r,y+.32*r);
    ctx.lineTo(x-.18*r,y+.53*r);
    ctx.lineTo(x,y+.29*r);
    ctx.lineTo(x+.18*r,y+.53*r);
    ctx.lineTo(x+.45*r,y+.32*r);
    ctx.stroke();
  }
  if (p.edgeWear > 0) {
    ctx.globalAlpha = alpha*Math.min(1,2*Math.sqrt(p.edgeWear));
    ctx.strokeStyle = '#fff2c1';
    ctx.beginPath();
    for (const u of [-.28,0,.28]) {
      ctx.moveTo(x+(u-.09)*r,y-.35*r);
      ctx.lineTo(x+(u+.09)*r,y-.59*r);
    }
    ctx.stroke();
  }
  if (p.toxinLoad > 0) {
    ctx.globalAlpha = alpha*Math.min(1,2*Math.sqrt(p.toxinLoad));
    ctx.fillStyle = '#c0ff45';
    ctx.beginPath();
    ctx.arc(x,y,r*(.2+.23*p.toxinLoad),0,Math.PI*2);
    ctx.fill();
  }
  if (unsupported || p.fangExtension === 0) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    if (unsupported) {
      ctx.moveTo(x-.3*r,y-.3*r);
      ctx.lineTo(x+.3*r,y+.3*r);
      ctx.moveTo(x-.3*r,y+.3*r);
      ctx.lineTo(x+.3*r,y-.3*r);
    } else ctx.arc(x,y,.24*r,0,Math.PI*2);
    ctx.strokeStyle = '#d4edff';
    ctx.stroke();
  }
  ctx.restore();
}
