import { exchangeDetail } from './exchanges.mjs';

const count = n => Number.isSafeInteger(n) && n >= 0;
function valid(row, tick) {
  return count(row?.since) && row.since < tick &&
    Number.isFinite(row.received) && row.received >= 0 &&
    Number.isFinite(row.lost) && row.lost >= 0 && row.received + row.lost > 0;
}

function energy(n) {
  if (n === 0) return '0';
  const v = Math.abs(n);
  return (n < 0 ? '−' : '') + (v < 0.005 ? '&lt;0.01' : v < 10000 ? v.toFixed(2) : v.toExponential(2));
}

function balance(label, when, { received, lost }) {
  const net = received - lost;
  return `<tr><th scope="row">${label}<small>${when}</small></th><td>${energy(received)}</td><td>${energy(lost)}</td>
    <td class="${net > 0 ? 'surplus' : net < 0 ? 'loss' : ''}">${net > 0 ? '+' : ''}${energy(net)}</td></tr>`;
}

// A recording can lack the whole report or just its recent pair. Derive
// balances from the two positive totals and identities from the current view.
export function exchangePanel(w, body) {
  const report = w.buffers ? (w.selectedId === body.id && w.exchanges) : exchangeDetail(w, body.id);
  if (!(w.rules >= 66) || !report || report.tick !== w.tick || !count(w.tick) || !valid(report, w.tick)) return '';
  const { since, pair } = report;
  let row = '', note = '', control = '';
  if (valid(pair, w.tick) && pair.since >= Math.max(since, w.tick - 60) && count(pair.id) && pair.id !== body.id &&
      count(pair.mutualTicks) && pair.mutualTicks <= w.tick - pair.since && count(pair.others)) {
    const other = w.living.get(pair.id);
    const relation = body.parentBodyId === pair.id || body.pollenParentId === pair.id ? 'Parent ' :
      other && (other.parentBodyId === body.id || other.pollenParentId === body.id) ? 'Offspring ' : '';
    const interval = w.tick - pair.since;
    const span = interval === 1 ? 'This tick' : 'Last ' + interval + ' ticks';
    row = balance('#' + pair.id, span, pair);
    const back = pair.mutualTicks === interval ? (interval === 1 ? 'Both took energy.' : 'Both took energy every tick.') :
      pair.mutualTicks > 0 ? 'Both took energy on ' + pair.mutualTicks + (pair.mutualTicks === 1 ? ' tick.' : ' ticks.') :
      (pair.received && pair.lost) ? 'They took energy on different ticks.' :
      pair.received ? 'Only #' + body.id + ' took energy.' : 'Only #' + pair.id + ' took energy.';
    note = `<p>${relation}#${pair.id} · ${pair.others ? 'Largest of ' + (pair.others + 1) + ' recent exchanges. ' : ''}${back}${pair.truncated ? ' The recent interval was shortened to fit the log.' : ''}</p>`;
    control = other
      ? `<button class="secondary" data-exchange="${pair.id}" data-owner="${body.id}">Track both in the water</button>`
      : `<small>#${pair.id} is no longer living.</small>`;
  }
  return `<div class="exchanges"><div class="sectionhead"><h3>Fang exchanges</h3><small>Energy · #${body.id}</small></div>
    <table aria-label="Energy transferred by fangs from the perspective of #${body.id}">
    <thead><tr><th>With</th><th>In</th><th>Out</th><th>Net</th></tr></thead>
    <tbody>${balance('All', 'After tick ' + since.toLocaleString(), report)}${row}</tbody></table>${note}${control}</div>`;
}
