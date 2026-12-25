import { shoreChoices } from './shoreLife.mjs';
import { pursuitChoices, showPursuit } from './courseWatch.mjs';
import { chaseChoices, showChase } from './chaseWatch.mjs';
import { biteChoices, biteStillLive, showBiteWatch } from './biteFinder.mjs';
import { claspWatchChoices, showClaspWatch } from './claspView.mjs';
import { splitChoices, showSplitWatch } from './branchLossView.mjs';
import { chemistryChoices, chemistryStillLive, showChemistryWatch } from './chemistryView.mjs';

const pairKey = r => Math.min(r.a,r.b) + '/' + Math.max(r.a,r.b);
const types = [
  ['watchPursuit', 'Pursuit', pursuitChoices, showPursuit, r => r.id + '/' + !!r.seed],
  ['watchChase', 'Chase', chaseChoices, showChase, r => r.id + '/' + r.target],
  ['watchBite', 'Bite', biteChoices, showBiteWatch, pairKey, biteStillLive],
  ['watchClasp', 'Grip', claspWatchChoices, showClaspWatch, pairKey],
  ['watchSplit', 'Split', splitChoices, showSplitWatch, r => r.id + '/' + r.tick],
  ['watchChemistry', 'Contact', chemistryChoices, showChemistryWatch, pairKey, chemistryStillLive],
];

// Start with the best example. Once browsing, keep surviving matches in
// order and append arrivals so changing scores can't skip the next animal.
export class WatchList {
  constructor(key) {
    this.key = key;
    this.reset();
  }
  reset() {
    this.items = [];
    this.index = 0;
    this.selected = undefined;
  }
  get shown() { return this.items[this.index]; }
  get watching() { return this.shown != null && this.key(this.shown) === this.selected; }
  update(rows) {
    if (this.selected === undefined || !rows.length) {
      this.items = rows;
      this.index = 0;
      return;
    }
    const fresh = new Map(rows.map(r => [this.key(r),r]));
    const items = [];
    // Leave the cursor at the gap if the watched animal disappeared.
    let gap = 0;
    for (const [i,old] of this.items.entries()) {
      if (i === this.index) gap = items.length;
      const key = this.key(old);
      if (fresh.has(key)) {
        items.push(fresh.get(key));
        fresh.delete(key);
      }
    }
    this.items = items.concat([...fresh.values()]);
    const found = this.items.findIndex(r => this.key(r) === this.selected);
    this.index = found < 0 ? gap % this.items.length : found;
  }
  // A press on the label promises the subject that was displayed even if
  // the scores change before release. A second press advances one place.
  choose(rows, step, fromNav = false) {
    const before = this.shown;
    const again = this.watching;
    this.update(rows);
    if (!step) {
      if (!before) return;
      const i = this.items.findIndex(r => this.key(r) === this.key(before));
      if (i < 0) return;
      this.index = i;
      return this.move(again ? 1 : 0);
    }
    // After expiry the next survivor is already at the gap.
    if (step > 0 && !this.watching && (fromNav || again)) return this.move(0);
    return this.move(step);
  }
  move(step) {
    const n = this.items.length;
    if (!n) return;
    this.index = (this.index + step + n) % n;
    this.selected = this.key(this.shown);
    return this.shown;
  }
}

function steps(container, label) {
  const prev = container.querySelector('[data-step="-1"]');
  const next = container.querySelector('[data-step="1"]');
  const count = container.querySelector('output');
  for (const [b,dir] of [[prev,'Previous'],[next,'Next']]) {
    const action = dir + ' ' + label.toLowerCase();
    b.setAttribute('aria-label', action);
    if (container.closest('#watchNav')) {
      const key = b === prev ? '[' : ']';
      b.title = action + ' (' + key + ')';
      b.setAttribute('aria-keyshortcuts',key);
    } else b.title = action;
  }
  return (list, ended = false) => {
    const n = list.items.length;
    const text = (ended ? '–' : list.index + 1) + ' / ' + n;
    if (count.textContent !== text) count.textContent = text;
    prev.disabled = next.disabled = n < (ended ? 1 : 2);
  };
}

