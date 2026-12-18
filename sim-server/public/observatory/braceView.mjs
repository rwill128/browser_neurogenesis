import { nodeNames, tissueColor } from './tissues.mjs';

export const armColors = ['#66ebcb', '#e1b4ff'];
// Only ordinary slots use the inherited brace skew. Stroke flanks are
// staggered samples of a density field even when their origin says brace.
const PRIMARY = /^dev\/(site-[0-9]+-[0-9]+)\/(\d+)\/[0-4]\/0\/brace\//;

// Count a brace only when both original arms and their base are present.
// A mirrored cell can have unequal arms even in an old, centered program.
// An unfinished cell's current spring lengths are temporary.
function findBrace(body, site, index, result) {
  const point = body.massPoints[index];
  if (point === body.maturation?.active?.point || !point?.policyOrigin?.startsWith('dev/')) return false;
  const match = PRIMARY.exec(point.policyOrigin);
  if (!match || match[1] !== site.id || !(Number(match[2]) < body.growthProgramState.siteUses.get(site.id)))
    return false;
  let a, b;
  for (const spring of body.springs) {
    if (spring.p2 !== point) continue;
    if (!a) a = spring;
    else if (!b) b = spring;
    else return false;
  }
  if (
    !b ||
    a.p1 === b.p1 ||
    a.restLength === b.restLength ||
    !body.massPoints.includes(a.p1) ||
    !body.massPoints.includes(b.p1)
  )
    return false;
  for (const base of body.springs) {
    if ((base.p1 === a.p1 && base.p2 === b.p1) || (base.p1 === b.p1 && base.p2 === a.p1)) {
      if (result) {
        const { massPoints: p } = body;
        // Level the base with the apex above it in screen coordinates.
        // Recover the original face from r-s = 2 * skew * face * span.
        // Keep this material order even when a live arm stretches.
        if ((a.restLength - b.restLength) * site.braceSkew > 0) [a, b] = [b, a];
        result.push([index, p.indexOf(a.p1), p.indexOf(b.p1), a.restLength, b.restLength, base.restLength]);
      }
      return true;
    }
  }
  return false;
}

export function hasUnequalBrace(body) {
  const uses = body.growthProgramState?.siteUses;
  if (!uses?.size) return false;
  for (const op of body.growthGenome?.growthProgram ?? []) {
    if (op.op !== 'GROW' || !op.site?.braceSkew || !uses.get(op.site.id)) continue;
    for (let i = 0; i < body.massPoints.length; i++) if (findBrace(body, op.site, i)) return true;
  }
  return false;
}

export function inspectBraces(body, site, cells) {
  const braces = [];
  if (body.growthProgramState?.siteUses?.get(site.id))
    for (const i of cells) findBrace(body, site, i, braces);
  return { skew: site.braceSkew, braces };
}

// Lay the same two material supports horizontally in each picture. The
// three live distances include elastic strain. Only the other diagram uses
// unloaded lengths. Some strained triangles have no unloaded solution.
function triangle(a, b, d) {
  if (!(d > 0) || Math.abs(a - b) >= d || a + b <= d) return null;
  const x = (a * a - b * b + d * d) / (2 * d);
  return { x, y: Math.sqrt(Math.max(0, a * a - x * x)), d };
}
const distance = (p, q) => Math.hypot(p.pos.x - q.pos.x, p.pos.y - q.pos.y);
const pair = (a, b) =>
  `<b style="color:${armColors[0]}">${a.toFixed(3)}</b> · <b style="color:${armColors[1]}">${b.toFixed(3)}</b>`;
function comparison(entry, body) {
  if (!Array.isArray(entry) || entry.length !== 6 || !entry.every(Number.isFinite)) return '';
  const [index, i, j, a, b, d] = entry;
  const p = body.massPoints[index],
    left = body.massPoints[i],
    right = body.massPoints[j];
  if (!p || !left || !right) return '';
  const u = distance(p, left),
    v = distance(p, right),
    span = distance(left, right);
  const rest = triangle(a, b, d),
    live = triangle(u, v, span);
  const scale = 51 / Math.max(a, b, d, u, v, span);
  const draw = (shape) => {
    if (!shape) return '<small>No triangle fits</small>';
    const x0 = 57 - (shape.d * scale) / 2,
      x1 = x0 + shape.d * scale;
    const x = x0 + shape.x * scale,
      y = 61 - shape.y * scale;
    return `<svg viewBox="0 0 114 71" aria-hidden="true">
      <path d="M${x0} 61H${x1}L${x} ${y}Z" fill="#87ccd211" stroke="#465968" stroke-width="1.5"/>
      <path d="M${x0} 61L${x} ${y}" stroke="${armColors[0]}" stroke-width="2.5"/>
      <path d="M${x1} 61L${x} ${y}" stroke="${armColors[1]}" stroke-width="2.5"/>
      <g fill="#a0b9ca"><circle cx="${x0}" cy="61" r="3.3"/><circle cx="${x1}" cy="61" r="3.3"/></g>
      <circle cx="${x}" cy="${y}" r="5" stroke="#101f2a" stroke-width="1.4" fill="${tissueColor(p.nodeType)}"/>
    </svg>`;
  };
  return `<div class="brace-pair"><strong>${nodeNames[p.nodeType] ?? 'Cell'} · Cell ${index + 1}</strong>
    <div>Unloaded${draw(rest)}<span>${pair(a, b)}</span></div>
    <div>Now${draw(live)}<span>${pair(u, v)}</span></div>
    </div>`;
}

export function bracePanel(row, body) {
  if (!body || !Number.isFinite(row.skew) || !row.skew || !Array.isArray(row.braces)) return '';
  const offset = Math.abs(row.skew) * 100;
  const label = offset < 0.005 ? 'less than 0.005' : offset.toFixed(2);
  const [to, from] = row.skew < 0 ? ['left', 'right'] : ['right', 'left'];
  const copies = row.braces
    .filter((r) => row.cells.includes(r?.[0]))
    .map((r) => comparison(r, body))
    .join('');
  if (row.stroke && !copies) return '';
  return `<div class="brace-shape"><b>${row.stroke ? 'Ordinary growth · unequal arms' : 'Unequal arms'}</b>
   <small>During growth, the ${to} arm gains ${label}% of the base length from the ${from} arm.</small>
    ${copies || '<small>No intact mature primary brace in this selection.</small>'}
    ${copies ? '<small>Arm lengths in world units. Each pair shares a scale with the base held level.</small>' : ''}</div>`;
}

// Match both charts to the physical springs, stopping at the edges of the
// organ glyphs so even a selected eye or emitter remains legible.
export function markBraceArms(row, body, draw) {
  if (!Array.isArray(row.braces)) return;
  for (const r of row.braces) {
    if (!Array.isArray(r) || !row.cells.includes(r[0])) continue;
    const cell = body.massPoints[r[0]];
    if (!cell) continue;
    for (let i = 0; i < 2; i++) {
      const support = body.massPoints[r[i + 1]];
      if (!support) continue;
      markSpan(cell, support, armColors[i], draw);
    }
  }
}

export function markSpan(cell, support, color, draw) {
  const a = cell.pos,
    b = support.pos,
    dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const start = 1.25 * cell.radius,
    end = 1.25 * support.radius;
  if (!(length > start + end)) return;
  draw(
    a.x + (dx * start) / length,
    a.y + (dy * start) / length,
    b.x - (dx * end) / length,
    b.y - (dy * end) / length,
    color,
  );
}
