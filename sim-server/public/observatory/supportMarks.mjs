// Draw only the selected animal, in the water canvas's CSS-pixel frame.
// Translate the whole mesh across a seam, never the ends of a spring
// separately. That also keeps the marks out of letterboxed water.
import { chart, images } from './viewImages.mjs';

const fixed = n => n.toFixed(2);
const xy = (x, y) => fixed(x) + ' ' + fixed(y);

export function plotSupport(layer, world, view, body, mark) {
  if (!body || !mark) {
    if (!layer.hidden) for (const path of layer.firstElementChild.children) path.setAttribute('d', '');
    layer.hidden = true;
    return;
  }
  const { x, y, w, h, z } = view;
  const frame = chart(world, view), box = body.getBoundingBox();
  const pad = 12 / z;
  const paths = ['', '', '']; // retained, shed, expiring
  const points = body.massPoints.map((p, i) => {
    const kind = i === mark.index ? 2 : mark.lost.has(i) ? 1 : 0;
    return { x: (p.pos.x - x) * z + w / 2, y: (p.pos.y - y) * z + h / 2,
      r: p.radius * z + (kind === 2 ? 4 : 1.5), kind };
  });
  images(frame, box.minX - pad, box.minY - pad, box.maxX + pad, box.maxY + pad, (u, v) => {
    const dx = u * z, dy = v * z;
    for (const p of points) {
      const X = p.x + dx, Y = p.y + dy, r = p.r;
      const arc = 'A' + xy(r,r) + ' 0 1 0 ';
      paths[p.kind] += 'M' + xy(X-r,Y) + arc + xy(X+r,Y) + arc + xy(X-r,Y);
      if (p.kind === 2) {
        // Short sight marks pick out the tested cell even without color.
        for (const d of [-1,1])
          paths[2] += 'M' + xy(X+d*(r+2),Y) + 'h' + 4*d + 'M' + xy(X,Y+d*(r+2)) + 'v' + 4*d;
      }
    }
    // Only the visible gap between the two rings. Leave the workings of
    // mouths, eyes and motors visible, including on a compressed branch.
    for (const [a, b] of mark.links) {
      const p = points[a], q = points[b];
      if (!p.kind || !q.kind) continue;
      const vx = q.x - p.x, vy = q.y - p.y, length = Math.hypot(vx, vy);
      if (length <= p.r + q.r) continue;
      paths[1] += 'M' + xy(dx + p.x + vx * p.r / length, dy + p.y + vy * p.r / length)
        + 'L' + xy(dx + q.x - vx * q.r / length, dy + q.y - vy * q.r / length);
    }
  });
  const svg = layer.firstElementChild;
  const clipX = frame ? Math.max(0, (w - z * world.width) / 2) : 0;
  const clipY = frame ? Math.max(0, (h - z * world.height) / 2) : 0;
  svg.style.clipPath = 'inset(' + clipY + 'px ' + clipX + 'px)';
  for (let i = 0; i < paths.length; i++) {
    svg.children[2 * i].setAttribute('d', paths[i]);
    svg.children[2 * i + 1].setAttribute('d', paths[i]);
  }
  layer.hidden = false;
}
