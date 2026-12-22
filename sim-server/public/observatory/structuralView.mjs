import { lossCounts, lossIfRemoved } from './structuralLoss.mjs';
import { supportWear, wearPanel } from './renewalView.mjs';
import { nodeNames, tissueName } from './tissues.mjs';
import { icon } from './icons.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
export const SUPPORT_PIN = 'cell-support';

// The display pool can reuse points and change their spring endpoints before
// the next inspector refresh. Keep just this drawing's pose and connectivity
// so a click always tests the mesh on screen, never a later live body.
function snapshot(body) {
  const points = body.massPoints, links = body.springs;
  if (!Array.isArray(points) || points.length < 2 || points.length > 256 ||
      !Array.isArray(links) || links.length > 1024) return;
  const indices = new Map(), massPoints = [], springs = [];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const p of points) {
    const { x, y } = p?.pos ?? {}, r = p?.radius, type = p?.nodeType;
    if (!Number.isInteger(type) || !nodeNames[type] || !Number.isFinite(x) || !Number.isFinite(y) ||
        !Number.isFinite(r) || !(r > 0) || indices.has(p) || p.detached) return;
    left = Math.min(left, x - r); right = Math.max(right, x + r);
    top = Math.min(top, y - r); bottom = Math.max(bottom, y + r);
    indices.set(p, massPoints.length);
    const role = type === 3 && p.neuronData?.isBrain ? 'Central neuron' : tissueName(p);
    massPoints.push({ x, y, r, type, role, i: massPoints.length });
  }
  for (const s of links) {
    const p1 = massPoints[indices.get(s?.p1)], p2 = massPoints[indices.get(s?.p2)];
    if (!p1 || !p2 || p1 === p2) return;
    springs.push({ p1, p2 });
  }
  const width = right - left, height = bottom - top;
  const scale = Math.min(152 / width, 112 / height);
  if (!(Number.isFinite(scale) && scale > 0)) return;
  for (const p of massPoints) {
    p.x = 86 + ((p.x - left) - width / 2) * scale;
    p.y = 66 + ((p.y - top) - height / 2) * scale;
    p.r *= scale;
    if (![p.x, p.y, p.r].every(Number.isFinite)) return;
  }
  return { massPoints, springs };
}

const label = p => 'Cell ' + (p.i + 1) + ' · ' + p.role;
const fixed = n => n.toFixed(2);
const xy = p => fixed(p.x) + ' ' + fixed(p.y);

