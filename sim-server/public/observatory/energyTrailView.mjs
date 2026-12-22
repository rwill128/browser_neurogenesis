import { trailSamples } from './energyTrail.mjs';
import { icon } from './icons.mjs';

const ticks = n => n.toLocaleString('en-US');
const fmt = n => n === 0 ? '0' : n < .005 ? '&lt;0.01' :
  n >= 10000 ? n.toExponential(2) : n.toFixed(n < 100 ? 2 : 1);
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
const xy = n => +n.toFixed(3);

function interval(a, b) {
  // Loose food is the difference of two ledgers. A seed payment can leave
  // that difference a fraction of an ulp below the previous reading.
  const loose = Math.max(0, b.loose - a.loose), light = b.light - a.light;
  const seeds = b.seeds - a.seeds, prey = b.prey - a.prey;
  return {
    a, b, loose, light, seeds, prey, gross: loose + light + seeds + prey,
    upkeep: b.upkeep - a.upkeep, motion: b.motion - a.motion,
    transfer: b.transfer - a.transfer, distance: b.length - a.length,
    lost: (b.lost ?? 0) - (a.lost ?? 0), washing: (b.washing ?? 0) - (a.washing ?? 0),
    sent: (b.sent ?? 0) - (a.sent ?? 0), received: (b.received ?? 0) - (a.received ?? 0),
  };
}

// The last interval may be only one tick long. Use actual ages for both
// plots and hit targets. The upper scale is absolute energy, not % full.
function plot(samples, spans, selected) {
  const first = samples[0], last = samples.at(-1);
  const x = p => 256 * ((p.age - first.age) / (last.age - first.age));
  const peak = Math.max(...samples.map(p => Math.max(p.reserve, p.capacity))) || 1;
  const y = n => xy(55 - 49 * (n / peak));
  const line = key => samples.map(p => xy(x(p)) + ',' + y(p[key])).join(' ');
  const high = Math.max(...spans.map(s => Math.max(s.gross, s.upkeep))) || 1;
  const height = n => xy(21 * (n / high));
  const { a, b } = selected;
  let income = '', upkeep = '', targets = '', spill = '';
  for (const span of spans) {
    const start = x(span.a), width = x(span.b) - start;
    const inset = Math.min(1, width * .1);
    const base = 'M' + xy(start + inset) + ' 82h' + xy(width - inset * 2);
    if (span.gross) income += base + 'v-' + height(span.gross) + 'H' + xy(start + inset) + 'Z';
    if (span.lost) spill += 'M' + xy(start + inset) + ' ' + xy(82 - height(span.gross)) +
      'h' + xy(width - inset * 2) + 'v' + height(span.lost) + 'H' + xy(start + inset) + 'Z';
    if (span.upkeep) upkeep += base + 'v' + height(span.upkeep) + 'H' + xy(start + inset) + 'Z';
    const name = 'Age ' + ticks(span.a.age) + '–' + ticks(span.b.age) + ' ticks';
    targets += `<button type="button" data-trail-age="${span.b.age}" tabindex="-1" aria-pressed="${span === selected}"
      title="${name}" aria-label="${name}" style="flex-grow:${span.b.age - span.a.age}"></button>`;
  }
  // Direct selection has equivalent, full-size keyboard and touch controls
  // below. Avoid placing up to 64 additional stops in the page's tab order.
  return `<div class="trail-plot">
    <div class="trail-key"><span>Reserve</span><span>Capacity</span><span>↑ Intake</span><span>↓ Upkeep</span></div>
    <div class="trail-graph">
      <svg viewBox="0 0 256 108" preserveAspectRatio="none" role="img"
        aria-label="Age ${ticks(first.age)} to ${ticks(last.age)} ticks. Reserve and capacity from 0 to ${fmt(peak)}. Intake above and upkeep below the line, up to ${fmt(high)} energy per interval.">
        <rect x="${xy(x(a))}" width="${xy(x(b) - x(a))}" height="108" fill="#d2eaff" opacity=".1"/>
        <path d="M0 55H256M0 82H256" stroke="#3b536b"/>
        <polyline points="${line('capacity')}" fill="none" stroke="#b2c2d8" stroke-dasharray="4 3"/>
        <polyline points="${line('reserve')}" fill="none" stroke="var(--mint)" stroke-linejoin="round" stroke-width="2"/>
        <path d="${income}" fill="var(--trail-in)"/>
        ${spill ? `<path d="${spill}" fill="var(--trail-spill)"/>` : ''}
        <path d="${upkeep}" fill="var(--trail-out)"/>
        <path d="M${xy(x(b))} 3V106" stroke="#fff" opacity=".68"/>
        <circle cx="${xy(x(b))}" cy="${y(b.reserve)}" r="3" fill="white" stroke="#133433"/>
      </svg>
      <div class="trail-targets">${targets}</div>
    </div>
    <div class="trail-axis"><span>Age ${ticks(first.age)}</span><span>${ticks(last.age)} ticks</span></div>
    ${spill ? '<div class="trail-spill">Violet shows light lost at capacity</div>' : ''}
  </div>`;
}

