// A wound follows the exposed span of a real spring. Clip the two ends
// independently so a large cell cannot push the tear inside its neighbor.
// In compression there may be no visible span at all.
export function frayPose({ p1, p2, fray, frayAt }, z) {
  if (!(fray > 0) || z <= .48) return;
  const dx = p2.pos.x - p1.pos.x, dy = p2.pos.y - p1.pos.y;
  const length = Math.hypot(dx, dy);
  let half = .5 * (length - p1.radius - p2.radius);
  if (!(half * z > .5)) return;
  let t = (p1.radius + half) / length;
  if (frayAt !== undefined) {
    half = Math.min(half, Math.max(1.75/z, .85*Math.min(p1.radius,p2.radius)));
    t = Math.max(p1.radius+half, Math.min(length-p2.radius-half, frayAt*length)) / length;
  }
  const unit = Math.min(half, Math.max(.68 / z, Math.min(1.05, .54 * Math.min(p1.radius, p2.radius))));
  // The live recorder and packet readers share one display precision.
  const amount = Math.max(1, Math.round(255 * fray)) / 255;
  const alpha = Math.min(1, Math.sqrt(amount) * 1.8) * Math.min(1, (z - .48) * 2, 2 * half * z - 1);
  return { x: p1.pos.x + t * dx, y: p1.pos.y + t * dy,
    angle: Math.atan2(dy, dx), half, unit, amount, alpha };
}

// A thinning strand remains until separation. The two pairs of torn
// fibers splay farther out and recede toward their roots as wear rises.
export function canvasFray(ctx, { x, y, angle, half, unit, amount, alpha }, z, tint) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.lineTo(half, 0);
  ctx.lineWidth = 1.5 * (1 - .8 * alpha * amount);
  ctx.strokeStyle = tint;
  ctx.stroke();
  ctx.globalAlpha *= alpha;
  ctx.lineWidth = (1.5 - .84 * amount) * unit + .55 / z;
  ctx.strokeStyle = '#291426';
  ctx.stroke();
  ctx.lineWidth = Math.max(.66 / z, unit * (1 - .84 * amount));
  ctx.strokeStyle = '#ffdfa0';
  ctx.stroke();
  ctx.beginPath();
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const cut = .14 + .21 * amount + .11 * a * b + .04 * a;
    ctx.moveTo(.92 * a * half, b * .39 * unit);
    ctx.quadraticCurveTo(a * half * (.46 + .5 * cut), b * .32 * unit,
      a * half * cut, b * unit * (.57 + amount * (.97 - .24 * a * b)));
  }
  ctx.lineWidth = Math.max(.65 / z, .47 * unit);
  ctx.strokeStyle = '#ff6949';
  ctx.stroke();
  ctx.restore();
}
