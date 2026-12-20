import { EXPECTATION_RULES, ANTICIPATION_RULES, validAnticipation, blendForecast } from '../full-sim/js/classes/expectation.mjs';

// The optimizer and the prediction for the pending choice stay in the simulation.
export function inspectExpectation(nd, rules) {
  if (!(rules >= EXPECTATION_RULES && nd.expectation)) return;
  const { count, last, error2, base2 } = nd.expectation;
  return { count, ...(last !== undefined && { last }), error2, base2 };
}

function amount(n) {
  const a = Math.abs(n);
  const digits = a && (a < .0005 || a >= 1000) ? a.toExponential(1) : a.toFixed(a >= 100 ? 2 : 3);
  return (n > 0 ? '+' : n < 0 ? '−' : '') + digits;
}

// All three bars share a zero in the middle and one scale for this tick.
function forecastRow(label, n, peak, color) {
  const dx = 49 * (n / peak);
  return `<div class="cost-rate"><span>${label}</span>
    <svg viewBox="0 0 100 14" width="100%" height="14" preserveAspectRatio="none" aria-hidden="true">
      <rect y="4" width="100" height="6" rx="3" fill="#243549"/>
      <rect x="${50 + Math.min(0, dx)}" y="4" width="${Math.abs(dx)}" height="6" rx="2" fill="${color}"/>
      <path d="M50 1V13" stroke="#90a5bb" vector-effect="non-scaling-stroke"/>
    </svg><b>${amount(n)}</b></div>`;
}

export function expectationPanel(nd, rules, reading, weight) {
  const { lastReward: observed, lastForecast: prior, expectation: e } = nd;
  if (!(rules >= EXPECTATION_RULES)) {
    if (!Number.isFinite(observed)) return '';
    return reading('Last energy feedback', observed.toFixed(3)) +
      (Number.isFinite(prior)
        ? reading('Expected before acting', prior.toFixed(3)) + reading('Difference', (observed - prior).toFixed(3))
        : '');
  }
  if (e?.count === 0 && e.last === undefined && e.error2 === 0 && e.base2 === 0 && prior === undefined)
    return '<p>No energy forecast has settled yet.</p>';
  if (!e || !Number.isSafeInteger(e.count) || e.count <= 0 ||
      ![observed, prior, e.last, e.error2, e.base2].every(Number.isFinite) ||
      e.error2 < (observed - e.last) ** 2 || e.base2 < (observed - prior) ** 2)
    return '<p>No settled energy comparison available.</p>';
  const blended = rules >= ANTICIPATION_RULES && validAnticipation(weight);
  const peak = Math.max(Math.abs(observed), Math.abs(prior), Math.abs(e.last), .001);
  const ticks = e.count.toLocaleString() + (e.count === 1 ? ' tick' : ' ticks');
  const rms = sum => Math.sqrt(sum / e.count).toFixed(3);
  return `<div class="cost-ledger">
    <div class="sectionhead"><h3>Energy feedback</h3><small>Last settled tick</small></div>
    ${forecastRow('Prior mean', prior, peak, '#88bde9')}
    ${forecastRow('Learned forecast', e.last, peak, '#c5a7ff')}
    ${forecastRow('Observed', observed, peak, '#70e1c1')}
    ${blended ? reading('Inherited forecast weight', (weight * 100).toFixed(1) + '%') +
      reading('Blended estimate', amount(blendForecast(prior, e.last, weight))) +
      reading('Observed − blended', amount(observed - blendForecast(prior, e.last, weight))) :
      reading('Observed − learned', amount(observed - e.last))}
    <small>RMS error over ${ticks} in this brain<br>Prior mean ${rms(e.base2)} · Learned ${rms(e.error2)}</small>
  </div>`;
}
