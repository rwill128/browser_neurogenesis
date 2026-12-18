import { censusColors, censusLabels, censusTotals, censusGroup } from './censusMap.mjs';
import { localRun } from './ancestralRegions.mjs';

const el = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString();
const groups = Object.keys(censusLabels);
const swatch = (key) => '<i style="background:' + censusColors[key] + '"></i>';

export function censusKey(tick) {
  if (tick == null)
    return `<div class="censusPrompt">Where will their descendants live?
    <button class="primary" type="button" data-pin-census>Pin a census</button></div>`;
  return (
    `<div class="dietKey"><strong>Since tick ${fmt(tick)}</strong>` +
    groups.map((k) => `<span style="--dot:${censusColors[k]}">${censusLabels[k]}</span>`).join('') +
    '</div>'
  );
}

function bar(row) {
  return (
    '<span class="censusBar">' +
    groups
      .map((k) => `<i style="width:${(100 * row[k]) / (row.total || 1)}%;background:${censusColors[k]}"></i>`)
      .join('') +
    '</span>'
  );
}

// A full region list can be long. Keep its order and targets stable as
// residents move. Only text and segment widths change between frames.
export function refreshCensus(world, view, advance = false) {
  const start = world.ancestryTick;
  el('censusStart').hidden = start != null;
  el('censusResults').hidden = start == null;
  el('censusAge').textContent = start == null ? '' : '+' + fmt(world.tick - start) + ' ticks';
  if (start == null) return;
  const target = el('traceExample');
  const { all, rows, example: chosen, next } = censusTotals(world, Number(target.dataset.body));
  const example = advance ? next : chosen;
  const areas = world.regions.areas;
  el('censusSince').textContent = 'Compared with tick ' + fmt(start) + ' · ' + fmt(all.total) + ' living';
  el('censusSummary').innerHTML =
    bar(all) +
    '<div>' +
    groups.map((k) => `<span>${swatch(k)}${censusLabels[k]}<b>${fmt(all[k])}</b></span>`).join('') +
    '</div>';
  el('traceButtons').hidden = el('traceHint').hidden = example == null;
  el('nextTrace').hidden = all.established < 2;
  if (example != null) {
    target.dataset.body = example;
    target.textContent = 'Follow #' + example;
    el('traceHint').textContent =
      fmt(all.established) +
      (all.established === 1 ? ' descendant has' : ' descendants have') +
      ' at least three successive births in the current region on a path to an outside ancestor.';
  } else delete target.dataset.body;
  const here = world.regions.regionAt(view.x, view.y).id;
  const table = el('censusRows');
  if (table.children.length !== rows.length) {
    table.replaceChildren(
      ...rows.map((_, i) => {
        const button = document.createElement('button');
        button.dataset.region = i;
        button.innerHTML = '<span></span><b></b>' + bar(rows[i]);
        return button;
      }),
    );
  }
  rows.forEach((r, i) => {
    const button = table.children[i];
    button.classList.toggle('here', i === here);
    // Avoid invalidating layout for unchanged areas, especially at 32×.
    const stamp = [areas[i].name, r.outside, r.local, r.original, r.unknown].join('|');
    if (button.dataset.stamp === stamp) return;
    button.dataset.stamp = stamp;
    button.children[0].textContent = areas[i].name;
    button.children[1].textContent = fmt(r.outside) + ' / ' + fmt(r.total);
    const title = groups.map((k) => censusLabels[k] + ' ' + fmt(r[k])).join(' · ');
    button.title = title;
    button.setAttribute('aria-label', areas[i].name + ' · ' + title);
    for (const [j, k] of groups.entries())
      button.lastChild.children[j].style.width = (100 * r[k]) / (r.total || 1) + '%';
  });
}

// Names can come from a local save. Escape them before inserting panel markup.
const escapeName = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function censusDetail(world, body) {
  const detail = world.buffers ? world.censusDetail : world.ancestralRegions?.detail(body.id);
  if (!detail || (world.buffers && (world.selectedId !== body.id || detail.tick !== world.ancestryTick)))
    return '';
  const flags = body.ancestryStatus ?? world.ancestralRegions?.status(body);
  const group = censusGroup(flags);
  const first = detail.original ? 'Lived in' : 'Ancestors in';
  const places = detail.sources.map((i) => escapeName(world.regions.areas[i].name)).join(', ');
  const run = localRun(flags);
  return `<section class="block censusDetail"><div class="sectionhead"><h2>Regional ancestry</h2><small>Tick ${fmt(detail.tick)}</small></div>
    <strong>${swatch(group)}${censusLabels[group]}</strong>
    <p>Now in ${escapeName(world.regions.areas[body.observation.regionId].name)}.</p>
    ${places ? '<p>' + first + ' ' + places + ' at the census.</p>' : ''}
    ${detail.incomplete ? '<p>Some parental paths reach organisms already absent at the census.</p>' : ''}
    ${run === 3 ? '<p>At least three successive births in this region link this individual to an outside ancestor.</p>' : ''}
    <button class="secondary" type="button" data-show-census>View regional map</button></section>`;
}
