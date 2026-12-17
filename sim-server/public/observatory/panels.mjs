import { family, nodeNames, pigment, habitats } from './world.mjs';
import { icon } from './icons.mjs';

const el = (id) => document.getElementById(id);
export const clock = (tick) =>
  [Math.floor(tick / 3600), Math.floor(tick / 60) % 60].map((n) => String(n).padStart(2, '0')).join(':');
const dot = (color) => '<i class="dot" style="--tone:' + color + '"></i>';
const bar = (n, color) =>
  '<div class="bar" style="--tone:' + color + '"><div style="width:' + Math.min(100, n) + '%"></div></div>';
const reading = (key, value) => '<div class="reading"><span>' + key + '</span><b>' + value + '</b></div>';
const metric = (label, value) => '<div>' + label + '<b>' + value + '</b></div>';

/** Miniature portraits use live geometry rather than a library of animal icons. */
function portrait(body) {
  const { minX, minY, width, height } = body.getBoundingBox();
  const size = Math.max(width, height, 1) * 1.24;
  const color = pigment(body.lineageRootId);
  const links = body.springs
    .map(({ p1: a, p2: b }) => 'M' + a.pos.x + ',' + a.pos.y + 'L' + b.pos.x + ',' + b.pos.y)
    .join('');
  const nodes = body.massPoints
    .map(
      ({ pos: { x, y }, radius: r }) =>
        `<circle cx="${x}" cy="${y}" r="${r * 1.06}" stroke="${color}" stroke-width=".5" fill="#152532"/><circle cx="${x}" cy="${y}" r="${r * 0.65}" fill="${color}"/>`,
    )
    .join('');
  return `<svg class="mini" aria-hidden="true" viewBox="${minX + (width - size) / 2} ${minY + (height - size) / 2} ${size} ${size}"><path fill="none" stroke="${color}" stroke-width=".94" d="${links}"/>${nodes}</svg>`;
}

function historyChart(w) {
  const a = w.history;
  el('span').textContent = 'Last ' + Math.max(1, Math.round((w.tick - a[0].tick) / 60)) + 's';
  if (el('chart').hasAttribute('hidden')) return dietChart(a);
  const low = Math.max(0, Math.min(...a.map((p) => p.count)) - 3),
    high = Math.max(...a.map((p) => p.count)) + 3;
  const ys = a.map((p) => 73 - (64 * (p.count - low)) / (high - low));
  const x = (i) => 3 + (269 * i) / Math.max(1, a.length - 1);
  const path = ys.map((y, i) => (i ? 'L' : 'M') + x(i) + ',' + y).join('');
  el('area').setAttribute('d', path + 'L' + x(ys.length - 1) + ',83L3,83Z');
  el('line').setAttribute('d', path);
  el('tip').setAttribute('cx', x(ys.length - 1));
  el('tip').setAttribute('cy', ys.at(-1));
  el('chart').setAttribute(
    'aria-label',
    'Population over time, ' + a[0].count + ' to ' + a.at(-1).count + ' organisms',
  );
}

/** Update only the active pane, at a lower frequency than the physical world. */
export function overview(w) {
  historyChart(w);
  for (const [id, n] of Object.entries({
    count: w.population.length,
    births: w.births,
    deaths: w.deaths,
    generation: w.maxGeneration,
  }))
    el(id).textContent = n;
  const families = new Map();
  const mixes = new Set();
  for (const body of w.population) {
    mixes.add(body.observation.cellMix);
    const root = body.lineageRootId;
    if (!families.has(root)) families.set(root, { root, count: 0, body });
    const line = families.get(root);
    line.count++;
    if (line.body.generation < body.generation) line.body = body;
  }
  el('diversity').textContent = families.size + ' living';
  el('mixes').textContent = mixes.size + (mixes.size === 1 ? ' cell mix' : ' cell mixes');
  const top = [...families.values()].sort((a, b) => b.count - a.count || a.root - b.root).slice(0, 5);
  el('families').innerHTML = top
    .map(
      ({ root, count, body }) =>
        `<button class="family" data-root="${root}" title="Inspect ${family(root)} · ${count} living">
      ${portrait(body)}<div class="barbox">${family(root)}${bar((100 * count) / top[0].count, pigment(root))}</div><b>${count}</b>${icon('right')}</button>`,
    )
    .join('');
  el('events').innerHTML =
    w.events
      .slice(0, 4)
      .map(
        (e) =>
          `<button class="log" data-body="${e.id}" data-root="${e.root}">${dot(pigment(e.root))}<span><strong>${family(e.root)} #${e.id}</strong>${e.text}</span><time>${clock(e.tick)}</time></button>`,
      )
      .join('') || '<p>The first birth will appear here.</p>';
}

