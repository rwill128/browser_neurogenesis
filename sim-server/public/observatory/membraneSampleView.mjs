import { POLARITY_RULES, TRACE_RULES, traceResponse } from '../full-sim/js/classes/foodScent.mjs';
import { arc, percent, placement, signal, validSites } from './traceSiteView.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { MEMBRANE_SENSE_RULES } from '../full-sim/js/classes/membraneSense.mjs';
import { icon } from './icons.mjs';
import { nodeNames } from './tissues.mjs';

// A single scale across animals and across time. Never stretch a flat
// response to the full color range just because the cells differ slightly.
const colors = ['#6555ae', '#558fed', '#34c7db', '#69e6b5', '#b6ed83', '#ffe483', '#ffcf82', '#ffbf88', '#ffb28f'];
export function tint(n) {
  const a = Math.min(7, Math.floor(n * 8)), t = n * 8 - a;
  const channel = (i, j) => parseInt(colors[i].slice(j, j + 2), 16);
  return 'rgb(' + [1, 3, 5].map(j => Math.round(channel(a, j) * (1 - t) + channel(a + 1, j) * t)).join(',') + ')';
}

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
const fixed = n => n.toFixed(2);
const label = (c, i) => 'Cell ' + (i + 1) + ' · ' + nodeNames[c[0]];
// This pose belongs to the neural observation. The living animal may
// already have moved or shed a cell, even at the very same world tick.
export function membraneSignals(data, rules, tick, id, previous) {
  if (!(rules >= MEMBRANE_SENSE_RULES && Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(data?.tick) &&
        data.tick > 0 && data.tick <= tick)) return;
  const { cells, links } = data;
  if (!Array.isArray(cells) || !cells.length || cells.length > 256 ||
      !Array.isArray(links) || links.length > 1024) return;
  const sensed = [];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;

  for (const [i, cell] of cells.entries()) {
    if (!Array.isArray(cell) || cell.length !== 7) return;
    const [type, x, y, r, response, nutrient, depth] = cell;
    if (!(Number.isInteger(type) && nodeNames[type] && Number.isFinite(x) && Number.isFinite(y) &&
          Number.isFinite(r) && r > 0)) return;
    if (type === NodeType.EYE) {
      if (response !== null || nutrient !== null || depth !== null) return;
    } else {
      if (!fraction(response) || (depth !== null && !fraction(depth)) ||
          (nutrient !== null && !(Number.isFinite(nutrient) && nutrient >= 0 && nutrient <= 2))) return;
      sensed.push(i);
    }
    left = Math.min(left, x - r); right = Math.max(right, x + r);
    top = Math.min(top, y - r); bottom = Math.max(bottom, y + r);
  }
  if (!sensed.length || !links.every(pair => Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] &&
      pair.every(i => Number.isSafeInteger(i) && i >= 0 && i < cells.length))) return;
  // Persist a user-selected ordinal only within this arrangement of roles.
  // The miniature never reuses a preceding reading or looks up a live point.
  const key = id + '/' + cells.map(c => c[0]).join(',');
  const same = previous?.dataset?.sampleKey === key;
  const focus = same && previous.querySelector?.('button:focus-visible')?.dataset.stepCell;
  let picked = same ? Number(previous.dataset.picked) : -1;
  const { trace } = data;
  const available = rules >= TRACE_RULES && fraction(trace?.density) &&
    Array.isArray(trace.cells) && trace.cells.length === cells.length &&
    cells.every(([type],i) => {
      const sample = trace.cells[i];
      return type === NodeType.EYE ? sample === null :
        Array.isArray(sample) && sample.length === 3 && sample.every(fraction);
    });
  const polar = available && rules >= POLARITY_RULES && validSites(trace,rules);
  const chemical = available && (rules < POLARITY_RULES || polar) && !(same && previous.dataset.sense === 'nutrients');
  const valueAt = i => chemical ? trace.cells[i]?.[0] ?? null : cells[i][4];
  let peak = sensed[0], low = 1;
  for (const i of sensed) {
    if (valueAt(i) > valueAt(peak)) peak = i;
    low = Math.min(low,valueAt(i));
  }
  const scale = Math.min(130 / (right - left), 100 / (bottom - top));
  if (!(scale > 0 && Number.isFinite(scale))) return;
  const pose = cells.map(([, x, y, r]) => [74 + ((x - left) - (right - left) / 2) * scale,
    59 + ((y - top) - (bottom - top) / 2) * scale, r * scale]);
  const point = i => fixed(pose[i][0]) + ' ' + fixed(pose[i][1]);
  const struts = links.map(([i, j]) => 'M' + point(i) + 'L' + point(j)).join('');
  const tissue = pose.map(([x, y, r], i) => {
    const value = valueAt(i), eye = value === null;
    return `<circle cx="${fixed(x)}" cy="${fixed(y)}" r="${fixed(r)}"
      ${eye ? 'fill="#192c40" stroke="#a4b5ce" stroke-dasharray="2 2"' :
        'data-sensor="' + i + '" fill="' + tint(value) + '" stroke="#091d31"'}>
      <title>${label(cells[i], i)}${eye ? ' · Vision' : ' · Signal ' + signal(value)}</title></circle>` +
      (chemical && polar && trace.density ? arc(trace.sites[i],x,y,r) : '');
  }).join('');

  const selected = () => sensed.includes(picked) ? picked : peak;
  function picture(i) {
    const [x, y, r] = pose[i], [,,,,, nutrient, depth] = cells[i], value = valueAt(i);
    const readings = chemical && polar
      ? `<div class="sense-row">Cell only <b>${signal(traceResponse(trace.cells[i][1],trace.density,trace.cells[i][2]))}</b></div>
         <div class="sense-row">Density <b>${percent(trace.density)}</b></div>` : chemical
      ? `<div class="sense-row">Trace <b>${signal(trace.cells[i][1])}</b></div>
         <div class="sense-row">Coating <b>${Math.round(trace.cells[i][2] * 100)}%</b></div>`
      : `<div class="sense-row">Nutrients <b>${nutrient === null ? '—' : nutrient > 0 && nutrient < .005 ? '&lt;0.01' : fixed(nutrient)}</b></div>
         <div class="sense-row">Depth <b>${depth === null ? '—' : Math.round(depth * 100) + '%'}</b></div>`;
    return `<svg viewBox="0 0 148 118" role="img" aria-label="Measured pose. Ring around ${label(cells[i],i)}">
      <path d="${struts}" fill="none" stroke="#7190aa" stroke-width="2.3"/>${tissue}
      <circle cx="${fixed(x)}" cy="${fixed(y)}" r="${fixed(r + 2)}" stroke="white" stroke-width="1.6" fill="none" pointer-events="none"/>
    </svg>
    <div><span>Signal</span><strong style="color:${tint(value)}">${signal(value)}</strong>
      <div class="sense-scale" style="background:linear-gradient(to right,${colors.join(',')})"><i style="left:${100 * value}%"></i></div>
      <div class="sense-row"><span>0</span><span>1</span></div>
      ${readings}
    </div>`;
  }
  const i = selected(), max = signal(valueAt(peak)), min = signal(low);
  const step = (by, name) => sensed.length > 1 ?
    `<button type="button" data-step-cell="${by}" aria-label="${name} sampled cell">${icon('right')}</button>` : '';
  const range = min === max ? max : min + '–' + max;
  const tabs = available && (rules < POLARITY_RULES || polar) ? `<div class="sense-tabs">
    <button type="button" data-sense="trace" aria-pressed="${chemical}">Food trace</button>
    <button type="button" data-sense="nutrients" aria-pressed="${!chemical}">Nutrients</button>
  </div>` : '';
  const html = `<section class="block" id="membraneSignals" tabindex="-1" data-sample-key="${key}" data-picked="${picked}" data-sense="${chemical ? 'trace' : 'nutrients'}">
    <div class="sectionhead"><h2>Membrane signals</h2><small>Tick ${data.tick.toLocaleString()}</small></div>
    ${tabs}
    <div class="sense-map">${picture(i)}</div>
    <div class="sense-picker">${step(-1, 'Previous')}<span>${label(cells[i], i)}</span>${step(1, 'Next')}</div>
    ${chemical && polar ? `<div class="sense-placement">${placement(trace,i)}</div>` : ''}
    ${chemical ? `<div class="sense-trace"><span>${polar?'Max rim share <b>'+percent(Math.abs(2*trace.polarity-1))+'</b>':'Receptor density <b>'+Math.round(trace.density*100)+'%</b>'}</span>
      <button type="button" data-show-trace>Show on map</button></div>` : ''}
    <p>${chemical && polar && !trace.density ? 'Receptor density is zero. The brain receives zero food trace from these cells.' : chemical && polar ? 'Gold marks the receptor patch. Pale blue shows coating, enlarged for clarity. Cell only uses water at the center and average coating. The brain gets one combined signal.' : chemical ? 'Each colored cell samples the local food trace. Coating weakens the signal. The food may already be gone.' :
      'Before uptake, each colored cell sent the brain one signal combining local nutrients, affinity and pressure fit.'}${sensed.length < cells.length ? ' Hollow circles mark eyes.' : ''}</p>
  </section>`;
  function bind(section) {
    if (!section) return;
    if (focus) section.querySelector(`[data-step-cell="${focus}"]`)?.focus({ preventScroll: true });
    section.onclick = event => {
      const tab = event.target.closest('.sense-tabs button');
      if (tab && tab.dataset.sense !== section.dataset.sense) {
        section.dataset.sense = tab.dataset.sense;
        const next = membraneSignals(data,rules,tick,id,section);
        const template = section.ownerDocument.createElement('template');
        template.innerHTML = next.html;
        section.replaceChildren(...template.content.firstElementChild.childNodes);
        next.bind(section);
        const summary = section.ownerDocument.querySelector('[aria-controls="membraneSignals"] b');
        if (summary) summary.textContent = next.range;
        section.querySelector('[data-sense="' + section.dataset.sense + '"]').focus({ preventScroll:true });
        return;
      }
      const button = event.target.closest('[data-step-cell]');
      const cell = event.target.closest('[data-sensor]');
      if (!button && !cell) return;
      const slot = sensed.indexOf(selected());
      picked = button ? sensed[(slot + Number(button.dataset.stepCell) + sensed.length) % sensed.length] :
        Number(cell.dataset.sensor);
      section.dataset.picked = picked;
      section.querySelector('.sense-map').innerHTML = picture(picked);
      if (chemical && polar) section.querySelector('.sense-placement').innerHTML = placement(trace,picked);
      section.querySelector('.sense-picker span').textContent = label(cells[picked], picked);
    };
  }
  return { html, bind, range };
}
