import { NodeType } from '../full-sim/js/classes/constants.js';
import { FOOT_RULES, groundAt, plantedFoot } from '../full-sim/js/engine/land.mjs';
import { makeShapeReader } from './displayGeometry.mjs';

export const supportsFeet = w => w?.rules >= FOOT_RULES && !!w.fluid?.land;

// Classify an animal by all its living cells. A long arm reaching the
// surf puts the animal on the shore even when its centre is inland.
export function location(fluid, points) {
  let dry = true, wet = true, planted = 0, pushing = 0;
  for (const p of points) {
    const g = groundAt(fluid, p.pos.x, p.pos.y);
    if (g > 0) wet = false;
    if (g < 1) dry = false;
    if (plantedFoot(fluid,p)) planted++;
    if (p.nodeType === NodeType.FOOT && !p.detached && p.footActuation?.magnitude > 0) pushing++;
  }
  return { zone: wet ? 'water' : dry ? 'land' : 'shore', planted, ...(pushing && { pushing }) };
}

export function placeName(w, {x, y}) {
  const region = w.regions.regionAt(x,y);
  if (!w.fluid.land) return region.name;
  const ground = groundAt(w.fluid, x, y);
  const surface = ground >= 1 ? 'Land' : ground > 0 ? 'Shore' : 'Sea';
  return surface + ' · Region ' + (region.id+1);
}

const names = { water:'In water', shore:'At the shore', land:'On land' };

export function footingLabel(w, body) {
  const { zone, planted, pushing } = location(w.fluid, body.massPoints);
  return names[zone] + (pushing ? ' · ' + pushing + (pushing === 1 ? ' foot pushing' : ' feet pushing') : '') +
    (planted ? ' · ' + planted + (planted === 1 ? ' ground grip' : ' ground grips') : '');
}

const percent = v => v > 0 && v < .01 ? '&lt;1%' : Math.round(v * 100) + '%';
const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;

// Direction is the force exerted on the foot. It can oppose a neighbor's
// push or a grip, even when the body's center is barely moving.
export function footPanel(body, data, pin) {
  const { feet, footCost } = data ?? {};
  const cost = footCost > 0 && Number.isFinite(footCost) ?
    '<small>Foot energy spent so far · ' + (footCost < .01 ? '&lt;0.01' : footCost.toFixed(2)) + '</small>' : '';
  if (!Array.isArray(feet) || !feet.length) return cost;
  const seen = new Set();
  let rows = '';
  for (const foot of feet) {
    const { index, key, angle, magnitude, effort } = foot ?? {};
    if (!Number.isSafeInteger(index) || seen.has(index) || body.massPoints[index]?.nodeType !== NodeType.FOOT ||
        typeof key !== 'string' || !/^motor-[a-zA-Z0-9%_.!~*'()-]+$/.test(key) ||
        !unit(magnitude) || !unit(effort) || !Number.isFinite(angle)) return '';
    seen.add(index);
    const degrees = (Math.round(angle * 180 / Math.PI) % 360 + 360) % 360;
    const arrow = magnitude > 0
      ? `<path transform="rotate(${degrees} 12 12)" d="M4 12H20M14 6L20 12L14 18"/>`
      : '<circle cx="12" cy="12" r="2"/>';
    rows += `<button type="button" class="motor-sample" data-motor="${key}" aria-pressed="${pin === key}" title="Locate foot ${index + 1}">
      <span>Foot ${index + 1}</span><span>${percent(effort)}</span>
      <svg viewBox="0 0 24 24" role="img" aria-label="${magnitude ? degrees + ' degrees clockwise from right' : 'No push'}">${arrow}</svg>
      <strong>${percent(magnitude)}</strong></button>`;
  }
  return `<div id="footForces">
    <div class="motor-label"><span>Land motion</span><span>Effort</span><span>Push</span></div>
    ${rows}${cost}
    <small>Select a foot to locate it. Arrows show its push on the body. A submerged foot gets no traction.</small>
  </div>`;
}

export function shoreGroups(w) {
  const groups = { water:[], shore:[], land:[], planted:[] };
  if (supportsFeet(w)) groups.pushing = [];
  const read = makeShapeReader();
  for (const b of w.population) {
    const { zone, planted, pushing } = location(w.fluid, read(b).massPoints);
    groups[zone].push(b);
    if (planted) groups.planted.push(b);
    if (pushing) groups.pushing?.push(b);
  }
  return groups;
}

// On the first click prefer a clear, aligned push on solid ground.
// Only the camera uses this estimate. A strong push can still meet
// resistance from a grip, a rock or another animal. Cycle in population
// order thereafter so an opposing pair can also be inspected.
export function watchShore(w, zone, previous) {
  const group = shoreChoices(w,zone);
  return group[group.findIndex(b => b.id === previous) + 1] ?? group[0];
}

export function shoreChoices(w,zone) {
  if (!w.fluid.land) return [];
  const group = shoreGroups(w)[zone] ?? [];
  if (group.length < 2 || zone !== 'pushing') return group;
  const read = makeShapeReader();
  let best = -1, choice;
  for (const b of group) {
    const points = read(b).massPoints;
    let x = 0, y = 0, ground = 0;
    for (const p of points) {
      ground += groundAt(w.fluid,p.pos.x,p.pos.y);
      const pad = p.footActuation;
      if (pad?.magnitude > 0) {
        x += Math.cos(pad.angle) * pad.magnitude;
        y += Math.sin(pad.angle) * pad.magnitude;
      }
    }
    const score = Math.hypot(x,y) * ground / (points.length * points.length);
    if (score > best) { best = score; choice = b; }
  }
  const first = group.indexOf(choice);
  return group.slice(first).concat(group.slice(0,first));
}

export function showShore(element, w) {
  element.hidden = !w.fluid.land;
  if (element.hidden) return;
  const groups = shoreGroups(w);
  for (const button of element.querySelectorAll('[data-zone]')) {
    const group = groups[button.dataset.zone];
    button.hidden = !group;
    const n = group?.length ?? 0;
    button.disabled = !n;
    button.querySelector('b').textContent = n.toLocaleString();
  }
}
