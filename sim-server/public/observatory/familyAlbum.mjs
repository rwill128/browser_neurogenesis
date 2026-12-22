import { hasShelves } from './dimensions.mjs';
import { TERRAIN_RULES } from './terrainEpoch.mjs';
import { ancestorLine } from './ancestorLine.mjs';
import { ancestorMap, portrait } from './ancestorMap.mjs';
import { nodeNames, tissueColor } from './tissues.mjs';

const fmt = (n) => n.toLocaleString();
const quantity = (n, one, many = one + 's') => fmt(n) + ' ' + (n === 1 ? one : many);

function anatomy(s) {
  const counts = new Map();
  for (let i = 3; i < s.cells.length; i += 4) counts.set(s.cells[i], (counts.get(s.cells[i]) ?? 0) + 1);
  return Array.from(
    counts,
    ([role, n]) =>
      '<span style="--tint:' +
      tissueColor(role) +
      '">' +
      nodeNames[role] +
      (n > 1 ? ' × ' + n : '') +
      '</span>',
  ).join('');
}

// This view owns only the chosen line and the small, detached portraits
// returned by the file reader. Switching a parent reads the recording again.
export function familyAlbum({ player, current, pause, visit, refresh }) {
  const el = (id) => document.getElementById(id);
  const dialog = el('ancestorDialog'),
    workspace = el('lineWorkspace'),
    list = el('lineList'),
    summary = el('lineSummary');
  let line,
    selected,
    job,
    whole = false,
    pollen = new Set();
  const map = ancestorMap(el('lineCanvas'), show);
  function clear() {
    job?.abort();
    job = line = selected = null;
    pollen.clear();
    whole = false;
    map.clear();
    list.replaceChildren();
    el('lineParents').onclick = el('lineNext').onclick = el('linePrev').onclick = null;
    if (dialog.open) dialog.close();
  }
  function paint() {
    map.draw(current(), line, selected, whole);
    el('lineExtent').textContent = whole ? 'Fit family' : 'Fit world';
    el('lineExtent').setAttribute('aria-pressed', String(whole));
  }
  function show(s) {
    if (!s || !line || job) return;
    const i = line.members.findIndex((m) => m.id === s.id);
    const member = line.members[i],
      seen = member.sightings,
      at = seen.indexOf(s);
    selected = s;
    const item = list.children[i];
    const previous = list.querySelector('[aria-current="true"]');
    if (previous !== item) {
      previous?.removeAttribute('aria-current');
      item.setAttribute('aria-current', 'true');
      item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    el('lineProfile').innerHTML =
      portrait(s) +
      '<div><h3>#' +
      s.id +
      ' <small>Generation ' +
      fmt(s.generation) +
      '</small></h3>' +
      '<div class="lineRoles">' +
      anatomy(s) +
      '</div></div>';
    const area = current().regions.areas[s.region];
    el('lineStamp').innerHTML =
      '<strong></strong><small>Tick ' + fmt(s.tick) + ' · ' + (at + 1) + ' of ' + seen.length + '</small>';
    el('lineStamp').firstChild.textContent = area?.name ?? 'Region ' + (s.region + 1);
    el('linePrev').disabled = at === 0;
    el('lineNext').disabled = at === seen.length - 1;
    el('linePrev').onclick = () => show(seen[at - 1]);
    el('lineNext').onclick = () => show(seen[at + 1]);
    const parents = el('lineParents');
    const missing = i === 0 && line.missing >= 0;
    if (s.donor >= 0 && s.parent >= 0) {
      const choice = (label, id, on) =>
        '<button aria-pressed="' + on + '" data-parent="' + id + '">' + label + ' #' + id + '</button>';
      parents.innerHTML =
        '<small>Trace through</small><div>' +
        choice('Seed parent', s.parent, !member.viaPollen) +
        choice('Pollen', s.donor, member.viaPollen) +
        '</div>';
      parents.onclick = (e) => {
        const button = e.target.closest('[data-parent]');
        if (!button || job || button.getAttribute('aria-pressed') === 'true') return;
        const next = new Set(pollen);
        if (member.viaPollen) next.delete(s.id);
        else next.add(s.id);
        scan(line.id, line.index, next, s);
      };
    } else {
      parents.onclick = null;
      parents.textContent =
        s.parent < 0 && s.donor < 0
          ? 'No parent recorded.'
          : s.donor >= 0
            ? 'Pollen parent #' + s.donor
            : 'Parent #' + s.parent;
    }
    el('lineNote').textContent = missing
      ? '#' + line.missing + ' is absent from these samples. This path ends here.'
      : 'Dots show recorded positions. The list shows each body at its first sighting. Movement between samples is unknown.';
    if (current().rules >= TERRAIN_RULES && hasShelves(current().habitat))
      el('lineNote').textContent += ' The seabed shows the open frame at tick ' + current().tick.toLocaleString() + '.';
    paint();
  }
  function populate(focus) {
    const rows = line.members.map((member) => {
      const first = member.sightings[0],
        item = document.createElement('button');
      const regions = new Set(member.sightings.map((s) => s.region)).size;
      item.dataset.lineId = member.id;
      item.innerHTML =
        portrait(first) +
        '<span><b>#' +
        member.id +
        '</b><small>Gen ' +
        member.generation +
        ' · ' +
        fmt(first.tick) +
        '</small></span>' +
        (regions > 1 ? '<em>' + regions + ' areas</em>' : member.donor >= 0 ? '<em>Cross</em>' : '');
      item.onclick = () => show(first);
      return item;
    });
    list.replaceChildren(...rows);
    const count = line.members.length - 1;
    summary.textContent =
      'To #' +
      line.id +
      ' · ' +
      quantity(count, 'birth') +
      ' · ' +
      quantity(line.regions, 'region') +
      ' · ' +
      quantity(line.shifts, 'region change');
    workspace.hidden = false;
    const restored =
      focus && line.members.find((m) => m.id === focus.id)?.sightings.find((s) => s.index === focus.index);
    show(restored ?? line.members.at(-1).sightings.at(-1));
  }
  async function scan(id, index, choices = new Set(), focus = null) {
    const owner = player();
    if (!owner) return;
    pause(true);
    job?.abort();
    const request = (job = new AbortController());
    if (!dialog.open) dialog.showModal();
    workspace.hidden = true;
    summary.textContent = 'Reading earlier sightings…';
    try {
      const result = await ancestorLine(owner.source, index, id, {
        pollen: choices,
        signal: request.signal,
        progress(i, n) {
          summary.textContent = 'Reading sample ' + fmt(i) + ' of ' + fmt(n) + '…';
        },
      });
      if (job !== request || owner !== player() || !dialog.open) return;
      job = null;
      line = result;
      pollen = choices;
      current().albumTarget = line.id;
      refresh();
      populate(focus);
    } catch (error) {
      if (job === request) summary.textContent = 'Could not trace this line. ' + error.message;
    } finally {
      if (job === request) job = null;
    }
  }
  dialog.addEventListener('close', () => {
    job?.abort();
    job = null;
  });
  new ResizeObserver(() => {
    if (!dialog.open || workspace.hidden || !selected || job) return;
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    paint();
  }).observe(el('lineCanvas'));
  el('lineExtent').onclick = () => {
    whole = !whole;
    paint();
  };
  el('lineVisit').onclick = () => {
    dialog.close();
    visit(selected.index, selected.id);
  };
  el('details').addEventListener('click', (e) => {
    const button = e.target.closest('button'),
      p = player();
    if (!p || !button) return;
    if (button.hasAttribute('data-line-return') && line) {
      pause(true);
      dialog.showModal();
      populate(selected);
    }
    if (button.dataset.lineStart != null) {
      const id = Number(button.dataset.lineStart);
      if (!current().living.has(id)) return;
      whole = false;
      scan(id, p.index);
    }
  });
  return {
    clear,
    get target() {
      return line?.id;
    },
  };
}
