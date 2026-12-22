import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { SEED_DIET_RULES, SEED_JAW_RULES } from './seedDiet.mjs';
import { nodeNames, tissueColor } from './tissues.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { UPTAKE_RULES, uptakeSignal, feeder, lastCellMeal } from '../full-sim/js/classes/uptake.mjs';
import { NECTAR_RULES } from '../full-sim/js/engine/nectar.mjs';

// Lifetime totals survive the loss of the organ that earned them. A recording
// without the seed subtotal can only show the combined food counter.
export function lifetimeSources(body, diet, rules) {
  const nectar = rules >= NECTAR_RULES ? body.nectarEaten ?? 0 : 0;
  const total = Math.max(0,body.energyGainedFromEating - nectar);
  const seeds = diet?.intake;
  const split = rules >= SEED_DIET_RULES && Number.isFinite(seeds) && seeds >= 0 && seeds <= total+1e-9;
  return [
    ['Light', body.energyGainedFromPhotosynthesis, '#bde978'],
    ...(split ? [['Loose food', Math.max(0,total - seeds), tissueColor(N.EATER)], ['Seeds', seeds, '#99ffbc']] :
      [[rules >= SEED_DIET_RULES ? 'Food including seeds' : 'Loose food', total, tissueColor(N.EATER)]]),
    ...(nectar > 0 ? [['Nectar',nectar,'#ffcc65']] : []),
    ['Live prey', body.energyGainedFromPredation, tissueColor(N.PREDATOR)],
  ];
}

function receipt(meal, role, tick) {
  if (!Number.isSafeInteger(meal?.tick) || meal.tick < 1 || meal.tick > tick) return;
  const parts = [];
  for (const k of ['plankton', 'remains', 'prey', 'seeds', 'nectar']) {
    if (k === 'nectar' && meal[k] === undefined) continue;
    const amount = meal[k];
    if (!Number.isFinite(amount) || amount < 0) return;
    if (!amount) continue;
    if (k !== 'seeds' && (k === 'prey') !== (role === N.PREDATOR)) return;
    parts.push(k[0].toUpperCase() + k.slice(1) + ' ' + (amount < .01 ? '<0.01' : '+' + Number(amount.toFixed(2))));
  }
  if (parts.length) return { tick:meal.tick, text:parts.join(' · ') + ' energy' };
}

const dated = meal => 'Tick ' + meal.tick.toLocaleString() + ' · ' + meal.text;

const labels = {
  gained: 'Energy in',
  logged: 'Intake logged',
  touch: 'Touch only',
  clear: 'No contact',
  unknown: 'Unknown',
};

// An older positive flag records a meal even when the energy was lost to
// overflow. A legacy zero says nothing about touching a suitable surface.
export function feedingState(point, rules) {
  if (rules >= 61 && point.fedLastTick) return rules >= 66 ? 'gained' : 'logged';
  if (rules >= 66 && typeof point.feedingContact === 'boolean')
    return point.feedingContact ? 'touch' : 'clear';
  return 'unknown';
}

function reading(state, amount) {
  // Prefer an older frame's contact flag to inventing a quantity. A newly
  // grown feeder has no measurement until its first pass.
  if (!Number.isFinite(amount) || amount < 0 || state === 'unknown' ||
      (amount > 0) !== (state === 'gained')) return labels[state];
  if (!amount) return labels[state] + ' · 0% signal';
  const energy = amount < .01 ? '<0.01' : '+' + amount.toFixed(2);
  const percent = 100 * uptakeSignal(amount);
  const signal = percent < .1 ? '<0.1' : percent > 99.9 ? '>99.9' : +percent.toFixed(1);
  return energy + ' · ' + signal + '% signal';
}

// Growth appends cells. Shedding filters the array in order. Birth age and
// ordinal within the cells born together survive unrelated losses. Drop the
// pin if any of those same-age cells disappear, even on a backwards seek.
// This uses only ages already in the selected animal's inspection record.
function feeders(world, body, ages) {
  const cells = body.massPoints;
  const measured = world.rules >= UPTAKE_RULES;
  const uptake = measured && world.selectedId === body.id && world.development?.uptake;
  const aligned = Array.isArray(uptake) && uptake.length === cells.length;
  const groups = new Map();
  const hasAges = Array.isArray(ages) && ages.length === cells.length && Number.isSafeInteger(body.absoluteAgeTicks) &&
    ages.every(age => Number.isSafeInteger(age) && age >= 0 && age <= body.absoluteAgeTicks);
  if (hasAges) for (const age of ages) {
    if (!groups.has(age)) groups.set(age, { count: 0, next: 0 });
    groups.get(age).count++;
  }
  const rows = [];
  for (let i = 0; i < cells.length; i++) {
    const point = cells[i], role = point.nodeType;
    const age = hasAges && ages[i], group = groups.get(age);
    const ordinal = group?.next;
    if (group) group.next++;
    if (!feeder(role) || point.detached || isThorn(point)) continue;
    const key = group ? ['feed', body.id, role, body.absoluteAgeTicks - age, group.count, ordinal].join('-') : null;
    const state = feedingState(point, world.rules);
    const amount = measured && (world.buffers ? aligned && uptake[i] : point.intakeLastTick);
    const meal = measured && (world.buffers ?
      aligned && world.development?.cellMeals?.[i] : lastCellMeal(point));
    rows.push({ point, key, number:i+1, name: nodeNames[role] + ' · Cell ' + (i + 1),
      state, text: reading(state, amount), last:receipt(meal, role, world.tick) });
  }
  return rows;
}

