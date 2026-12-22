import { snapshotSharedSeeds } from './sharedSeeds.mjs';

const colors = ['#f6c568', '#71ddc0', '#b99af6', '#7ebffc', '#f5928b', '#c4dd87', '#ef92cf', '#6cd9f1'];
const units = n => n > 0 && n < .05 ? '&lt;0.1' : n.toFixed(1);
const num = n => n.toLocaleString();
const span = (a,b) => a === b ? num(a) : num(a) + '–' + num(b);
const rows = w => (w.sharedSeeds ?? (!w.buffers && snapshotSharedSeeds(w)))?.rows ?? [];
export const mealKey = r => [r.serial,r.start,r.firstEater,r.formed,r.parent].join('-');

// Keep a selected live meal in the inspector if newer meals push it out.
// A recording can show only events available in the current frame.
export function selectedMeal(w, id, token, previous) {
  const list = rows(w);
  const match = token && list.find(r => mealKey(r) === token);
  const r = match || (token && previous && mealKey(previous) === token && previous.last <= w.tick && previous);
  return r?.parts?.some(p => p.id === id) ? r : undefined;
}

export function mealCard(w, r, selected) {
  const slices = [], lines = [];
  function slice(amount, color) {
    slices.push(`<i style="width:${100 * (amount/r.provision)}%;background:${color}"></i>`);
  }
  function rest(label, amount, color) {
    if (!amount) return;
    slice(amount,color);
    lines.push(`<div class="seed-rest"><i style="background:${color}"></i>${label}<b>${units(amount)}</b></div>`);
  }
  rest('Earlier bites', r.earlier, '#a8b4c1');
  r.parts.forEach((p,i) => {
    const live = w.living.has(p.id), follow = live && p.id !== selected;
    slice(p.amount,colors[i]);
    const name = '#' + p.id + (live ? (follow ? '' : ' · selected') : ' · died');
    const content = `<i style="background:${colors[i]}"></i><span>${name}<small>Tick ${span(p.first,p.last)}</small></span>
      <b>${units(p.amount)}</b>`;
    lines.push(follow
      ? `<button type="button" data-seed-meal="${mealKey(r)}" data-body="${p.id}" title="Follow #${p.id}">${content}<strong aria-hidden="true">›</strong></button>`
      : `<div>${content}</div>`);
  });
  rest('Other organisms', r.other, '#d78c59');
  rest('Left at last bite', r.remaining, '#506882');
  const timing = r.coTicks
    ? 'Simultaneous bites on ' + num(r.coTicks) + (r.coTicks === 1 ? ' tick' : ' ticks')
    : 'Organisms fed on different ticks';
  const source = r.parent == null ? 'Seed' : 'Seed from #' + r.parent;
  const pollen = r.donor == null ? '' : ' · Pollen #' + r.donor;
  return `<article class="seed-meal">
    <div class="seed-source">${source}${pollen}</div>
    <small>${units(r.provision)} energy at first bite</small>
    <div class="seed-portions" aria-hidden="true">${slices.join('')}</div>
    <div class="seed-eaters">${lines.join('')}</div>
    <small>${timing}</small>
  </article>`;
}

export function showSeedMeals(el, w) {
  if (!el) return;
  const list = rows(w);
  el.hidden = !list.length;
  if (!list.length) {
    if (el.ontoggle) {
      el.ontoggle = null;
      el.querySelector('.seed-meals').replaceChildren();
    }
    return;
  }
  el.querySelector('small').textContent = list.length + (list.length === 1 ? ' seed' : ' seeds');
  const content = el.querySelector('.seed-meals');
  // Avoid replacing buttons between pointer down and click on live updates.
  const refresh = () => {
    if (!el.open) return;
    const cards = new Map(Array.from(content.children, c => [c.dataset.key,c]));
    let index = 0;
    for (const row of list) {
      const token = mealKey(row);
      const card = cards.get(token) ?? document.createElement('div');
      cards.delete(token);
      card.dataset.key = token;
      const signature = JSON.stringify([row,...row.parts.map(p => w.living.has(p.id))]);
      if (card.dataset.signature !== signature) {
        const focused = card.querySelector('button:focus-visible')?.dataset.body;
        card.innerHTML = mealCard(w,row);
        card.dataset.signature = signature;
        if (focused) (card.querySelector('[data-body="' + focused + '"]') ?? el.querySelector('summary')).focus({preventScroll:true});
      }
      if (content.children[index] !== card) content.insertBefore(card,content.children[index] ?? null);
      index++;
    }
    for (const card of cards.values()) card.remove();
  };
  el.ontoggle = refresh;
  refresh();
}
