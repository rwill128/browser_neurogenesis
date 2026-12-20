import { SEED_JAW_RULES } from './seedDiet.mjs';
import { nodeNames, tissueColor } from './tissues.mjs';
import { UPTAKE_RULES, uptakeSignal, feeder } from '../full-sim/js/classes/uptake.mjs';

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
    if (!feeder(role)) continue;
    const key = group ? ['feed', body.id, role, body.absoluteAgeTicks - age, group.count, ordinal].join('-') : null;
    const state = feedingState(point, world.rules);
    const amount = measured && (world.buffers ? aligned && uptake[i] : point.intakeLastTick);
    rows.push({ point, key, name: nodeNames[role] + ' · Cell ' + (i + 1), state, text: reading(state, amount) });
  }
  return rows;
}

export function pinnedFeeder(world, body, pin) {
  if (!body || !pin?.startsWith('feed-')) return null;
  if (world.buffers && world.selectedId !== body.id) return null;
  const ages = world.buffers ? world.development?.ages : body.massPoints.map(p => p.ageTicks);
  return feeders(world, body, ages).find(row => row.key === pin) ?? null;
}

export function feedingRows(world, body, ages, pin) {
  const rows = feeders(world, body, ages);
  if (!rows.length) return '';
  const automatic = world.rules >= SEED_JAW_RULES
    ? 'Mouths can take particles and fangs can draw from prey. Energy in can also come from a matching seed.'
    : 'Mouths take food and fangs draw from other animals automatically on contact.';
  const missing = rows.some(row => row.state === 'unknown');
  const note = world.rules >= UPTAKE_RULES ?
    'Gross energy taken this tick and the signal available next tick. The brain may skip a sample. Touch alone gives no energy.' :
    world.rules < 61 ? 'These rules did not record feeding by cell.' :
    world.rules < 66 ? automatic + ' Intake logged can include overflow. Other contacts are unknown.' :
      automatic + (missing ? ' Unknown means contact data is missing.' : '');
  return '<div class="feeding-watch"><div class="sectionhead"><h3>Feeding</h3><small>Tick ' +
    world.tick.toLocaleString() + '</small></div>' +
    rows.map(({ point, name, key, state, text }) => {
      const attrs = key ? `data-feed="${key}" aria-pressed="${pin === key}" title="Locate ${name} in the water"` : 'disabled';
      return `<button type="button" ${attrs}><span><i class="dot" style="--tone:${tissueColor(point.nodeType)}"></i>${name}</span>
        <b data-feeding="${state}">${text.replaceAll('<', '&lt;')}</b></button>`;
    }).join('') + '<small>' + (rows[0].key ? 'Pin a cell to follow it. ' : '') + note + '</small></div>';
}

// Keep a brief receipt for a one-tick event when the inspector is closed.
// Only ticks actually displayed in this watch can supply an observation.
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
    receipt.hidden = !last || tick === last.tick;
    receipt.textContent = receipt.hidden ? '' : 'Tick ' + last.tick.toLocaleString() + ' · ' + last.text;
  };
}