function peaks(spans, selected) {
  const buttons = [];
  for (const [key,label] of [['sent','Sent'],['received','Received'],['lost','Light lost'],['washing','Cleaning']]) {
    const best = spans.reduce((a,b) => b[key] > a[key] ? b : a);
    if (!best[key]) continue;
    const target = 'Age ' + ticks(best.a.age) + '–' + ticks(best.b.age) + ' ticks';
    buttons.push(`<button type="button" data-trail-peak="${key}" data-trail-age="${best.b.age}"
      title="${target}" aria-label="Largest interval · ${label} ${fmt(best[key])} · ${target}"
      aria-pressed="${selected === best}">${label} <b>${fmt(best[key])}</b></button>`);
  }
  return buttons.length ? `<div class="trail-peaks"><span>Jump to largest interval total</span>${buttons.join('')}</div>` : '';
}

function step(span, label) {
  const target = span ? `data-trail-age="${span.b.age}"` : 'disabled';
  return `<button type="button" ${target} aria-label="${label} interval">${icon('right')}</button>`;
}

export function trailChart(samples, age = null, onMap = false, nectar = false) {
  if (!samples || samples.length < 2) return '';
  const spans = samples.slice(1).map((b, i) => interval(samples[i], b));
  // Decimation can merge a pinned interval into the next retained one.
  const pinned = Number.isSafeInteger(age) && age >= 0 && age <= samples.at(-1).age;
  const selected = pinned ? spans.find(s => s.b.age >= age) : spans.at(-1);
  const index = spans.indexOf(selected);
  const { a, b, gross, loose, seeds, light, prey, upkeep, motion, transfer, distance } = selected;
  const change = b.reserve - a.reserve;
  // Account for the residual without naming a cause. These counters
  // distinguish offspring reserves from the separate construction charge.
  const { lost, sent, received, washing } = selected;
  const other = change - gross + lost + upkeep + transfer + sent - received;
  return `<section class="block energy-trail" id="energyTrail" aria-label="Food and reserves">
    <div class="sectionhead"><h2>Food &amp; reserves</h2>
      <button type="button" data-trail-age="live" aria-pressed="${!pinned}">Latest</button>
    </div>
    ${plot(samples, spans, selected)}
    ${peaks(spans, selected)}
    <div class="trail-steps">${step(spans[index - 1], 'Previous')}
      <b>Age ${ticks(a.age)}–${ticks(b.age)} ticks</b>${step(spans[index + 1], 'Next')}
    </div>
    <div class="trail-balance"><span>Reserve</span><span>${fmt(a.reserve)} → ${fmt(b.reserve)}</span>
      <strong class="${change < 0 ? 'trail-loss' : ''}">${signed(change)}</strong>
    </div>
    <dl class="trail-ledger">
      <div><dt>↑ Intake</dt><dd>${fmt(gross)}</dd></div>
      <div><dt>↓ Upkeep</dt><dd>${fmt(upkeep)}</dd></div>
      <div><dt>${nectar ? 'Loose food &amp; nectar' : 'Loose food'}</dt><dd>${fmt(loose)}</dd></div>
      <div><dt>Light</dt><dd>${fmt(light)}</dd></div>
      <div><dt>Seeds</dt><dd>${fmt(seeds)}</dd></div>
      <div><dt>Prey</dt><dd>${fmt(prey)}</dd></div>
      ${b.lost !== undefined && b.light ? `<div><dt>Light lost at capacity</dt><dd>${signed(-lost)}</dd></div>` : ''}
      ${b.sent || b.received ? `<div><dt>Sent through pores</dt><dd>${signed(-sent)}</dd></div>
      <div><dt>Received through pores</dt><dd>${signed(received)}</dd></div>` : ''}
      <div><dt>Movement &amp; grip · in upkeep</dt><dd>${fmt(motion)}</dd></div>
      ${b.washing ? `<div><dt>Cleaning · in upkeep</dt><dd>${fmt(washing)}</dd></div>` : ''}
      <div><dt>To offspring &amp; seeds</dt><dd>${fmt(transfer)}</dd></div>
      <div><dt>Other reserve changes</dt><dd>${signed(Math.abs(other)<1e-8 ? 0 : other)}</dd></div>
      <div><dt>Distance traveled</dt><dd>${fmt(distance)} units</dd></div>
    </dl>
    <button class="secondary" type="button" data-trail-map aria-pressed="${onMap}">${onMap ? 'Hide interval on map' : 'Show interval on map'}</button>
    <small>${b.lost !== undefined ? 'Intake counts all light before losses. ' : ''}${b.sent || b.received ? 'Pore totals include all partners. ' : ''}Other changes include growth, storage, losses and birth costs. Distance includes drift. Bars total each interval.</small>
  </section>`;
}

export function energyTrailPanel(path, age = null, onMap = false, nectar = false) {
  return trailChart(trailSamples(path), age, onMap, nectar);
}