export function watchCycle({current, follow, stop, notify}) {
  const el = id => document.getElementById(id);
  const nav = el('watchNav');
  const controls = nav.querySelector('.watch-steps');
  let active, switching, lastTick, paintNav;
  const rows = types.map(([id,label,choices,show,key,live]) => {
    const button = el(id);
    const group = document.createElement('div');
    group.className = 'watch-row';
    group.hidden = true;
    const arrows = controls.cloneNode(true);
    button.before(group);
    group.append(button, arrows);
    const row = {button,group,arrows,label,choices,show,live,list:new WatchList(key),paint:steps(arrows,label)};
    group.addEventListener('click', e => click(e,row));
    return row;
  });

  // Habitat buttons already show a count. Share the on-camera controls
  // without scanning the population for inactive groups.
  const zones = {water:'Sea',shore:'Shore',land:'Land',pushing:'Foot push',planted:'Ground grip'};
  const leftZone = {water:'Left sea',shore:'Left shore',land:'Left land',pushing:'Push ended',planted:'Grip ended'};
  for (const button of el('shoreLife').querySelectorAll('[data-zone]')) {
    const zone = button.dataset.zone;
    const row = {button, zone, label:zones[zone], list:new WatchList(r => r.id),
      choices:w => shoreChoices(w,zone).map(b => ({id:b.id}))};
    button.addEventListener('click', () => choose(row,0,false));
    rows.push(row);
  }

  function paint(row,w) {
    const {list,button,group,arrows} = row;
    if (!row.zone) {
      row.show(button,w,list.shown ?? null);
      group.hidden = button.hidden;
      arrows.hidden = button.disabled;
      if (!button.disabled) row.paint(list);
    }
    if (row === active) {
      const ended = !list.watching;
      const endLabel = leftZone[row.zone] ?? (row.label === 'Split' ? 'Split expired' : row.label + ' ended');
      el('watchKind').textContent = ended ? endLabel : row.label;
      if (!ended) el('watchSubject').textContent = row.zone ? '#' + list.shown.id : button.querySelector('span').textContent;
      paintNav(list,ended);
    }
  }

  function choose(row,step,fromNav) {
    const w = current();
    if (!w || !row) return;
    const {list,live} = row;
    const choices = row.choices(w);
    let match;
    if (!step && row.zone) {
      list.update(choices);
      match = list.move(list.watching ? 1 : 0);
    } else if (!step && live && !live(w,list.shown)) {
      list.update(choices);
    } else match = list.choose(choices,step,fromNav);
    if (!match) {
      paint(row,w);
      return notify(choices.length ? 'That encounter ended. Try another match.' : 'No matches left at this tick.');
    }
    switching = true;
    try { follow(row.zone ?? row.button.id,match); }
    finally { switching = false; }
    active = row;
    paintNav = steps(controls,row.label);
    paint(row,w);
    nav.hidden = false;
  }

  function click(e,row) {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    e.stopPropagation();
    choose(row,Number(b.dataset.step || 0),false);
  }
  nav.addEventListener('click',e => {
    const b = e.target.closest('button[data-step]');
    if (b && !b.disabled) choose(active,Number(b.dataset.step),true);
  });
  function dismiss() {
    if (switching) return;
    active = undefined;
    nav.hidden = true;
  }
  function close() {
    if (!active) return;
    const button = active.button;
    dismiss();
    stop();
    if (!button.hidden && !button.disabled) button.focus();
  }
  el('closeWatch').onclick = close;
  function reset() {
    dismiss();
    lastTick = undefined;
    for (const row of rows) {
      row.list.reset();
      row.version = undefined;
      if (!row.zone) row.group.hidden = row.button.hidden = row.button.disabled = true;
    }
  }
  function refresh(overview) {
    const w = current();
    if (!w) return;
    if (w.tick < lastTick) reset();
    lastTick = w.tick;
    for (const row of rows) {
      if ((!overview || row.zone) && row !== active) continue;
      if (row.group?.matches(':active')) continue;
      if (w.version != null && row.version === w.version) continue;
      row.version = w.version;
      row.list.update(row.choices(w));
      paint(row,w);
    }
  }
  return {refresh, reset, dismiss, close, get active() { return !!active; },
    step: dir => choose(active,dir,true)};
}
