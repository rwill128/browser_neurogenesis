import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { nodeNames, tissueColor } from './tissues.mjs';

// Number the whole opening mesh, including cells outside the picker.
// Snapshot the actual pose and age evidence before any proxy can change.
function opening(body, key, ages) {
  const points = body.massPoints, springs = body.springs;
  if (!Array.isArray(points) || !points.length || points.length > 256 ||
      !Array.isArray(springs) || springs.length > 1024) return;
  const cells = [], sites = [], indices = new Map();
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const p of points) {
    const { x, y } = p?.pos ?? {}, r = p?.radius, type = p?.nodeType;
    if (!Number.isInteger(type) || !nodeNames[type] || !Number.isFinite(x) || !Number.isFinite(y) ||
        !Number.isFinite(r) || !(r > 0) || p.detached || indices.has(p)) return;
    const cell = { n: cells.length + 1, type, x, y, r };
    if (key === 'mouth' ? type === N.EATER : type === N.JET || type === N.SWIMMER) {
      cell.label = nodeNames[type] + ' #' + cell.n;
      const age = ages?.[cell.n - 1];
      if (ages?.length === points.length && Number.isSafeInteger(body.absoluteAgeTicks) &&
          Number.isSafeInteger(age) && age >= 0 && age <= body.absoluteAgeTicks)
        cell.added = age < body.absoluteAgeTicks;
      sites.push(cell);
    }
    indices.set(p, cell);
    cells.push(cell);
    left = Math.min(left, x-r); right = Math.max(right, x+r);
    top = Math.min(top, y-r); bottom = Math.max(bottom, y+r);
  }
  const width = right-left, height = bottom-top, scale = Math.min(178 / width, 126 / height);
  if (!sites.length || !(Number.isFinite(scale) && scale > 0)) return;
  for (const p of cells) {
    p.x = 138 + ((p.x-left) - width/2) * scale;
    p.y = 75 + ((p.y-top) - height/2) * scale;
    p.r *= scale;
    if (![p.x, p.y, p.r].every(Number.isFinite)) return;
  }
  let links = '';
  for (const s of springs) {
    const a = indices.get(s?.p1), b = indices.get(s?.p2);
    if (!a || !b || a === b || s.detached) return;
    links += 'M' + xy(a) + 'L' + xy(b);
  }
  return { cells, sites, links, key };
}

const fixed = n => n.toFixed(2);
const xy = p => fixed(p.x) + ' ' + fixed(p.y);

// Labels sit outside the anatomy. Keep the measured sites in place even
// when there is too little room for all labels on one side.
function diagram({ cells, sites, links, key }, chosen) {
  const active = p => chosen === undefined || chosen === p.n;
  let tags = '', leaders = '';
  for (const left of [true, false]) {
    const side = sites.filter(p => (p.x < 138) === left).sort((a,b) => a.y-b.y);
    const show = side.length <= 6 ? side : side.filter(p => p.n === chosen);
    const x = left ? 21 : 255;
    let last = -10;
    for (const [i,p] of show.entries()) {
      const y = Math.max(last + 23, Math.min(p.y, 136 - (show.length - i - 1) * 23));
      last = y;
      const style = active(p) ? 'on' : 'off';
      leaders += `<path class="${style}" d="M${x} ${fixed(y)}L${xy(p)}"/>`;
      tags += `<g data-${key}-tag="${p.n}" transform="translate(${x} ${fixed(y)})" class="${style}">
        <title>${p.label}</title><rect x="-18" y="-10" width="36" height="20" rx="6"/><text y="4">#${p.n}</text></g>`;
    }
  }
  const points = cells.map(p => {
    const r = fixed(p.r);
    return p.label ? `<g data-${key}-point="${p.n}" transform="translate(${xy(p)})" class="${active(p) ? 'on' : 'off'}">
      <title>${p.label}</title><circle class="outlet-rim" r="${fixed(p.r + 2.6)}"/>
      <circle r="${r}" fill="${tissueColor(p.type)}"/><circle fill="transparent" r="${fixed(Math.max(8,p.r+2))}"/></g>` :
      `<g transform="translate(${xy(p)})"><circle r="${r}" fill="#253e50" stroke="#547084"/>
      <circle r="${fixed(p.r*.5)}" fill="${tissueColor(p.type)}" opacity=".47"/></g>`;
  });
  const organ = key === 'mouth' ? 'mouth' : 'motor';
  const caption = chosen === null ? 'Choose a ' + organ + '.' : chosen === undefined ? 'All motors selected.' :
    cells[chosen - 1].label + ' selected.';
  return `<svg viewBox="0 0 276 150" role="img" aria-label="Opening anatomy. ${caption} Linked numbers match the ${organ} buttons.">
    <path d="${links}" stroke="#688798" stroke-width="2.4" fill="none"/>${leaders}
    ${points.join('')}${tags}</svg>`;
}

