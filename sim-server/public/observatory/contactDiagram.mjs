import { ARC_RULES } from '../full-sim/js/classes/shellRing.mjs';
import { LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';

// Draw the measured disks in a frame where the struck cell is on the
// right. Only rotate and uniformly scale. A bent joint cannot move a past
// contact. The arrow conveys direction, its length is a fixed screen cue.
export function contactDiagram(c, rules) {
  if (!c.pose) return '';
  const { fang, target, x, y, first, signed } = c.pose;
  const d = Math.hypot(x, y), tip = fang * c.tipRatio;
  if (!d) return '<p>The cell centers coincided. No direction was available.</p>';
  const ux = x / d, uy = -y / d;
  const overlap = !!tip && first < 0;
  const tx = Math.max(0, first) * ux, ty = Math.max(0, first) * uy;
  const left = Math.min(-fang, d - target, tx - tip);
  const right = Math.max(fang, d + target, tx + tip);
  const bottom = Math.max(fang, target, ty + tip);
  const top = Math.min(-fang, -target, ty - tip);
  const scale = Math.min(192 / (right - left), 98 / (bottom - top));
  if (!(scale > 0 && Number.isFinite(scale))) return '';
  const ax = 148 - scale * (right + left) / 2, ay = 64 - scale * (top + bottom) / 2;
  const bx = ax + d * scale;
  const cx = ax + tx * scale, cy = ay + ty * scale;
  const fmt = n => n.toFixed(2);
  const disk = (a,b,r,fill,stroke,sw=1.5) =>
    `<circle cx="${fmt(a)}" cy="${fmt(b)}" r="${fmt(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const guide = (a,b,e,f) => `<path d="M${fmt(a)} ${fmt(b)}L${fmt(e)} ${fmt(f)}" stroke="#e3ecff" stroke-opacity=".7" stroke-dasharray="3 3" fill="none"/>`;
  let projection = '', arrow = '', mark = '', patch = '', span = '';
  if (tip) {
    projection = guide(ax,ay,cx,cy) + disk(cx,cy,tip*scale,'#ffc96833','#ffcd76',2);
    if (!overlap) projection += guide(cx,cy,bx,ay);
  }
  if (!overlap) {
    // The core fallback uses the line of centers. It does not define a
    // unique point in two overlapping disks, so omit the contact marker.
    const nx = tip ? (d - tx) / (target + tip) : 1;
    const ny = tip ? -ty / (target + tip) : 0;
    const mx = bx - target * nx * scale, my = ay - target * ny * scale;
    if (rules>=ARC_RULES && c.load?.width>0) {
      // The orientation belongs to the measured contact. The body and
      // material may have rotated by the time the observer sees the arc.
      const center=Math.atan2(-ny,-nx), radius=target*scale*.82;
      const sweep=Math.min(Math.PI,c.load.width/target);
      const degrees=sweep*180/Math.PI;
      const end=a=>fmt(bx+radius*Math.cos(a))+' '+fmt(ay+radius*Math.sin(a));
      const path='M'+end(center-sweep/2)+'A'+fmt(radius)+' '+fmt(radius)+' 0 0 1 '+end(center+sweep/2);
      span=' Copper marks the contact arc ('+(degrees<.05?'&lt;0.1':degrees.toFixed(1))+'°).';
      patch='<path d="'+path+'" stroke="#ffab72" stroke-width="4" fill="none"/>';
    }
    if (tip) mark = disk(mx,my,3.5,'white','#091526',1.5);
    if (signed) {
      const dx = -ny * Math.sign(signed), dy = nx * Math.sign(signed);
      // Keep the arrowhead inside the panel at glancing contacts.
      const end = Math.min(26, (dy > 0 ? 121-my : my-7) / (Math.abs(dy) || 1e-6));
      const tail = Math.min(17, (dy > 0 ? my-6 : 122-my) / (Math.abs(dy) || 1e-6));
      const ex = mx + end * dx, ey = my + end * dy;
      const point = (u,v) => fmt(u) + ' ' + fmt(v);
      const path = 'M' + point(mx-tail*dx,my-tail*dy) + 'L' + point(ex,ey) +
        'm' + point(-7*dx+5*dy,-7*dy-5*dx) + 'L' + point(ex,ey) +
        'l' + point(-7*dx-5*dy,-7*dy+5*dx);
      arrow = `<path d="${path}" stroke="#07111e" stroke-width="5" fill="none"/>
        <path d="${path}" stroke="#75f6d3" stroke-width="2.4" fill="none"/>`;
    }
  }
  const centers = rules < LOAD_RULES || !tip;
  const slide = centers ? 'Arrow shows relative sideways motion of the cell centers.' :
    c.load?.friction ? 'Arrow shows slip before friction.' : 'Arrow shows relative sliding.';
  const note = overlap ? 'The tip overlapped the target at the start of the contact check.' :
    (tip ? 'Gold ring shows the projected tip. ' : '') +
    (arrow ? slide : centers ? 'No relative sideways motion of the cell centers.' : 'No sideways motion.');
  return `<figure class="contact-diagram">
    <svg viewBox="0 0 296 128" role="img" aria-label="Fang on the left and struck cell on the right at contact">
      <text x="8" y="68" fill="#ffae94">Fang</text><text x="288" y="68" fill="#a6dfff" text-anchor="end">Target</text>
      ${disk(ax,ay,fang*scale,'#ff896333','#ff987b')}
      ${disk(bx,ay,target*scale,'#81c3ff2b','#94cff6')}
      ${projection}${patch}
      ${disk(ax,ay,2,'#ffad8c','none')}${disk(bx,ay,2,'#bfe0ff','none')}
      ${arrow}${mark}
    </svg>
    <figcaption>${note}${span}</figcaption></figure>`;
}
