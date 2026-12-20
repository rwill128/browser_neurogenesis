import { contactDiagram } from './contactDiagram.mjs';
import { validShellContact, validSide } from './biteFlow.mjs';
import { exchangeDetail } from './exchanges.mjs';
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { layerWork } from '../full-sim/js/classes/livingSurface.mjs';
import { LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { RING_RULES } from '../full-sim/js/classes/shellRing.mjs';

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

function amounts({ received, lost }) {
  const net = received - lost;
  return `<td title="${received}">${energy(received)}</td><td title="${lost}">${energy(lost)}</td>
    <td title="${net}" class="${net > 0 ? 'surplus' : net < 0 ? 'loss' : ''}">${net > 0 ? '+' : ''}${energy(net)}</td>`;
}

function balance(label, when, row) {
  return `<tr><th scope="row">${label}<small>${when}</small></th>${amounts(row)}</tr>`;
}

const pct = n => n > 0 && n < .0005 ? '&lt;0.1%' : (n * 100).toFixed(1) + '%';
const reading = (name, value) => `<div class="reading"><span>${name}</span><b>${value}</b></div>`;

// Motion energy and food reserves use different measures. Keep small but
// nonzero loads visible, with the full precision and units available on hover.
function measure(n, unit) {
  const value = n === 0 ? '0' : n < .001 || n >= 10000 ? n.toExponential(2) : String(+n.toPrecision(3));
  return `<span title="${n} ${unit}">${value}</span>`;
}

const workUnit = 'mass × (world units/tick)²';

function workSplit(load) {
  if (load.normalWork === undefined) return '';
  const closing = load.normalWork / load.work;
  // Use the recorded work after resolving normal/tangential coupling.
  // Impulse times initial slip would overstate dissipation as the tip slows.
  const frictionWork = load.work - load.normalWork;
  const friction = frictionWork / load.work;
  const share = n => n < 1 && n > .9995 ? '&gt;99.9%' : pct(n);
  return `<div class="work-split">
    <div aria-hidden="true"><i style="width:${100 * closing}%"></i></div>
    <span>Closing ${share(closing)}<b aria-label="Closing work">${measure(load.normalWork, workUnit)}</b></span>
    <span>Friction ${share(friction)}<b aria-label="Friction work">${measure(frictionWork, workUnit)}</b></span>
  </div>`;
}

// Both numbers are mechanical work. Compare with the actual remaining
// layer, using the width at impact even if the arm has since folded.
function removalCost(c) {
  const needed = c.before * layerWork(c.load.width, c.hardness);
  if (!(needed > 0 && Number.isFinite(needed))) return '';
  const balance = c.load.work - needed;
  const label = balance >= 0 ? 'Work left after wear' : 'Work shortfall';
  return reading('Work to clear coating', measure(needed, workUnit)) +
    reading(label, measure(Math.abs(balance), workUnit));
}

function wearNote(c, rules, show) {
  if (rules >= LOAD_RULES) {
    if (!c.load) return '';
    if (c.after === c.before) return '<p>No measurable coating loss on this strike.</p>';
    // At exact equality the patch clears, but no work is left to feed.
    // A zero reading for remaining coating cannot distinguish this case.
    if (c.paid && c.load.normalWork === c.before * layerWork(c.load.width, c.hardness))
      return '<p>Closing used all its work clearing the coating. Only friction left work for feeding.</p>';
    if (c.stationary > c.after) {
      if (show(c.stationary) === show(c.after)) return '<p>Friction added less than 0.01% of a full layer in wear.</p>';
      return `<p>Without friction, ${show(c.stationary)} coating would have remained.${c.paid ? ' That would have blocked this bite.' : ''}</p>`;
    }
    if (!c.tipRatio)
      return '<p>Only the round cell made contact. This model applies no friction to a core hit.</p>';
    if (!c.load.friction)
      return c.lateral ? '<p>The surfaces slid without friction. Closing alone caused the wear.</p>'
        : '<p>There was no sliding. Closing alone caused the wear.</p>';
    return c.after === 0 ? '<p>Closing alone would have worn through the coating.</p>' : '';
  }
  return c.stationary > c.after
    ? `<p>With no sideways motion, ${pct(c.stationary)} coating would have remained.${c.paid ? ' That would have blocked this bite.' : ''}</p>`
    : c.lateral === 0 ? '<p>The cells had no relative sideways motion. Contact alone caused the wear.</p>'
    : c.after === 0 ? '<p>This contact would have removed the last coating even without sideways motion.</p>' : '';
}

// Show a specific strike rather than attributing the window's total to
// the last fang. Reciprocal contacts on one tick resolve in strike order.
function shellContact(row, rules) {
  if (!row) return '';
  const c = row.contact;
  const load = rules >= LOAD_RULES && c.load;
  const near = n => n > c.after && pct(c.after) === pct(n);
  const show = load && (near(c.before) || near(c.stationary))
    ? n => n > 0 && n < .00005 ? '&lt;0.01%' : (n*100).toFixed(2) + '%' : pct;
  const angle = Math.acos(c.normal) * 180 / Math.PI;
  const slip = c.lateral > 0 && c.lateral < .001 ? '&lt;0.001' : c.lateral.toFixed(3);
  const width = load ? measure(load.width, 'world units') + ' units' : '';
  return `<div class="shell-contact">
    <div class="sectionhead"><h3>Last bite on coating</h3><small>Tick ${c.tick.toLocaleString()}</small></div>
    ${reading('#' + row.a + ' bit #' + row.b, c.paid ? energy(c.paid) + ' taken' : 'Blocked')}
    ${contactDiagram(c, rules)}
    ${c.tipRatio ? reading(load ? 'Tip diameter' : 'Tip width (projected)',
      load ? width + ' · ' + pct(c.tipRatio) + ' of fang' : pct(c.tipRatio) + ' of fang cell') +
      reading('Angle from head-on', angle.toFixed(1) + '°') : reading('Fang', width ? 'Core · ' + width : 'Core contact')}
    ${load ? reading('Closing speed', measure(load.closing, 'world units/tick') + ' units/tick') : ''}
    ${reading(load && !c.tipRatio ? 'Sideways speed of centers' : 'Sideways speed', slip + ' units/tick')}
    ${load ? reading('Normal impulse', measure(load.impulse, 'mass × world units/tick')) +
      reading('Friction impulse', measure(load.friction, 'mass × world units/tick')) +
      reading('Motion energy lost', measure(load.work, workUnit)) + workSplit(load) : ''}
    ${reading('Target hardness', pct(c.hardness))}
    ${load ? removalCost(c) : ''}
    ${reading(rules >= RING_RULES ? 'Coating at contact' : 'Target coating', show(c.before) + ' → ' + show(c.after))}
    <div class="shell-loss" aria-hidden="true"><i style="width:${100*c.after}%"></i><i style="width:${100*(c.before-c.after)}%"></i></div>
    ${wearNote(c, rules, show)}
    ${load ? '<p>A brain can sense touch and impact at the struck cell. It receives no tip width or attack type.</p>' : ''}
  </div>`;
}

function wornSide(row) {
  if (!row) return '';
  const s = row.side;
  return `<div class="shell-contact side-bite">
    <div class="sectionhead"><h3>Through a thin spot</h3><small>Tick ${s.tick.toLocaleString()}</small></div>
    ${reading('#'+row.a+' took from #'+row.b,energy(s.paid)+' energy')}
    ${reading('Cell '+s.cell+' before contact',pct(s.before))}
    ${reading('Opposite side',pct(s.opposite))}
    <p>The same work against the opposite side of this cell would have left no energy for the attacker. This holds the angle and width of the contact fixed.</p>
  </div>`;
}

// The attacker receives the payment, but the other animal blocks the bite.
// Use the measured window, including fully blocked pairs absent from the
// longer payment history. Stable ID order keeps each track button in place.
export function recentBites(w, body) {
  const { tick, biteFlow: flow } = w;
  const id = body.id;
  if (!(w.rules >= SURFACE_RULES) || !count(id) || !w.living.has(id) ||
      (w.buffers && w.selectedId !== id) || !Array.isArray(flow?.rows) ||
      !count(tick) || !count(flow.since) || flow.since >= tick || tick - flow.since > 60) return '';
  const pairs = new Map();
  let received = 0, lost = 0, latest, side;
  for (const row of flow.rows) {
    if (row?.a !== id && row?.b !== id) continue;
    const { a, b, last, gain, blocked, hits } = row;
    if (!count(a) || !count(b) || a === b || !count(last) || last <= flow.since || last > tick ||
        !Number.isFinite(gain) || gain < 0 || !count(blocked) || !count(hits) || !hits || blocked > hits) return '';
    if (validShellContact(row, flow.since, w.rules) && (!latest || row.contact.tick > latest.contact.tick ||
        (row.contact.tick === latest.contact.tick && row.contact.order > latest.contact.order))) latest = row;
    if (validSide(row,flow.since,w.rules) && (!side || row.side.tick > side.side.tick ||
        (row.side.tick === side.side.tick && row.side.order > side.side.order))) side = row;
    const other = a === id ? b : a;
    let pair = pairs.get(other);
    if (!pair) {
      pair = { other, received: 0, lost: 0, defended: 0, denied: 0 };
      pairs.set(other, pair);
    }
    if (a === id) {
      received += gain;
      pair.received += gain;
      pair.denied += blocked;
    } else {
      lost += gain;
      pair.lost += gain;
      pair.defended += blocked;
    }
  }
  if (!pairs.size) return '';
  const rows = [...pairs.values()].sort((a, b) => a.other - b.other).map(pair => {
    const { other, defended, denied } = pair;
    const opponent = w.living.has(other)
      ? `<button type="button" data-exchange="${other}" data-owner="${id}" aria-label="Track #${id} and #${other} in the water">#${other}<small>Track pair</small></button>`
      : `#${other}<small>No longer alive</small>`;
    const blocks = [
      defended ? `#${id}&nbsp;×${defended}` : '',
      denied ? `#${other}&nbsp;×${denied}` : '',
    ].filter(Boolean).join(' · ');
    return `<tbody><tr><th scope="rowgroup" rowspan="2">${opponent}</th>${amounts(pair)}</tr>
      <tr><td colspan="3">${blocks ? 'Blocks · ' + blocks : 'No bites blocked'}</td></tr></tbody>`;
  });
  const span = tick - flow.since;
  return `<section class="block bite-ledger">
    <div class="sectionhead"><h2>Recent bites</h2><small>${span === 1 ? 'This tick' : 'Last ' + span + ' ticks'}</small></div>
    <div class="exchanges"><table aria-label="Bite energy for #${id}">
      <thead><tr><th>Opponent</th><th>In</th><th>Out</th><th>Net</th></tr></thead>
      ${rows.join('')}
      ${pairs.size > 1 ? `<tfoot><tr><th scope="row">All</th>${amounts({ received, lost })}</tr></tfoot>` : ''}
    </table></div>
    <small>Bars under tags show energy in reserve.</small>
    ${wornSide(side)}
    ${shellContact(latest, w.rules)}
  </section>`;
}

// A recording can lack the whole report or just its recent pair. Derive
// balances from the two positive totals and identities from the current view.
export function exchangePanel(w, body, includePair = true) {
  const report = w.buffers ? (w.selectedId === body.id && w.exchanges) : exchangeDetail(w, body.id);
  if (!(w.rules >= 66) || !report || report.tick !== w.tick || !count(w.tick) || !valid(report, w.tick)) return '';
  const { since, pair } = report;
  let row = '', note = '', control = '';
  if (includePair && valid(pair, w.tick) && pair.since >= Math.max(since, w.tick - 60) && count(pair.id) && pair.id !== body.id &&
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
