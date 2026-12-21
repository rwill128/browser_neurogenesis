import { displayedPower } from './powerView.mjs';
import { CHIP_TICKS } from './biteFlow.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

// One impact, sampled at the solver's original point in the water. Fragment
// motion is illustrative. It cannot move a cell or turn into edible flotsam.
// Use measured tangential slip to bias the fan. Advancing or rewinding the
// camera never resamples a fragment or spends a simulation random number.
export function fragments(e, tick, emit) {
  const age = tick - e.tick;
  if (age < 0 || age >= CHIP_TICKS) return;
  const wear = Math.min(1, Math.sqrt(e.loss * e.width / e.radius));
  if (wear < .032) return;
  const count = Math.ceil(wear * (e.cleared ? 15 : 9));
  const t = (age+1) / CHIP_TICKS, travel = 1 - (1-t)**3;
  const angle = Math.atan2(-e.nx,e.ny);
  const slip = Math.tanh(3 * e.slip / e.radius);
  for (let i=0; i<count; i++) {
    const fraction = (i+.5) / count;
    const spin = ((e.tick*7 + e.order*13 + 11*i) % 17)/17;
    const side = fraction * 2 - 1;
    const run = (2.2+spin*3.6+wear*4.2) * travel * e.radius;
    const tangent = run * (side + .58*slip);
    const lift = run * (.19+.37*spin) * (1-.53*travel);
    const x = e.x + e.ny*tangent + e.nx*lift;
    const y = e.y - e.nx*tangent + e.ny*lift;
    const size = e.radius * (.060+.37*wear) * (.71+.85*spin) * (1-.6*t);
    emit(x, y, size, angle+side*(.6+travel*5), (1-t*t)*Math.min(1,wear*5));
  }
}

export function scatter(ctx, world, v, chips, pair) {
  if (!chips || v.z < 1.25) return false;
  let shown = false;
  ctx.save();
  function shard(x, y, size, angle, alpha) {
    const r = Math.min(10, size*v.z);
    if (r < .55) return;
    const px = v.w/2 + wrapDelta(x-v.x,world.width)*v.z;
    const py = v.h/2 + wrapDelta(y-v.y,world.height)*v.z;
    if (px < -r || py < -r || px > v.w+r || py > v.h+r) return;
    shown = true;
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(-r,0); ctx.lineTo(.41*r,-.6*r); ctx.lineTo(r,.25*r); ctx.lineTo(.12*r,.54*r);
    ctx.closePath();
    ctx.fillStyle = '#2a80ff';
    ctx.fill();
    ctx.lineWidth = .65;
    ctx.strokeStyle = '#142768';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r,0); ctx.lineTo(.41*r,-.6*r); ctx.lineTo(.9*r,.1*r);
    ctx.lineWidth = Math.min(2,r*.8);
    ctx.strokeStyle = '#b8f6ff';
    ctx.stroke();
    ctx.restore();
  }
  for (const e of chips) {
    if (pair && !((pair.a===e.a && pair.b===e.b) || (pair.a===e.b && pair.b===e.a))) continue;
    fragments(e,world.tick,shard);
  }
  ctx.restore();
  return shown;
}

// Leave the organ visible inside its true rim. The dark annulus is the
// shortfall relative to this animal's fullest cell, recomputed after
// circulation, growth and feeding. It carries no inferred damage history.
export function shadeReserves(ctx, world, v, drains, visible, read) {
  if (!drains || v.z < 1.25) return;
  ctx.save();
  for (const { id, levels } of drains) {
    const subject = visible.get(id);
    if (!subject) continue;
    const points = read(subject.body).massPoints;
    const power = displayedPower(world,subject.body);
    if (points.length !== levels.length) continue;
    const alpha = Math.min(1,(60-subject.age)/12);
    for (let i=0; i<levels.length; i++) {
      // Leave the inactive cell's pale seam visible.
      if (levels[i] >= .97 || power?.[i] === 0) continue;
      const p = points[i], r = .76*p.radius*v.z;
      if (r < 3) continue;
      const x = v.w/2 + wrapDelta(p.pos.x-v.x,world.width)*v.z;
      const y = v.h/2 + wrapDelta(p.pos.y-v.y,world.height)*v.z;
      const inner = r*Math.sqrt(levels[i]);
      ctx.globalAlpha = alpha*.78;
      ctx.beginPath();
      ctx.arc(x,y,(r+inner)/2,0,Math.PI*2);
      ctx.lineWidth = r-inner;
      ctx.strokeStyle = '#090e23';
      ctx.stroke();
      if (inner > .7 && r-inner > 1) {
        ctx.globalAlpha = alpha*.85;
        ctx.beginPath();
        ctx.arc(x,y,inner,0,Math.PI*2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#ffad81';
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