function description(key, { label, added }) {
  if (key === 'mouth') {
    const origin = added === undefined ? '' : added ? ' (grown after birth)' : ' (present at birth)';
    return ['Block one mouth',
      'Block only the uptake of plankton and remains at ' + label + origin +
      '. The cell remains part of the body and still registers contact. Seed feeding and other mouths work normally. The block follows the original cell if its number changes and ends if it is lost.',
      label + ' blocked', 'attempts to take loose food blocked'];
  }
  return ['Block ' + label,
    'Block only the push of ' + label + ' on the body and the water. This cell can still receive commands and spend energy. Its number comes from the opening body. If it is shed, the block ends. Other motors remain free.',
    label + ' blocked', 'motor requests blocked'];
}

// undefined selects all motors, preserving the original comparison. null
// requires an explicit new choice after a stale or invalid selection.
export function outletPicker(body, preferred) {
  return picker(opening(body, 'outlet'), preferred);
}

export function mouthPicker(body, preferred, ages) {
  return picker(opening(body, 'mouth', ages), preferred);
}

function picker(mesh, preferred) {
  if (!mesh) return;
  const { sites, key } = mesh;
  const mouth = key === 'mouth';
  const eligible = n => sites.find(p => p.n === n);
  if (mouth && preferred === undefined) preferred = sites.length === 1 ? sites[0].n : null;
  let chosen = preferred === undefined || eligible(preferred) ? preferred : null;
  let root, locked = false;
  const summary = () => chosen === null ? (mouth ? 'Pick one' : 'Choose again') :
    chosen === undefined ? 'All jets & swimmers' : eligible(chosen).label;
  const button = (value, label, color, added) => `<button type="button" data-${key}="${value}"
    aria-pressed="${(chosen === undefined ? 'all' : chosen) === value}">${color ? '<i style="background:'+color+'"></i>' : ''}${label}${
      added === undefined ? '' : '<span>' + (added ? 'Grew later' : 'At birth') + '</span>'}</button>`;
  const title = mouth ? 'Mouth to block' : 'Propulsion to block';
  const hint = mouth ? 'Choose a mouth by number or tap it on the starting body.' :
    'Pick a numbered motor or block all propulsion.';
  const html = `<details id="${mouth ? 'trialMouthPicker' : 'trialOutletPicker'}" open hidden>
    <summary>${title} <strong>${summary()}</strong></summary>
    <div class="trial-outlets">
      <div class="trial-outlet-mesh">${diagram(mesh, chosen)}</div>
      <div><div class="trial-outlet-options" role="group" aria-label="${title}">
        ${mouth ? '' : button('all','All jets &amp; swimmers')}${sites.map(p => button(p.n, p.label, tissueColor(p.type), p.added)).join('')}
      </div><small>${hint} Gold marks the selection.</small></div>
    </div>
  </details>`;

  function bind(element, change) {
    root = element;
    root.onclick = event => {
      const target = event.target.closest(`[data-${key}], [data-${key}-point], [data-${key}-tag]`);
      if (!target || locked || root.hidden) return;
      const value = target.dataset[key] ?? target.dataset[key+'Point'] ?? target.dataset[key+'Tag'];
      const next = !mouth && value === 'all' ? undefined : Number(value);
      if (chosen === next || (next !== undefined && (!eligible(next) || String(next) !== value))) return;
      chosen = next;
      root.querySelector('strong').textContent = summary();
      root.querySelector('.trial-outlet-mesh').innerHTML = diagram(mesh, chosen);
      for (const b of root.querySelectorAll(`[data-${key}]`))
        b.setAttribute('aria-pressed', String(b.dataset[key] === value));
      change();
    };
  }
  function lock(busy) {
    locked = busy;
    if (busy) root.open = false;
    for (const b of root.querySelectorAll(`[data-${key}]`)) b.disabled = busy;
    root.querySelector('.trial-outlets').inert = busy;
  }
  return { html, bind, lock, get ready() { return chosen !== null; },
    get options() {
      if (chosen === null) throw new Error('Choose a ' + (mouth ? 'mouth' : 'motor') + ' on the opening body.');
      return chosen === undefined ? {} : { [key]: chosen };
    },
    get treatment() { return chosen ? description(key, eligible(chosen)) : null; } };
}