export function details(w, body, follow) {
  const pane = el('details');
  if (!body) {
    // The empty inspector has no live values. Keep its focus and hit target
    // stable even when an expensive tick spans several display frames.
    if (pane.querySelector('#pick')) return;
    pane.innerHTML =
      '<section class="block"><h2>Inspect an organism</h2><p>Select a glowing cluster in the water to see how it feeds, moves and reproduces.</p><button class="secondary" id="pick">Find an organism</button></section>';
    return;
  }
  const { observation: obs, lineageRootId: root, id } = body;
  const alive = w.living.has(id),
    parent = w.living.get(body.parentBodyId);
  const descendants = w.population.filter((b) => b.parentBodyId === id);
  const relatives = w.population.filter((b) => b.lineageRootId === root && b.id !== id);
  const sources = [
    ['Light', body.energyGainedFromPhotosynthesis, '#bde978'],
    ['Food', body.energyGainedFromEating, '#ffd376'],
    ['Predation', body.energyGainedFromPredation, '#ff8d78'],
  ];
  const sum = sources.reduce((n, s) => n + s[1], 0);
  const counts = new Map();
  for (const p of body.massPoints) counts.set(p.nodeType, (counts.get(p.nodeType) || 0) + 1);
  pane.innerHTML = `<section class="block profile">
    ${body.massPoints.length ? portrait(body) : ''}
    <h2 style="color:${pigment(root)}">${family(root)} #${id}</h2>
    <small>${alive ? 'Generation ' + body.generation + ' · ' + (body.massPoints.some((p) => p.neuronData?.isBrain) ? 'Neural control' : 'Reflex control') : 'Died · ' + (body.unstableReason === 'energy_depleted' ? 'Energy depleted' : body.unstableReason === 'node_old_age_exhaustion' ? 'Old age' : 'Unstable body')}</small>
    ${alive ? `<button class="secondary" id="follow">${icon('follow')}${follow ? 'Stop following' : 'Follow organism'}</button>` : ''}
    <div class="metrics">${metric('Age', clock(body.absoluteAgeTicks))}${metric('Cells', body.massPoints.length)}${metric('Young', obs.offspring)}</div>
    </section>
    <section class="block"><div class="sectionhead"><h2>Energy</h2><small>${Math.round(body.creatureEnergy)} / ${Math.round(body.currentMaxEnergy)}</small></div>
    ${bar((body.creatureEnergy * 100) / Math.max(1, body.currentMaxEnergy), '#7ce9c8')}
    <p>${alive ? 'Reproduction threshold · ' + Math.round(body.reproductionEnergyThreshold) + ' energy' : 'Lifetime intake'}</p>
    ${sum ? sources.map(([s, v, c]) => reading(dot(c) + s, Math.round((v * 100) / sum) + '%')).join('') : '<small>No energy collected yet.</small>'}
    </section>
    <section class="block"><h2>Inheritance</h2>
    <p>${obs.parent === null ? 'Founding organism' : 'Parent #' + obs.parent + ' · ' + (parent ? 'living' : 'deceased') + '<br>' + obs.change}</p>
    ${reading('Living relatives', relatives.length)}
    ${reading('Living offspring', descendants.length)}
    ${reading('Others with this cell mix', w.population.filter((b) => b !== body && b.observation.cellMix === obs.cellMix).length)}
    ${reading('Growth events', body.growthEventsCompleted || 0)}
    <div style="height:13px"></div>
    ${
      descendants.length
        ? `<button class="secondary" data-body="${descendants.at(-1).id}">View youngest offspring ${icon('right')}</button>`
        : relatives.length
          ? `<button class="secondary" data-body="${relatives[0].id}">View a relative ${icon('right')}</button>`
          : ''
    }
    ${
      obs.ancestors.length
        ? '<h3>Recent ancestors</h3>' +
          obs.ancestors
            .map(
              (a) =>
                `<button class="ancestor" data-body="${a.id}" ${w.living.has(a.id) ? '' : 'disabled'}><b>G${a.generation} · #${a.id} · ${a.cells} inherited cells ${w.living.has(a.id) ? '↗' : ''}</b><small>${a.change}</small></button>`,
            )
            .join('')
        : ''
    }
    <h3>Cell functions</h3>${[...counts].map(([type, n]) => '<span class="pill">' + nodeNames[type] + ' × ' + n + '</span>').join('')}
    </section>`;
}

const settings = {
  light: ['Sunlight', 'Energy available to chloroplasts.'],
  food: ['Food supply', 'Rate at which new food enters the water.'],
  current: ['Current strength', 'Strength of currents throughout the water.'],
  mutation: [
    'Anatomy variation',
    'Scales inherited changes to cell roles and shape. Other traits can still vary.',
  ],
};
export function tune(world) {
  el('settings').innerHTML = Object.entries(settings)
    .map(
      ([key, [label, hint]]) =>
        `<label><div class="sectionhead">${label}<output id="${key}Value">${world.controls[key]}%</output></div>
    <input type="range" min="0" max="200" step="1" value="${world.controls[key]}" data-setting="${key}" aria-label="${label}">
    <small>${hint}</small></label>`,
    )
    .join('');
  el('settings').oninput = ({ target }) => {
    const key = target.dataset.setting;
    world.controls[key] = Number(target.value);
    el(key + 'Value').textContent = target.value + '%';
  };
  el('resetSettings').onclick = () => {
    Object.assign(world.controls, habitats[world.habitat]);
    tune(world);
  };
}

/** Smooth bursty meals over one second. Legend totals use the full visible window. */
function dietChart(samples) {
  const colors = ['#bde978', '#ffd376', '#ff8d78'],
    names = ['Light', 'Food', 'Prey'];
  const totals = [0, 0, 0],
    recent = [0, 0, 0],
    curves = [[], [], []];
  for (const [i, s] of samples.entries()) {
    for (let k = 0; k < 3; k++) {
      totals[k] += s.intake[k];
      recent[k] += s.intake[k] - (samples[i - 4]?.intake[k] || 0);
    }
    const sum = recent[0] + recent[1] + recent[2];
    let y = 80;
    for (let k = 0; k < 3; k++) {
      if (sum > 1e-6) y -= (76 * recent[k]) / sum;
      curves[k].push(y);
    }
  }
  const total = totals.reduce((a, b) => a + b, 0);
  el('sources').innerHTML = totals
    .map(
      (v, i) =>
        '<div>' +
        dot(colors[i]) +
        names[i] +
        '<b>' +
        (total ? Math.round((v / total) * 100) + '%' : '–') +
        '</b></div>',
    )
    .join('');
  el('dietChart').innerHTML = curves
    .map((curve, k) => {
      const points = curve.map((y, i) => 'L' + (275 * i) / Math.max(1, curve.length - 1) + ',' + y).join('');
      return '<path d="M0,80' + points + 'L275,80Z" fill="' + colors[k] + '" fill-opacity=".77"/>';
    })
    .reverse()
    .join('');
}
