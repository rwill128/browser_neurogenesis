import trials from './jetReplayData.mjs';
import encounter from './thornReplayData.mjs';
const start = encounter.from;

const variants = [
  ['As recorded','#79f1de',''],
  ['Outlet blocked','#ffac7d','5 4'],
  ['Motor restored','#c2a4ff','1 5'],
];
const integer = n => n.toLocaleString('en-US');
const percent = n => Math.round(100*n) + '%';

export function output(i, tick) {
  const row = trials[i].motion[tick - start - 1];
  if (!row) return '—';
  return percent(row[0]) + ' → ' + percent(row[1]);
}

// Arrow along the measured recoil, in the world frame. Keep the tail
// outside the tissue. Vary arrow length with impulse, including at zoom.
export function push(i, tick, x, y, radius) {
  const row = trials[i].motion[tick - start - 1];
  if (!row) return '';
  const [, , dx, dy] = row, length = Math.hypot(dx,dy);
  if (!length) return '';
  const angle = Math.atan2(dy,dx)*180/Math.PI;
  const w = Math.min(.68,length*.47);
  return `<g transform="translate(${x} ${y}) rotate(${angle}) translate(${radius+.64} 0)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M0 0H${length}m-${w} -${w*.77}L${length} 0l-${w} ${w*.77}" stroke="#04212c" stroke-width=".49"/>
    <path d="M0 0H${length}m-${w} -${w*.77}L${length} 0l-${w} ${w*.77}" stroke="#ffffff" stroke-width=".23"/></g>`;
}

export function jetPaths(i, step) {
  const {hit,paths} = trials[i];
  const plot = [], labels = [];
  for (const [j,[label,color,dash]] of variants.entries()) {
    const path = paths[j].slice(0,step+1);
    const [dx,dy] = path.at(-1);
    // One scale and orientation for both panes, +y down as in the basin.
    const xy = ([x,y]) => [272+320*x,44+320*y];
    const [x,y] = xy([dx,dy]);
    const distance = Math.hypot(dx,dy).toFixed(3);
    plot.push(`<polyline fill="none" points="${path.map(xy).join(' ')}" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${dash}"/>
      <circle cx="${x}" cy="${y}" r="4" fill="${color}"/>`);
    labels.push(`<div style="color:${color}"><svg aria-hidden="true" viewBox="0 0 24 8"><path stroke="currentColor" stroke-width="3" stroke-dasharray="${dash}" stroke-linecap="round" d="M2 4H22"/></svg>${label}<b>${distance}</b></div>`);
  }
  return `<div class="tr-trace">
    <svg viewBox="0 0 320 204" aria-hidden="true">
      <defs><pattern id="grid${i}" x="16" y="12" width="32" height="32" patternUnits="userSpaceOnUse">
        <path d="M32 0H0V32" stroke="#35516c" fill="none"/></pattern></defs>
      <rect width="320" height="204" fill="url(#grid${i})"/>
      ${plot.reverse().join('')}
      <circle cx="272" cy="44" r="5" fill="#ffeab8"/>
      <text x="282" y="31" fill="#ffeab8" text-anchor="end" font-size="18">Hit</text>
    </svg>
    <div>Tick ${integer(hit+step)}</div>${labels.join('')}</div>`;
}

export function explainPaths(step) {
  if (step === 0) return 'The three trials in each pane start at the same puncture. Distances below show how far the child has moved from that point.';
  if (step <= 2) return 'Touch silenced the jet in both encounters. All three paths in each pane still coincide.';
  if (step <= 4) return 'The original jet fires against the drift. Without the grip, the jet is still silent and all three paths coincide.';
  if (step < 10) return 'Both jets are firing now. The orange trails show how far the child drifts when the jet pays for its strokes but the outlet is blocked.';
  return 'The jet slowed the child’s drift. In the original encounter it moved 0.618 units, compared with 0.767 with the outlet blocked and 0.436 with the motor restored. Its jet alone is 3.01 units across.';
}
