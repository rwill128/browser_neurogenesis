import { PERIODIC_RULES, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { regionalSurvey, regionalChange } from './regionalSurvey.mjs';
import { geography, refreshGeography } from './surveyMap.mjs';
import { regionContours } from './censusMap.mjs';

const colors = ['#ffbd63', '#54e6d5'];
const intake = ['Light', 'Food', 'Prey'];
const number = (n) => n.toLocaleString();
const share = (n) =>
  n == null
    ? '—'
    : n > 0 && n < 0.0005
      ? '&lt;0.1%'
      : n < 1 && n > 0.9995
        ? '&gt;99.9%'
        : (100 * n).toFixed(1) + '%';
const signed = (n) => (n > 0 ? '+' : '') + number(n);
const row = (name, cells) =>
  '<tr><th scope="row">' + name + '</th>' + cells.map((x) => '<td>' + x + '</td>').join('') + '</tr>';
const table = (label, body) =>
  '<table aria-label="' +
  label +
  '"><thead><tr><th scope="col">' +
  label +
  '</th><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody>' +
  body +
  '</tbody></table>';

export function regionalPanel(getWorld, getCamera) {
  const el = (id) => document.getElementById(id);
  const panel = el('places'),
    map = el('placeMap'),
    pick = [el('placeA'), el('placeB')],
    mark = el('markPlace');
  let base,
    contours,
    areasOnMap,
    survey,
    reference,
    lastPaint,
    next = 0;
  const chosen = [];
  function init(world) {
    const { areas } = world.regions;
    const { x, y } = getCamera();
    const a = world.regions.regionAt(x, y);
    const far = (p) => world.rules >= PERIODIC_RULES
      ? wrapDelta(p.x - a.x, world.width) ** 2 + wrapDelta(p.y - a.y, world.height) ** 2
      : (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
    const b = areas.reduce((p, q) => (far(p) > far(q) ? p : q));
    for (const [i, select] of pick.entries()) {
      select.replaceChildren(...areas.map((r) => new Option(r.name, r.id)));
      select.value = String(i ? b.id : a.id);
    }
    areasOnMap = areas.map(() => new Path2D());
    base = geography(world, areasOnMap);
    const ctx = base.getContext('2d');
    ctx.scale(base.width / world.width, base.height / world.height);
    ctx.strokeStyle = '#b1d1e36e';
    ctx.lineWidth = (world.width / base.width) * 1.8;
    contours = regionContours(world);
    ctx.stroke(contours);
  }
  function paint(world, ids) {
    el('placeHint').textContent = 'Each dot is one organism. Tap to set ' + (next ? 'B' : 'A') + '.';
    const key = [world.tick, ...ids].join('/');
    if (key === lastPaint) return;
    lastPaint = key;
    const ctx = map.getContext('2d'),
      sx = map.width / world.width,
      sy = map.height / world.height;
    ctx.drawImage(base, 0, 0);
    for (const [i, id] of ids.entries()) {
      ctx.fillStyle = colors[i] + '38';
      ctx.fill(areasOnMap[id]);
    }
    const radius = world.scale <= 4 ? 3 : world.scale <= 8 ? 2 : 1.3;
    ctx.fillStyle = '#d7f6ff61';
    for (const b of world.population) {
      const c = b.getAveragePosition();
      ctx.fillRect(c.x * sx - radius / 2, c.y * sy - radius / 2, radius, radius);
    }
    for (const [i, id] of ids.entries()) {
      const { x, y } = world.regions.areas[id];
      const u = Math.max(24, Math.min(map.width - 24, x * sx)),
        v = Math.max(24, Math.min(map.height - 24, y * sy));
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.arc(u, v, 22, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#0a1721';
      ctx.font = 'bold 29px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(i ? 'B' : 'A', u, v + 1);
    }
  }
  function refresh() {
    const world = getWorld();
    if (!world || !panel.open || panel.hidden) return;
    if (!base) init(world);
    else if (refreshGeography(world, base)) base.getContext('2d').stroke(contours);
    if (survey?.tick !== world.tick) survey = regionalSurvey(world);
    const ids = pick.map((p) => Number(p.value));
    const rows = ids.map((id) => survey.rows[id]);
    for (const [i, id] of ids.entries()) {
      chosen[i] = id;
      const visit = el(i ? 'visitPlaceB' : 'visitPlaceA');
      visit.dataset.region = id;
      visit.setAttribute('aria-label', 'Visit ' + world.regions.areas[id].name);
    }
    paint(world, ids);
    el('placeTick').textContent = 'Tick ' + number(world.tick);
    mark.textContent = reference ? 'Clear mark' : 'Mark this tick';
    const change = ids.map((id) => regionalChange(reference, survey, id));
    const population = table(
      'Residents',
      row(
        'Living now',
        rows.map((r) => number(r.population)),
      ),
    );
    let balance = '';
    if (reference) {
      if (reference.tick === world.tick) balance = '<p>Marked at this tick. Advance or seek to compare.</p>';
      else if (change.every(Boolean)) {
        const [d] = change;
        balance =
          table(
            number(d.start) + ' → ' + number(d.end),
            row(
              'Living at start',
              change.map((v) => number(v.before)),
            ) +
              row(
                'Births − deaths',
                change.map((v) => number(v.births) + ' − ' + number(v.deaths)),
              ) +
              row(
                'Entries − exits',
                change.map((v) => number(v.arrivals) + ' − ' + number(v.departures)),
              ) +
              (change.some(v => v.introduced)
                ? row('Introduced', change.map(v => number(v.introduced ?? 0))) : '') +
              row(
                'Net change',
                change.map((v) => signed(v.net)),
              ) +
              row(
                'Living at end',
                change.map((v) => number(v.after)),
              ) +
              row(
                'Seeds in',
                change.map((v) => number(v.seeds)),
              ) +
              row(
                'Pollen in',
                change.map((v) => number(v.pollen)),
              ),
          ) + '<small>Entries and exits count organisms, including repeat crossings.</small>';
      } else balance = '<p>Regional counts do not reconcile across these ticks.</p>';
    }
    el('placeCounts').innerHTML = population + balance;
    const groups = rows.map((r) => r[el('placeAge').value]);
    el('placeDiet').innerHTML = table(
      'Mean share',
      row(
        'With intake',
        groups.map((c) => number(c.contributors) + ' / ' + number(c.eligible)),
      ) +
        intake
          .map((name, k) =>
            row(
              '<i class="dot"></i>' + name,
              groups.map((c) => share(c.shares?.[k])),
            ),
          )
          .join(''),
    );
  }
  function choose(i, id) {
    const other = pick[1 - i];
    if (Number(other.value) === id) other.value = String(chosen[i]);
    pick[i].value = String(id);
    next = 1 - i;
    refresh();
  }
  for (const [i, select] of pick.entries()) {
    select.onchange = () => choose(i, Number(select.value));
  }
  map.onclick = (e) => {
    const r = map.getBoundingClientRect(),
      w = getWorld();
    if (!w || !base) return;
    choose(
      next,
      w.regions.regionAt(
        ((e.clientX - r.left) * w.width) / r.width,
        ((e.clientY - r.top) * w.height) / r.height,
      ).id,
    );
  };
  panel.ontoggle = refresh;
  mark.onclick = () => {
    reference = reference ? null : regionalSurvey(getWorld());
    refresh();
  };
  el('placeAge').onchange = refresh;
  return {
    refresh,
    reset() {
      base = contours = areasOnMap = reference = survey = lastPaint = null;
      panel.open = false;
      for (const picker of pick) picker.replaceChildren();
      for (const id of ['placeTick', 'placeHint', 'placeCounts', 'placeDiet']) el(id).replaceChildren();
      map.getContext('2d').clearRect(0, 0, map.width, map.height);
      mark.textContent = 'Mark this tick';
      panel.hidden = getWorld().regions.areas.length < 2;
      next = 0;
      el('placeAge').value = 'all';
    },
  };
}
