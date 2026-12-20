import { slot } from './sweepOrigins.mjs';

// Fit the rotation taking the pre-step spokes of a wounded cell to their
// actual post-impact positions. All intact meshes are locally unwrapped.
// Neither a drag impulse in prevPos nor a newly grown point is a rotation.
export function turnShell(body, p, scratch, index) {
  const prior = {grid:scratch.points, start:scratch.starts[index], end:scratch.starts[index+1]};
  const center = slot(prior,p);
  if (!center) return;
  let dot = 0, cross = 0, scale = 0;
  for (const s of body.springs) {
    const q = s.p1 === p ? s.p2 : s.p2 === p ? s.p1 : null;
    if (!q || q.detached || s.detached) continue;
    const before = slot(prior,q);
    if (!before) continue;
    const u = before.x0-center.x0, v = before.y0-center.y0;
    const x = q.pos.x-p.pos.x, y = q.pos.y-p.pos.y;
    dot += u*x + v*y;
    cross += u*y - v*x;
    scale += u*u + v*v;
  }
  if (dot*dot+cross*cross <= 1e-20 * scale*scale) return;
  const a = p.ring.angle + Math.atan2(cross,dot);
  p.ring.angle = a > Math.PI ? a-2*Math.PI : a < -Math.PI ? a+2*Math.PI : a;
}
