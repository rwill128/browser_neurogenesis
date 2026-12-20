import { NodeType as N } from './constants.js';

// The mesh stays unwrapped across joins. Each intact support contributes
// its outward unit vector, so stretching one link need not steer the eye.
// Opposing supports cancel smoothly. A lone cell has no preferred axis.
// Visit each joint at most once even when a body has many eyes.
export function aimEyes(body, directionality) {
  for (const p of body.massPoints) {
    if (p.nodeType !== N.EYE) continue;
    p.eyeAxisX = p.eyeAxisY = 0;
  }
  if (!directionality || !body.springs) return;
  for (const link of body.springs) {
    const a = link.p1, b = link.p2;
    if ((a.nodeType !== N.EYE && b.nodeType !== N.EYE) || link.detached || a.detached || b.detached) continue;
    const x = a.pos.x - b.pos.x, y = a.pos.y - b.pos.y;
    const length = Math.sqrt(x*x + y*y);
    if (!(length > 1e-8)) continue;
    if (a.nodeType === N.EYE) {
      a.eyeAxisX += x/length;
      a.eyeAxisY += y/length;
    }
    if (b.nodeType === N.EYE) {
      b.eyeAxisX -= x/length;
      b.eyeAxisY -= y/length;
    }
  }
  for (const p of body.massPoints) {
    if (p.nodeType !== N.EYE) continue;
    const scale = directionality / Math.max(1, Math.sqrt(p.eyeAxisX*p.eyeAxisX + p.eyeAxisY*p.eyeAxisY));
    p.eyeAxisX *= scale;
    p.eyeAxisY *= scale;
  }
}

// Integral mean of (1 + a cos θ)^8 over the circle, with s = a².
// The angular budget stays fixed under spatially uniform illumination.
// A narrower lobe gives up light behind the eye to collect more ahead.
function mean(s) {
  return 1 + s * (14 + s * (26.25 + s * (8.75 + s * (35/128))));
}

export function angularGain(ax, ay, dx, dy) {
  const lengthSq = dx*dx + dy*dy;
  if (!lengthSq || (!ax && !ay)) return 1;
  const base = Math.max(0, 1 + (ax*dx + ay*dy) / Math.sqrt(lengthSq));
  const square = base*base, fourth = square*square;
  return fourth*fourth / mean(ax*ax + ay*ay);
}
