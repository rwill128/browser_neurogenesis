import { nodeNames, tissueColor } from './tissues.mjs';
import { recordedRoute, retainedRoles, traceRecordedDescent } from './recordedDescent.mjs';

export const ROUTES_LAYER = 8;
export const routeColors = {
  source: '#ffbd63',
  markerSource: '#bd9bfd',
  descendant: '#57edc4',
  other: '#384e67',
};
export function routeTint(trace, id) {
  if (trace.tissueMode) {
    if (id === trace.origin) return routeColors.markerSource;
    const path = trace.paths.get(id);
    if (!path?.plan) return routeColors.other;
    return retainedRoles(path, trace.index) ? routeColors.descendant : routeColors.source;
  }
  return id === trace.origin
    ? routeColors.source
    : trace.paths.has(id)
      ? routeColors.descendant
      : routeColors.other;
}
const fmt = (n) => n.toLocaleString();
const xFor = (samples, tick) =>
  5 + (260 * (tick - samples[0].tick)) / Math.max(1, samples.at(-1).tick - samples[0].tick);

export function routeKey(trace) {
  if (trace.tissueMode)
    return `<div class="dietKey routeLegend"><strong>From #${trace.origin}</strong>
      <span style="--dot:${routeColors.markerSource}">Source</span>
      <span style="--dot:${routeColors.descendant}">On body</span>
      <span style="--dot:${routeColors.source}">Plan only</span>
      <span style="--dot:${routeColors.other}">Unconfirmed</span></div>`;
  return `<div class="dietKey routeLegend"><strong>From #${trace.origin}</strong>
    <span style="--dot:${routeColors.source}">Source</span>
    <span style="--dot:${routeColors.descendant}">Descendants</span>
    <span style="--dot:${routeColors.other}">Unconfirmed</span></div>`;
}

function chart(samples, tissue) {
  let peak = 1;
  for (const r of samples) peak = Math.max(peak, r.living);
  const y = (n) => 67 - (60 * n) / peak;
  // Separate stems. There is no evidence about population sizes in the gaps.
  let all = '',
    subset = '';
  for (const r of samples) {
    const x = xFor(samples, r.tick).toFixed(2);
    all += 'M' + x + ' 67V' + y(r.living).toFixed(2);
    const n = tissue ? r.present : r.crossed;
    if (n) subset += 'M' + x + ' 67V' + y(n).toFixed(2);
  }
  return `<g stroke-width="${Math.min(7, Math.max(1, 185 / samples.length))}" stroke-linecap="round">
    <path stroke="${tissue ? '#ffbd63' : '#57edc4'}" d="${all}"/>
    <path stroke="${tissue ? '#57edc4' : '#bd9bfd'}" d="${subset}"/></g>
    <path id="routeNow" stroke="#eefbff" stroke-dasharray="2 2" d="M0 0V74"/>
    <circle id="routeDot" r="3.7" fill="#0e1727" stroke="#eefbff" stroke-width="1.8"/>`;
}

