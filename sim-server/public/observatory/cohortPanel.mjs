import { usesRhythm } from './adaptiveView.mjs';
const { format } = new Intl.NumberFormat('en-US');
const segments = [
  ['reproduced', 'Had a child', '#73dec1'],
  ['died', 'Died without offspring', '#ef987f'],
  ['withoutChild', 'Childless at 1,800 ticks', '#89baff'],
  ['pending', 'Still tracking', '#415269'],
];

function headline(report) {
  // Use only a complete group in the closed summary. Early parents in
  // younger groups otherwise make the next generation look much faster.
  const last = report.groups.findLast((g) => g.complete && g.admitted);
  if (last) return last.medians ? format(last.medians.age) + ' ticks' : 'No offspring';
  if (report.groups.some((g) => g.admitted)) return 'Tracking';
  return report.groups[0]?.from > report.start + 1 ? 'No recent births' : 'Awaiting births';
}

function chosen(groups, from) {
  return (
    groups.find((g) => g.from === from) ??
    groups.findLast((g) => g.complete && g.admitted) ??
    groups.find((g) => g.admitted) ??
    groups.at(-1)
  );
}

function band(g, current) {
  const label =
    'Births in ticks ' +
    format(g.from) +
    '–' +
    format(g.to) +
    ', ' +
    (g.admitted ? format(g.reproduced) + ' of ' + format(g.admitted) + ' had a child' : 'no births') +
    (g.complete ? '' : ', in progress');
  return `<button type="button" data-born="${g.from}" aria-label="${label}" title="${label}"
    aria-pressed="${g === current}" class="${g.admitted ? '' : 'empty'}">${segments
      .map(([key, , color]) => (g[key] ? `<i style="flex:${g[key]};background:${color}"></i>` : ''))
      .join('')}</button>`;
}

export function cohortPanel(report, from, controller) {
  const genetic = controller === 'genetic';
  const { groups, horizon, span } = report;
  const g = chosen(groups, from);
  if (!g || !groups.some((x) => x.admitted)) {
    if (groups[0]?.from > report.start + 1)
      return `<p>No births since tick ${format(groups[0].from - 1)}. Older groups have left the chart.</p>`;
    return `<p>Waiting for the first birth. Each group includes all newborns in ${format(span)} ticks. Starting organisms are excluded.</p>`;
  }
  const m = g.medians;
  return `<p>Each bar follows newborns for their first ${format(horizon)} ticks. Select a birth group to compare outcomes.</p>
    <div class="cohort-bars" role="group" aria-label="Outcomes by birth group, oldest first">${groups.map((x) => band(x, g)).join('')}</div>
    <div class="cohort-axis"><span>Tick ${format(groups[0].from)}</span><span>${format(span)} ticks per bar</span></div>
    <div class="reading"><strong>Born ${format(g.from)}–${format(g.to)}</strong><small>${g.complete ? 'Complete' : 'In progress'}</small></div>
    ${
      g.admitted
        ? `<p>${format(g.admitted)} newborn${g.admitted === 1 ? '' : 's'}</p>
    ${segments
      .map(
        ([key, name, color]) =>
          `<div class="cohort-key"><i style="background:${color}"></i><span>${name}</span><b>${format(g[key])}</b><small>${format(Math.round((1000 * g[key]) / g.admitted) / 10)}%</small></div>`,
      )
      .join('')}
    ${
      m
        ? `<h3>Medians at first child</h3>
     <div class="cohort-medians">
      <span>Age in ticks<b>${format(m.age)}</b></span>
      <span>${usesRhythm(controller) ? 'Command ticks' : 'Decision ticks'}<b>${format(m.choices)}</b></span>
      ${genetic ? '' : `<span>Updates<b>${format(m.updates)}</b></span>`}
     </div>
     ${genetic ? '' : `<p>Parents with no learning updates by then · ${format(g.noUpdates)} of ${format(g.reproduced)}</p>`}`
        : `<p>${g.complete ? 'No offspring within the first 1,800 ticks.' : 'No offspring recorded yet.'}</p>`
    }
     ${g.complete || !m ? '' : '<p>The median can rise as slower parents have their first child.</p>'}`
        : '<p>No births in this group.</p>'
    }`;
}

// Retain the disclosure and focus as a live inspection advances. Keep a
// selected birth interval anchored until the interval leaves the history.
const surveys = new WeakMap();
export function showCohorts(el, w) {
  if (!el) return;
  const report = w.cohorts;
  el.hidden = !report;
  let s = surveys.get(el);
  if (!report) {
    if (s) {
      s.report = null;
      s.from = null;
      s.key = null;
      s.html = null;
      s.body.replaceChildren();
    }
    return;
  }
  if (!s) {
    s = { body: el.querySelector('.cohort-body'), label: el.querySelector('summary small') };
    surveys.set(el, s);
    const render = () => {
      if (!s.report || !el.open) return;
      const html = cohortPanel(s.report, s.from, s.controller);
      if (s.html === html) return;
      const active = s.body.contains(document.activeElement) ? document.activeElement.dataset.born : null;
      s.body.innerHTML = s.html = html;
      if (active) s.body.querySelector(`[data-born="${Number(active)}"]`)?.focus({ preventScroll: true });
    };
    s.render = render;
    el.addEventListener('toggle', render);
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-born]');
      if (!b || !s.report) return;
      s.from = Number(b.dataset.born);
      render();
    });
  }
  if (s.key !== w.seed || w.tick < s.tick || !report.groups.some((g) => g.from === s.from)) s.from = null;
  s.key = w.seed;
  s.tick = w.tick;
  s.report = report;
  s.controller = w.controller;
  const title = headline(report);
  if (s.label.textContent !== title) s.label.textContent = title;
  s.render();
}
