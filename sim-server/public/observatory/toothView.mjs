import { displayedPower } from './powerView.mjs';
import { visibleFang } from './fangGeometry.mjs';
import { LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

// Paint the available reach *behind* rock and tissue. A projection is a
// search volume that stops at its first obstacle, never a blade through
// the neighboring animal. The inspector still measures the full envelope.
export function showTeeth(world, view, frame, read, focus, lights, paint) {
  if (view.z < .84 || !(world.rules >= LOAD_RULES)) return;
  const hw = view.w / (2*view.z) + 20, hh = view.h / (2*view.z) + 20;
  const opacity = Math.min(1, (view.z - .84) * 2);
  for (const b of world.population) {
    const box = b.getBoundingBox?.();
    if (box) {
      const x = (box.minX+box.maxX)/2 - view.x, y = (box.minY+box.maxY)/2 - view.y;
      if (Math.abs(frame ? wrapDelta(x, frame.width) : x) > hw + box.width/2 ||
          Math.abs(frame ? wrapDelta(y, frame.height) : y) > hh + box.height/2) continue;
    }
    const shape = read(b);
    const light = lights?.get(b.id);
    const power = displayedPower(world,b);
    for (let i=0; i<shape.massPoints.length; i++) {
      const p = shape.massPoints[i];
      if (p.nodeType !== 0) continue;
      const tooth = visibleFang(shape, p, world.rules, power?.[i] ?? 1);
      if (!tooth) continue;
      const { length, tip, ux, uy } = tooth;
      const lit = light && shape.massPoints[light.index] === p;
      paint(p.pos, length, tip, Math.atan2(uy, ux), opacity * (focus && b !== focus && !light ? .55 : 1),
        lit ? 1-light.phase : 0, b.fouledFangs?.[i] ?? p.fouling ?? 0);
    }
  }
}

export function canvasTooth(ctx, at, pos, length, tip, bearing, opacity, glow, fouling) {
  at(pos, length+tip, (dx, dy) => {
    const ux = Math.cos(bearing), uy = Math.sin(bearing);
    const x = pos.x + dx, y = pos.y + dy;
    const tx = x + length*ux, ty = y + length*uy;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * opacity;
    ctx.beginPath();
    ctx.moveTo(x + uy*tip*.74, y - ux*tip*.74);
    ctx.arc(tx, ty, tip, bearing-Math.PI/2, bearing+Math.PI/2);
    ctx.lineTo(x - uy*tip*.74, y + ux*tip*.74);
    ctx.fillStyle = '#ab0d32';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tx, ty, tip * .8, 0, Math.PI*2);
    ctx.fillStyle = glow ? '#fff4d2' : '#ff695c';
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
    ctx.globalAlpha = alpha;
  });
}