// The active trace belongs only to an open recording. Store identity links
// and first sightings, never earlier body objects or a second simulation.
export function recordedRoutes({ player, showMap, clearMap, visit, notify, pause }) {
  const el = (id) => document.getElementById(id);
  const panel = el('recordedRoutes'),
    plot = el('routePlot');
  let trace, reading, peak, last;
  function clear() {
    reading?.abort();
    reading = trace = last = null;
    panel.hidden = el('routeProgress').hidden = true;
    plot.replaceChildren();
    clearMap();
  }
  function observations() {
    return trace.tissueMode ? trace.inheritance : trace.samples;
  }
  function mode(tissue, recenter = false) {
    if (!trace || (tissue && !trace.inheritance)) return;
    trace.tissueMode = tissue;
    const series = observations();
    panel.classList.toggle('tracingTissue', tissue);
    el('routeMode').hidden = !trace.inheritance;
    el('showTissue').setAttribute('aria-pressed', String(tissue));
    el('showPedigree').setAttribute('aria-pressed', String(!tissue));
    el('routeMetric').textContent = tissue ? 'Inherited in body plan' : 'Living descendants';
    el('routeSubset').textContent = tissue ? 'Still on body' : 'Through pollen';
    el('routeColumns').textContent = tissue ? 'On body / in plan' : 'Linked / living';
    el('routeNote').textContent = tissue
      ? 'Gold counts plans that retain a cell in the same role through every possible parent. Green shows where it is still on the body. Gaps can hide inheritance.'
      : 'Green counts descendants with a recorded path. Purple counts those with a pollen parent somewhere along it. Gaps can hide descendants.';
    plot.setAttribute(
      'aria-label',
      tissue ? 'Inherited in plan and still on body at each sample' : 'Observed descendants at each sample',
    );
    peak = 1;
    for (const r of series) peak = Math.max(peak, r.living);
    plot.innerHTML = chart(series, tissue);
    last = null;
    refresh(player().index);
    showMap(recenter);
  }
  el('showTissue').onclick = () => mode(true);
  el('showPedigree').onclick = () => mode(false);
  function refresh(index) {
    if (!trace || last === index) return;
    last = index;
    trace.index = index;
    const sample = observations()[index];
    el('routeCount').textContent = fmt(sample.living);
    el('routePollen').textContent = fmt(trace.tissueMode ? sample.present : sample.crossed);
    el('routeRegions').textContent = fmt(sample.regions) + (sample.regions === 1 ? ' region' : ' regions');
    const world = player().view;
    const regions = world.regions.areas.map((a) => ({ id: a.id, name: a.name, count: 0, total: 0 }));
    for (const b of world.population) {
      const r = regions[b.observation.regionId];
      const path = trace.paths.get(b.id);
      if (trace.tissueMode) {
        if (!path?.plan) continue;
        r.total++;
        if (retainedRoles(path, index)) r.count++;
      } else {
        r.total++;
        if (b.id !== trace.origin && path) r.count++;
      }
    }
    el('routeRegionRows').replaceChildren(
      ...regions
        .filter((r) => (trace.tissueMode ? r.total : r.count))
        .sort((a, b) => b.count - a.count)
        .map((r) => {
          const button = document.createElement('button');
          button.dataset.region = r.id;
          const value = document.createElement('b');
          value.textContent = fmt(r.count) + ' / ' + fmt(r.total);
          button.append(r.name, value);
          button.title = 'Visit ' + r.name;
          return button;
        }),
    );
    el('routeStamp').textContent = 'Tick ' + fmt(sample.tick);
    const x = xFor(trace.samples, sample.tick);
    el('routeNow').setAttribute('transform', 'translate(' + x + ' 0)');
    el('routeDot').setAttribute('cx', x);
    el('routeDot').setAttribute('cy', 67 - (60 * sample.living) / peak);
    const leaf = trace.paths.get(sample.deepest);
    el('visitDescendant').hidden = !leaf;
    if (leaf)
      el('visitDescendant').textContent =
        'Follow ' + leaf.depth + ' birth' + (leaf.depth === 1 ? '' : 's') + ' to #' + leaf.id;
  }
  async function start(id) {
    const p = player();
    if (!p || reading) return;
    pause(true);
    const request = (reading = new AbortController());
    el('routeProgress').hidden = false;
    try {
      const result = await traceRecordedDescent(p.source, id, request.signal, (i, n) => {
        el('routeRead').textContent = 'Tracing #' + id + ' · ' + i + ' / ' + n;
      });
      if (reading !== request) return;
      trace = result;
      panel.hidden = false;
      el('routeTitle').textContent = 'From #' + id;
      el('routeFirst').textContent = fmt(trace.samples[0].tick);
      el('routeLast').textContent = fmt(trace.samples.at(-1).tick);
      mode(false, true);
    } catch (e) {
      if (reading === request) notify('Could not trace descendants. ' + e.message, 5000);
    } finally {
      if (reading === request) {
        reading = null;
        el('routeProgress').hidden = true;
      }
    }
  }
  el('cancelRoute').onclick = () => {
    reading?.abort();
    reading = null;
    el('routeProgress').hidden = true;
  };
  el('clearRoute').onclick = clear;
  el('visitSource').onclick = () => visit(trace.paths.get(trace.origin).first, trace.origin);
  el('visitDescendant').onclick = () => visit(last, observations()[last].deepest);
  el('routeMap').onclick = () => showMap();
  plot.onclick = (e) => {
    const r = plot.getBoundingClientRect(),
      x = (270 * (e.clientX - r.left)) / r.width;
    let best = 0,
      gap = Infinity;
    for (const [i, s] of trace.samples.entries()) {
      const delta = Math.abs(x - xFor(trace.samples, s.tick));
      if (delta < gap) {
        best = i;
        gap = delta;
      }
    }
    player().seek(best);
  };
  el('details').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !player()) return;
    if (b.dataset.descendants != null) start(Number(b.dataset.descendants));
    if (b.dataset.routeId != null) visit(Number(b.dataset.sample), Number(b.dataset.routeId));
    if (b.hasAttribute('data-route-map') && trace) showMap();
  });
  return {
    clear,
    refresh,
    get trace() {
      return trace;
    },
  };
}

function inheritanceProfile(trace, id) {
  if (!trace.inheritance) return '';
  const p = trace.paths.get(id);
  if (!p.plan) return '<p>No continuous tissue link could be verified for this descendant.</p>';
  const body = retainedRoles(p, trace.index);
  const labels = (bits) =>
    nodeNames
      .map((name, i) =>
        bits & (1 << i)
          ? `<span class="pill"><i class="dot" style="--tone:${tissueColor(i)}"></i>${name}</span>`
          : '',
      )
      .join('');
  const missing = p.plan & ~body;
  return `<div class="routeTissue">
    ${body ? '<p>Inherited roles still on this body</p>' + labels(body) : ''}
    ${missing ? '<p>Inherited roles now in the plan only</p>' + labels(missing) : ''}
  </div>`;
}

export function routeProfile(world, id) {
  if (!world.recorded) return '';
  const trace = world.recordedTrace;
  const steps = trace ? recordedRoute(trace, id) : [];
  const actions = `<div class="routeActions">
    ${trace?.origin === id ? '' : `<button class="secondary" data-descendants="${id}">Trace descendants</button>`}
    ${trace ? '<button class="secondary" data-route-map>Descent map</button>' : ''}
  </div>`;
  if (steps.length <= 1) return actions;
  return (
    actions +
    `<section class="block routePath">
    <div class="sectionhead"><h2>From #${trace.origin}</h2><small>${steps.length - 1} birth${steps.length === 2 ? '' : 's'}</small></div>
    ${inheritanceProfile(trace, id)}
    <p>One recorded path. ${trace.inheritance ? 'Tissue can arrive by another path. ' : ''}Choose an organism to visit its first sighting.</p>
    <div>${steps
      .map(
        (s) => `<button data-route-id="${s.id}" data-sample="${s.first}"><span>
    <b>#${s.id}</b> · ${s.via ?? 'Source'}${s.both ? ' · both linked' : ''}</span>
    <small>${world.regions.areas[s.region].name} · ${fmt(trace.samples[s.first].tick)}</small></button>`,
      )
      .join('')}</div>
  </section>`
  );
}