export function pinnedFeeder(world, body, pin) {
  if (!body || !pin?.startsWith('feed-')) return null;
  if (world.buffers && world.selectedId !== body.id) return null;
  const ages = world.buffers ? world.development?.ages : body.massPoints.map(p => p.ageTicks);
  return feeders(world, body, ages).find(row => row.key === pin) ?? null;
}

export function feedingProfile(world, body, ages, pin) {
  const rows = feeders(world, body, ages);
  if (!rows.length) return;
  let selected;
  const groups = [N.EATER, N.PREDATOR].map(role => {
    const cells = rows.filter(r => r.point.nodeType === role);
    if (!cells.length) return '';
    const title = nodeNames[role] + (cells.length > 1 ? 's' : '');
    const buttons = cells.map(row => {
      const picked = row.key && pin === row.key;
      if (picked) selected = row;
      const label = 'Locate ' + row.name + ' in the water';
      const attrs = row.key ? `data-feed="${row.key}" aria-pressed="${!!picked}"` : 'disabled';
      return `<button type="button" ${attrs} title="${label}" aria-label="${label}">${row.number}</button>`;
    }).join('');
    return `<div class="feed-role" style="--tone:${tissueColor(role)}">
      <span><i aria-hidden="true" class="${role === N.EATER ? 'mouth' : 'fang'}"></i><b>${title}</b>
      <small>${role === N.EATER ? (world.rules >= NECTAR_RULES ? 'Food &amp; nectar' : 'Loose food') : 'Live prey'}</small></span><div>${buttons}</div></div>`;
  }).join('');
  const latest = selected ?? rows.reduce((best,r) => (r.last?.tick ?? 0) > (best?.last?.tick ?? 0) ? r : best, null);
  const last = latest?.last ? `<small class="feed-last">Cell ${latest.number} · ${dated(latest.last).replaceAll('<','&lt;')}</small>` : '';
  const note = world.rules >= SEED_JAW_RULES ? '<small>' +
    (rows.some(r=>r.point.nodeType !== rows[0].point.nodeType) ? 'Both types can' :
      rows[0].point.nodeType === N.EATER ? 'Mouths can also' : 'Fangs can also') + ' eat compatible seeds.</small>' : '';
  const header = rows[0].key ? '<small class="feed-hint">Choose a cell to follow it</small>' : '';
  return { number:selected?.number, map:`<div class="feed-map" role="group" aria-label="Feeding cells">${header}${groups}${note}${last}</div>`,
    detail:feedingRows(world, body, ages, pin, rows) };
}

export function feedingRows(world, body, ages, pin, rows = feeders(world, body, ages)) {
  if (!rows.length) return '';
  const automatic = world.rules >= SEED_JAW_RULES
    ? 'Mouths can take particles and fangs can draw from prey. Energy in can also come from a matching seed.'
    : 'Mouths take food and fangs draw from other animals automatically on contact.';
  const missing = rows.some(row => row.state === 'unknown');
  const note = world.rules >= UPTAKE_RULES ?
    automatic + ' Gross energy taken this tick and the signal available next tick. Dated amounts show the last meal observed at that cell.' :
    world.rules < 61 ? 'These rules did not record feeding by cell.' :
    world.rules < 66 ? automatic + ' Intake logged can include overflow. Other contacts are unknown.' :
      automatic + (missing ? ' Unknown means contact data is missing.' : '');
  return '<div class="feeding-watch"><div class="sectionhead"><h3>Feeding</h3><small>Tick ' +
    world.tick.toLocaleString() + '</small></div>' +
    rows.map(({ point, name, key, state, text, last }) => {
      const attrs = key ? `data-feed="${key}" aria-pressed="${pin === key}" title="Locate ${name} in the water"` : 'disabled';
      return `<button type="button" ${attrs}><span><i class="dot" style="--tone:${tissueColor(point.nodeType)}"></i>${name}</span>
        <b data-feeding="${state}">${text.replaceAll('<', '&lt;')}</b>
        ${last ? '<small>' + dated(last).replaceAll('<','&lt;') + '</small>' : ''}</button>`;
    }).join('') + '<small>' + (rows[0].key ? 'Pin a cell to follow it. ' : '') + note + '</small></div>';
}

// Older films have no source receipts. Keep a brief fallback from ticks
// actually displayed in this watch and clear it on a seek or pin change.
export function feedingWatch(panel) {
  let previous, last, key;
  return (world, body, pin) => {
    const item = pinnedFeeder(world, body, pin);
    if (!item) {
      if (!panel.hidden) panel.hidden = true;
      key = last = null;
      return;
    }
    const { tick } = world;
    const { state, text } = item;
    if (key !== pin || tick < previous || (last && tick - last.tick > 360)) last = null;
    key = pin;
    previous = tick;
    if (state === 'gained' || state === 'logged') last = { text, tick };
    panel.hidden = false;
    panel.querySelector('span').textContent = item.name;
    panel.querySelector('small').textContent = 'Tick ' + tick.toLocaleString();
    const current = panel.querySelector('b');
    current.dataset.feeding = state;
    current.textContent = text;
    const receipt = panel.querySelector('output');
    const observed = item.last ?? (last && tick !== last.tick ? last : null);
    receipt.hidden = !observed;
    receipt.textContent = observed ? dated(observed) : '';
  };
}
