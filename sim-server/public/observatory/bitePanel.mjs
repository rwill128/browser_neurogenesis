import { tissueColor } from './tissues.mjs';
import { validBites } from './biteHistory.mjs';

const mint = '#7bf4d2',
  peach = '#ffab87';
const energy = (n) => (n > 0 && n < 0.01 ? '&lt;0.01' : n.toFixed(2));

function animal(shape, tint) {
  const lines = shape.links
    .map(([a, b]) => {
      const p = shape.cells[a],
        q = shape.cells[b];
      return 'M' + p[0] + ',' + p[1] + 'L' + q[0] + ',' + q[1];
    })
    .join('');
  const nodes = shape.cells
    .map(([x, y, r, role]) => {
      const color = tissueColor(role);
      return `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#0c1c2a" stroke="${tint}" stroke-width=".12"/><circle r="${r * 0.83}" fill="${color}" opacity=".12"/><circle r="${r * 0.55}" fill="${color}" opacity=".75"/><circle cx="${-r * 0.17}" cy="${-r * 0.19}" r="${r * 0.16}" fill="#fff" opacity=".48"/></g>`;
    })
    .join('');
  return `<path d="${lines}" fill="none" stroke="${tint}" stroke-width="1.25" opacity=".52"/>` + nodes;
}

// Both bodies come from this contact, even when the camera is now following
// a later sample. Use one spatial scale for the rings, cells and springs.
export function biteScene(e) {
  const [x, y] = e.back.cells[e.target];
  const gap = Math.hypot(x, y),
    scale = 63 / Math.max(0.001, e.actual, e.received, e.front.cells[e.fang][2] * 1.35);
  const hit = e.actual > e.received;
  const places =
    [2, 3, 4, 5, 6].find((n) => new Set([gap, e.actual, e.received].map((x) => x.toFixed(n))).size === 3) ??
    7;
  const label = (n) => n.toFixed(places);
  const ring = (r, c, dash = '') =>
    `<circle r="${r * scale}" fill="none" stroke="#061019" stroke-width="3.8" ${dash}/><circle r="${r * scale}" fill="none" stroke="${c}" stroke-width="1.75" ${dash}/>`;
  const result = hit ? 'reached' : 'missed';
  const title = 'Fang ' + (e.fang + 1) + ' of #' + e.id + ' ' + result + ' #' + e.prey + ' at tick ' + e.tick;
  const offset = 141 - x * scale * 0.35;
  return `<div class="biteTime"><span>#${e.id} · Fang ${e.fang + 1}</span><span>Tick ${e.tick.toLocaleString()}</span></div>
  <svg viewBox="0 0 282 146" role="img" aria-label="${title}">
    <g transform="translate(${offset} 73)">
      <g transform="scale(${scale})">${animal(e.back, '#87c9ef')}${animal(e.front, '#e7c881')}</g>
      ${ring(e.actual, mint)}${ring(e.received, peach, 'stroke-dasharray="4 3"')}
      <path d="M0 0L${x * scale} ${y * scale}" stroke="#ffffffaf" stroke-dasharray="2 2"/>
      <circle r="2.8" fill="#ff836b" stroke="#0e1622" stroke-width="1.5"/>
      <circle cx="${x * scale}" cy="${y * scale}" r="3.9" fill="white" stroke="#06111e" stroke-width="1.8"/>
    </g>
  </svg>
  <div class="biteLegend">
    <span>Prey #${e.prey} · distance</span><b>${label(gap)}</b>
    <span>Actual reach</span><b>${label(e.actual)}</b>
    <span>Reach with original links</span><b>${label(e.received)}</b>
  </div>
  <div class="biteEnergy"><span>Taken <b>${energy(e.taken)}</b></span><span>Stored <b>${energy(e.stored)}</b></span></div>`;
}
const key = (e) => [e.tick, e.id, e.fang, e.prey].join('/');
export function bitePanel({ current, visit, track }) {
  const el = (id) => document.getElementById(id);
  const panel = el('bitePanel'),
    toggle = el('biteOpen');
  let chosen, stamp, held;
  function reset() {
    chosen = stamp = held = null;
    panel.hidden = true;
    toggle.open = false;
    el('biteScene').replaceChildren();
  }
  function refresh(step = 0) {
    const world = current(),
      log = world?.bites;
    if (!log?.length || !validBites(log, world.tick)) {
      if (!panel.hidden) reset();
      return;
    }
    panel.hidden = false;
    if (!toggle.open) {
      el('biteCount').textContent = log.length + ' recent';
      return;
    }
    // A large basin can replace all eight examples between screen updates.
    // Hold the visible set without stopping any simulation or remote host.
    if (!held || world.recorded) held = log;
    el('biteCount').textContent = held.length + (world.recorded ? ' recorded' : ' shown');
    el('biteLatest').hidden = world.recorded || key(held.at(-1)) === key(log.at(-1));
    const items = held.slice().sort((a, b) => b.tick - a.tick);
    let i = chosen ? items.findIndex((e) => key(e) === key(chosen)) : -1;
    // When seeking a recording keep the same animal if it made another
    // qualifying decision. Never display evidence from a future frame.
    if (i < 0 && chosen && world.recorded) i = items.findIndex((e) => e.id === chosen.id);
    i = (Math.max(0, i) + step + items.length) % items.length;
    const e = (chosen = items[i]);
    el('biteIndex').textContent = i + 1 + ' / ' + items.length;
    el('biteNext').disabled = el('bitePrev').disabled = items.length === 1;
    for (const [id, name] of [
      [e.id, 'biteActor'],
      [e.prey, 'bitePrey'],
    ]) {
      const button = el(name);
      button.disabled = !world.living.has(id);
      button.textContent = (button.disabled ? 'Absent #' : 'Inspect #') + id;
    }
    el('bitePair').disabled = !world.living.has(e.id) || !world.living.has(e.prey);
    if (stamp === key(e)) return;
    stamp = key(e);
    el('biteOutcome').textContent =
      e.actual > e.received ? 'Learning put prey in reach' : 'Learning put prey out of reach';
    el('biteScene').innerHTML = biteScene(e);
  }
  toggle.ontoggle = () => {
    if (!toggle.open) chosen = held = null;
    refresh();
  };
  el('biteLatest').onclick = () => {
    chosen = held = null;
    refresh();
  };
  el('bitePrev').onclick = () => refresh(-1);
  el('biteNext').onclick = () => refresh(1);
  el('bitePair').onclick = () => chosen && track(chosen.id, chosen.prey);
  el('biteActor').onclick = () => chosen && visit(chosen.id);
  el('bitePrey').onclick = () => chosen && visit(chosen.prey);
  return { reset, refresh };
}
