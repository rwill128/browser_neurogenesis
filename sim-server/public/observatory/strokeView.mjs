import { validStroke } from '../full-sim/js/engine/growthStroke.mjs';
import { strokeAddress, traceStrokes } from '../full-sim/js/engine/strokeField.mjs';

// The age gate and the paid-build cycle run on different clocks. An open
// window says nothing about whether this instruction has been visited.
export function strokeTiming(g, age) {
  if (!validStroke(g)) return '';
  if (!g.enabled) return 'Stroke off · ordinary growth';
  if (!Number.isSafeInteger(age) || age < 0) return 'Stroke enabled';
  if (age < g.onset) return 'Stroke waits until age ' + g.onset;
  if (age < g.onset + g.duration) return 'Stroke window open';
  return 'Stroke window closed · ordinary growth';
}

// Decode only the surviving outer address. A missing mirror, earlier row or
// entire build cannot be reconstructed from today's inherited instruction.
export function strokeCell(slot, mirror) {
  if (!Number.isSafeInteger(slot) || (mirror !== 0 && mirror !== 1)) return;
  const address = strokeAddress(slot);
  if (!address) return;
  const { sector, row, lane } = address;
  return {
    ray: sector + 1,
    step: row + 1,
    reflected: !!mirror,
    side: ['center', 'flank A', 'flank B'][lane],
  };
}

export function strokeLabel(cell) {
  return 'Ray ' + cell.ray + (cell.reflected ? ' reflected' : '') + ' · step ' + cell.step + ' · ' + cell.side;
}

// Use the solver's curve construction on a unit reference axis. Align all
// roots here, since the pose at each past construction is unknown.
const p1 = { pos: { x: 1, y: 0 } }, p2 = { pos: { x: -1, y: 0 } };
const axis = { massPoints: [p1, p2], springs: [{ p1, p2 }], getAveragePosition: () => ({ x: 0, y: 0 }) };
const fmt = (x) => Number(x.toFixed(2));
const degrees = (x) => Math.round(180 * x / Math.PI) + '°';

function diagram(g) {
  const lines = traceStrokes(axis, g);
  let left = 0, right = 0, top = 0, bottom = 0;
  for (const { path, anchor } of lines) {
    for (const p of path) {
      p.x -= anchor.pos.x;
      p.y -= anchor.pos.y;
      left = Math.min(left, p.x - p.width);
      right = Math.max(right, p.x + p.width);
      top = Math.min(top, p.y - p.width);
      bottom = Math.max(bottom, p.y + p.width);
    }
  }
  const scale = Math.min(126 / (right - left), 90 / (bottom - top));
  const x = (p) => fmt(71 + (p.x - (left + right) / 2) * scale);
  const y = (p) => fmt(53 + (p.y - (top + bottom) / 2) * scale);
  let ink = '', curves = '';
  for (const { path, flip } of lines) {
    const color = flip ? '#ffd378' : '#92f0ce';
    let wash = '', points = '', dots = '';
    for (const [i, p] of path.entries()) {
      const r = fmt(p.width * scale);
      wash += `<circle cx="${x(p)}" cy="${y(p)}" r="${r}"/>`;
      points += x(p) + ',' + y(p) + ' ';
      if (!i) continue;
      const a = path[i - 1];
      const dx = (p.y - a.y) / g.pitch, dy = (a.x - p.x) / g.pitch;
      const edge = (q, hand) => {
        const w = q.width * hand;
        const v = { x: q.x + dx * w, y: q.y + dy * w };
        return x(v) + ',' + y(v);
      };
      wash += `<polygon points="${edge(a, 1)} ${edge(p, 1)} ${edge(p, -1)} ${edge(a, -1)}"/>`;
      dots += `<circle cx="${x(p)}" cy="${y(p)}" r="1.75"/>`;
    }
    ink += `<g fill="${color}" opacity=".18">${wash}</g>`;
    curves += `<g fill="${color}"><polyline points="${points}" stroke="${color}" stroke-width="1.25" fill="none"/>${dots}</g>`;
  }
  const root = lines[0].path[0];
  const rays = g.reflect ? g.order + (g.order === 1 ? ' mirror pair' : ' mirror pairs') : g.order + (g.order === 1 ? ' ray' : ' rays');
  const stats = [
    rays,
    g.segments + (g.segments === 1 ? ' step' : ' steps') + ' × ' + fmt(g.pitch),
    'Base ' + degrees(g.angle),
    g.segments > 1 ? 'Turn ' + degrees(g.turn) + ' / step' : 'Width ' + fmt(g.pitch * g.width),
    'Taper × ' + fmt(g.taper),
  ];
  return `<svg role="img" aria-label="Stroke plan. ${stats.join('. ')}" viewBox="0 0 260 106" width="100%">
    <rect width="260" height="106" rx="7" fill="#091824"/>
    ${ink}${curves}<circle cx="${x(root)}" cy="${y(root)}" r="3" stroke="white" fill="#091824"/>
    <g font-size="11.5" fill="#dceaf3">${stats.map((s, i) => `<text x="146" y="${20 + i * 18}">${s}</text>`).join('')}</g>
  </svg>`;
}

export function strokePanel(g) {
  if (!validStroke(g)) return '';
  const window = g.enabled ? 'ages ' + g.onset + '–' + (g.onset + g.duration - 1) : 'disabled';
  return `<div class="brace-shape"><b>Inherited stroke · ${window}</b>
    ${diagram(g)}
    <small>Plan only. The white dot aligns the starting points. Actual cells depend on the body, space and energy.</small>
  </div>`;
}
