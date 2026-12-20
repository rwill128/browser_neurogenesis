import { lineImages } from './viewImages.mjs';

const start = '#8cceff',
  first = '#ffd486',
  now = '#79f0ca';
const fmt = (n) => n.toLocaleString('en-US');
const lengths = (p, n) => (n / p.size).toFixed(2);

export function lifePath(world, body) {
  if (!body) return;
  if (!world.buffers) return body.observation?.path;
  if (world.selectedId === body.id) return world.development?.path;
}

export function pathSites(p) {
  if (!p) return;
  const sites = [];
  for (let i = 0; i < p.xy.length; i += 2)
    sites.push({ age: (i / 2) * p.stride, x: p.xy[i], y: p.xy[i + 1] });
  const mark = ([age, x, y], key) => sites.push({ age, x, y, key });
  if (p.first) mark(p.first, 'first');
  mark(p.peak, 'peak');
  mark([p.age, p.x, p.y], 'now');
  return sites.sort((a, b) => a.age - b.age);
}

export function pathPanel(p, pin) {
  if (!p) return '';
  const active = pin === 'life-path';
  return `<div class="life-path">
    <div class="sectionhead"><h3>Since birth</h3><small>Body lengths</small></div>
    <div class="path-stats"><span>Path length<b>${lengths(p, p.length)}</b></span><span>Farthest<b>${lengths(p, p.far)}</b></span>${p.first ? `<span>By first child<b>${lengths(p, p.first[3])}</b></span>` : ''}</div>
    <p>Each length is the original span of ${p.size.toFixed(1)} units. ${p.first ? 'The last two values show maximum distance from birth, now and at first child.' : 'Farthest is the maximum distance from birth.'} The path tracks the average cell position, including drift and changes in shape.</p>
    <button class="secondary" type="button" data-life-path aria-pressed="${active}">${active ? 'Return to organism' : 'Show life path'}</button>
    ${active ? `<p>Marks show age in ticks. The line samples every ${fmt(p.stride)} ticks. Distances use every tick.</p>` : ''}
    </div>`;
}

// Match the chart even when the selected endpoint becomes part of a
// coarser interval or a recording seeks back before the selected age.
export function trailInterval(p, age) {
  if (!p?.energy || !p.age) return;
  const t = Number.isSafeInteger(age) && age >= 0 && age <= p.age ? age : p.age;
  const start = Math.max(0, Math.ceil(t / p.stride) - 1) * p.stride;
  return { start, end: Math.min(start + p.stride, p.age) };
}

export function pathDrawing(world, camera, sites, p, label, trailAge = null) {
  const { w, h } = camera.view;
  const pts = sites.map((s) => ({ ...camera.screenPos(s), age: s.age, key: s.key }));
  const paths = ['', ''];
  const interval = trailInterval(p, trailAge);
  let selected = '';
  for (let i = 1; i < pts.length; i++) {
    const j = p.first && pts[i].age > p.first[0] ? 1 : 0;
    lineImages(world, camera.view, pts[i - 1], pts[i], (a, b) => {
      const segment = `M${a.x.toFixed(2)} ${a.y.toFixed(2)}L${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
      paths[j] += segment;
      if (interval && pts[i-1].age >= interval.start && pts[i].age <= interval.end)
        selected += segment;
    });
  }
  const stroke = (d, color, width) =>
    d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>` : '';
  const born = pts[0],
    latest = pts.at(-1),
    child = pts.find((q) => q.key === 'first'),
    peak = pts.find((q) => q.key === 'peak');
  const marks = [born, latest, child, peak].filter(Boolean);
  const boxes = marks.map((q) => ({ x: q.x - 9, y: q.y - 9, w: 18, h: 18 }));
  const tags = [],
    dots = [];
  const mark = (q, tone, text, r) => {
    if (!q || q.x < 0 || q.y < 0 || q.x > w || q.y > h) return;
    dots.push(
      `<circle cx="${q.x}" cy="${q.y}" r="${r}" fill="#081622" stroke="${tone}" stroke-width="2.3"/>`,
    );
    if (text) tags.push(label(boxes, q, text, tone, w, h));
  };
  const highlight = '#ffcf65';
  if (interval) {
    const a = pts.find(q => q.age === interval.start), b = pts.find(q => q.age === interval.end);
    mark(a, highlight, '', 5);
    mark(b, highlight, 'Age ' + fmt(interval.start) + '–' + fmt(interval.end), 5);
  }
  mark(born, start, 'Born · 0', 6);
  if (child) mark(child, first, 'First child · ' + fmt(child.age), 7);
  if (!marks.some((q) => q !== peak && Math.hypot(peak.x - q.x, peak.y - q.y) < 28))
    mark(peak, '#e2d2ff', 'Farthest · ' + fmt(peak.age), 4);
  mark(latest, now, 'Now · ' + fmt(latest.age), 5);
  return (
    stroke(paths.join(''), '#061421dd', 5.5) +
    stroke(paths[0], start, 2.5) +
    stroke(paths[1], now, 2.5) +
    stroke(selected, '#061421dd', 8) +
    stroke(selected, highlight, 4) +
    dots.join('') +
    tags.join('')
  );
}
