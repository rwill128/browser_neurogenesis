// A survey counts events across generations. It never needs the live body list.
const { format } = new Intl.NumberFormat('en-US');

function rate(crossed, known) {
  if (!known) return '<td>—</td>';
  const pct = 100 * crossed / known;
  const value = pct > 0 && pct < 0.1 ? '&lt;0.1' : pct > 99.9 && pct < 100 ? '&gt;99.9' : Number(pct.toFixed(1));
  return `<td><b>${value}%</b><small>${format(crossed)} of ${format(known)}</small></td>`;
}

function canStart(w) {
  return w.canStartPassages && !w.recorded && w.habitat === 'archipelago' && w.rules >= 78 && w.rules <= 80;
}

export function passagePanel(w) {
  if (!w.passages) {
    if (!canStart(w)) return '';
    return `<p>Start a survey from the current tick. Earlier events stay outside the counts.</p>
      <button type="button" class="secondary" data-start-passages>Start tracking crossings</button>`;
  }
  const { start, banks, regions, bank } = w.passages;
  const stage = (label, total, crossed, known) => `<tr>
    <th scope="row">${label}<small>${total ? format(regions[total]) + ' total' : 'at destination'}</small></th>
    ${rate(regions[crossed], regions[known])}${rate(bank[crossed], bank[known])}</tr>`;
  const route = (label, key) => `<tr><th scope="row">${label}</th>
    <td>${format(regions[key])}</td><td>${format(bank[key])}</td></tr>`;
  return `<p class="passage-period">Since tick ${format(start)} · ${format(banks)} initial ${banks === 1 ? 'bank' : 'banks'}</p>
    <p>Totals include past generations. Named regions cover the map. Banks mark rich areas on the starting map.</p>
    <table aria-label="Pollen and seed crossings since tick ${format(start)}">
      <thead><tr><th scope="col">Crossings</th><th scope="col">Regions</th><th scope="col">Banks</th></tr></thead>
      <tbody>
        ${stage('Pollinations', 'pollinations', 'pollenCross', 'pollenKnown')}
        ${stage('First landings', 'landings', 'flightCross', 'flightKnown')}
        ${stage('Sprouts', 'sprouts', 'sproutCross', 'sproutKnown')}
      </tbody>
      <tbody class="passage-routes">
        ${route('Via pollen', 'viaPollen')}
        ${route('Via seed', 'viaSeed')}
        ${route('Via both', 'both')}
      </tbody>
      <tbody>
        ${stage('Left offspring', null, 'reproduced', 'sproutCross')}
      </tbody>
    </table>
    <p>Rates use known sites. A dash means no eligible events. A sprout carried by both pollen and seed counts once in the total.</p>
    <p>Left offspring counts arrivals that had a child born in the receiving area.</p>`;
}

// Keep the native disclosure, focus and any separate drill-down controls alive.
const displayed = new WeakMap();
export function showPassages(el, w) {
  if (!el) return;
  const signature = w.passages ? JSON.stringify(w.passages) : !!canStart(w);
  if (displayed.get(el) === signature) return;
  const html = passagePanel(w);
  el.hidden = !html;
  el.querySelector('#passageStats').innerHTML = html;
  displayed.set(el, signature);
}