function picture(shape, index, compare) {
  const { massPoints: cells, springs } = shape;
  let tie = '';
  const lost = new Set(lossIfRemoved(shape, index, (n, size, first) => {
    tie = '<div class="support-roles"><b>Tie</b> ' + n + ' groups of ' + size +
      (size === 1 ? ' cell' : ' cells') + '. The group with cell #' + (first + 1) +
      ' stays because it comes first in the cell list.</div>';
  }));
  const kept = cells.length - lost.size - 1;
  const groups = new Map(), cut = cells[index];
  const lines = springs.map(({ p1, p2 }) => {
    const kind = p1 === cut || p2 === cut ? 'cut' : lost.has(p1.i) ? 'lost' : 'kept';
    return `<path class="${kind}" d="M${xy(p1)}L${xy(p2)}"/>`;
  }).join('');
  const dots = cells.map(p => {
    const kind = p === cut ? 'cut' : lost.has(p.i) ? 'lost' : 'kept';
    if (kind === 'lost') {
      if (!groups.has(p.role)) groups.set(p.role, []);
      groups.get(p.role).push('#' + (p.i + 1));
    }
    const status = kind === 'cut' ? 'expires' : kind === 'lost' ? 'shed' : 'kept';
    const number = p.r >= (p.i < 9 ? 5.7 : p.i < 99 ? 7.5 : 10.5)
      ? `<text y="3.2">${p.i + 1}</text>` : '';
    return `<g transform="translate(${xy(p)})" data-support-cell="${p.i}" class="${kind}">
      <title>${label(p)} · ${status}</title><circle r="${fixed(p.r)}"/>${number}</g>`;
  }).join('');
  const roles = Array.from(groups, ([role, ids]) => role + ' ' + ids.join(', ')).join(' · ');
  const motors = compare ? cells.filter(p => (p.i===index || lost.has(p.i)) &&
    (p.type===NodeType.SWIMMER || p.type===NodeType.JET)) : [];
  const description = `If ${label(cut)} expired, ${lost.size} other ${lost.size === 1 ? 'cell' : 'cells'} would be shed and ${kept} kept.`;
  return `<div class="support-mesh">
    <svg role="img" viewBox="0 0 172 132" aria-label="${description}">
      <g fill="none" stroke-width="2.3">${lines}</g>${dots}
      <circle cx="${fixed(cut.x)}" cy="${fixed(cut.y)}" r="${fixed(cut.r + 2.8)}" fill="none" stroke="#fff2c4" stroke-width="1.6" pointer-events="none"/>
    </svg>
    <div aria-hidden="true">
      <span class="cut">Expires</span><b class="cut">#${index + 1}</b>
      <span class="lost">Shed</span><b class="lost">${lost.size}</b>
      <span class="kept">Kept</span><b class="kept">${kept}</b>
    </div>
  </div>
  <div class="support-roles">${roles ? '<b>Shed with it</b> ' + roles : 'No other cells would be shed.'}</div>
  ${tie}${wearPanel(shape.wear?.[index], cut.role, shape.wear)}
  ${motors.length ? '<div class="support-motors">'+motors.map(p=>
    `<button type="button" data-test-outlet="${p.i+1}" aria-haspopup="dialog" aria-controls="trialDialog">Test ${p.role.toLowerCase()} #${p.i+1} alone ${icon('right')}</button>`
  ).join('')+'</div>' : ''}`;
}

function shapeKey(id, added, shape) {
  return [id, added, ...shape.massPoints.map(p => p.type)].join('.') + '/' +
    shape.springs.map(s => s.p1.i + '-' + s.p2.i).join('.');
}

function growth(body, world) {
  if (world.buffers) return world.selectedId === body.id ? world.development?.added : undefined;
  return body.growthNodesAdded ?? 0;
}

// Pin only the exact arrangement the user tested. Never hold a reference
// to the live mesh or a recording frame. The overlay follows positions,
// not a cached pose. A changed growth count catches same-size replacements.
export function markSupport(world, body, section) {
  if (!body || world.living.get(body.id) !== body || !(world.rules >= 9)) return;
  const index = Number(section?.dataset?.tested), added = growth(body, world);
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(added) || added < 0) return;
  const shape = snapshot(body);
  if (!shape?.massPoints[index] || section.dataset.supportKey !== shapeKey(body.id, added, shape)) return;
  const cells = shape.massPoints.map(p => p.type);
  const links = shape.springs.map(s => [s.p1.i, s.p2.i]);
  return { id: body.id, index, added, cells, links, lost: new Set(lossIfRemoved(shape, index)) };
}

export function matchesSupport(world, body, mark) {
  if (!mark || !body || mark.id !== body.id || world.living.get(body.id) !== body ||
      !(world.rules >= 9) || growth(body, world) !== mark.added) return false;
  const points = body.massPoints, springs = body.springs;
  if (points.length !== mark.cells.length || springs.length !== mark.links.length) return false;
  for (let i = 0; i < points.length; i++)
    if (points[i].detached || points[i].nodeType !== mark.cells[i]) return false;
  for (let i = 0; i < springs.length; i++)
    if (springs[i].p1 !== points[mark.links[i][0]] || springs[i].p2 !== points[mark.links[i][1]]) return false;
  return true;
}

// The wear reading belongs to the pose on screen. It has no bearing on
// which cell the connectivity test picks, marks or removes.
export function structuralView(body, rules, development, previous, pin, canCompare=false) {
  if (!(rules >= 9 && Number.isSafeInteger(body?.id) && body.id >= 0)) return;
  const shape = snapshot(body);
  if (!shape) return;
  const cells = shape.massPoints, counts = lossCounts(shape);
  shape.wear = supportWear(rules, cells.length, development);
  let peak = 0;
  for (let i = 1; i < counts.length; i++) if (counts[i] > counts[peak]) peak = i;
  const max = counts[peak];
  // A cell number is only meaningful on this layout. Growth and loss can
  // replace a cell even when the number of points hasn't changed.
  const added = Number.isSafeInteger(development?.added) ? development.added : -1;
  const compare = canCompare && added>=0 && development?.trialOptions?.includes('motor');
  const key = shapeKey(body.id, added, shape);
  const same = previous?.dataset?.supportKey === key;
  const focus = same && previous.querySelector?.('button:focus-visible')?.dataset;
  const saved = same ? Number(previous.dataset.picked) : -1;
  let picked = Number.isInteger(saved) && cells[saved] ? saved : -1;
  const selected = () => picked < 0 ? peak : picked;
  const step = (n, name) => `<button type="button" data-support-step="${n}" aria-label="Test ${name} cell">${icon('right')}</button>`;
  const marked = pin === SUPPORT_PIN;
  const html = `<section class="block" id="cellSupport" tabindex="-1" data-support-key="${key}" data-picked="${picked}" data-tested="${selected()}">
    <div class="sectionhead"><h2>If one cell expired</h2>
      <button type="button" data-support-reset aria-label="Show the largest loss, cell ${peak + 1}" aria-pressed="${picked < 0}">${max ? 'Max loss · #' + (peak + 1) : 'No split'}</button>
    </div>
    <div class="sense-picker">${step(-1,'previous')}<span>${label(cells[selected()])}</span>${step(1,'next')}</div>
    <div class="support-result" aria-live="polite">${picture(shape, selected(), compare)}</div>
    ${added < 0 ? '' : `<button type="button" data-support-mark aria-controls="supportMarks" aria-pressed="${marked}">${icon('follow')}Mark in water</button>`}
    <small>Pick a cell to test its loss now. The largest group joined by springs stays.</small>
  </section>`;
  function bind(section) {
    if (!section) return;
    function focusJump(key) {
      if (key === 'high' || key === 'low' || key === 'paid')
        section.querySelector('[data-wear-jump="' + key + '"]')?.focus({ preventScroll: true });
    }
    if (focus?.wearJump && same) focusJump(focus.wearJump);
    else if (focus?.testOutlet !== undefined && same) section.querySelector('[data-test-outlet="'+Number(focus.testOutlet)+'"]')?.focus({ preventScroll: true });
    else if (focus?.supportMark !== undefined) section.querySelector('[data-support-mark]')?.focus({ preventScroll: true });
    else if (focus?.supportReset !== undefined) section.querySelector('[data-support-reset]')?.focus({ preventScroll: true });
    else if (focus?.supportStep === '1' || focus?.supportStep === '-1')
      section.querySelector(`[data-support-step="${focus.supportStep}"]`)?.focus({ preventScroll: true });
    section.onclick = event => {
      const action = event.target.closest('[data-support-step], [data-support-cell], [data-support-reset]')?.dataset;
      if (!action) return;
      const i = action.supportStep !== undefined ? (selected() + cells.length + Number(action.supportStep)) % cells.length :
        action.supportReset !== undefined ? -1 : Number(action.supportCell);
      if (!Number.isInteger(i) || i < -1 || i >= cells.length) return;
      picked = i;
      section.dataset.picked = String(picked);
      section.dataset.tested = String(selected());
      section.querySelector('[data-support-reset]').setAttribute('aria-pressed', String(picked < 0));
      section.querySelector('.support-result').innerHTML = picture(shape, selected(), compare);
      section.querySelector('.sense-picker span').textContent = label(cells[selected()]);
      focusJump(action.wearJump);
    };
  }
  return { html, bind, summary: max ? '#' + (peak + 1) + ' · ' + max + ' at risk' : 'No split' };
}
