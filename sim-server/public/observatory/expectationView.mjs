import { OUTLOOK_RULES, HORIZON } from '../full-sim/js/classes/mouthOutlook.mjs';
import { EXPECTATION_RULES, ANTICIPATION_RULES, validAnticipation, blendForecast } from '../full-sim/js/classes/expectation.mjs';
import { FRINGE_RULES } from '../full-sim/js/classes/mouthFringe.mjs';

// The optimizer and the prediction for the pending choice stay in the simulation.
export function inspectExpectation(nd, rules) {
  if (!(rules >= EXPECTATION_RULES && nd.expectation)) return;
  const { count, last, error2, base2, fringe } = nd.expectation;
  const data = { count, ...(last !== undefined && { last }), error2, base2 };
  if (rules >= FRINGE_RULES && fringe) {
    const { signal, before, samples, error2, reach, recent } = fringe;
    data.fringe = { samples, error2, ...(signal !== undefined && { signal, before }),
      ...(reach !== undefined && { reach }) };
    if (recent) {
      const { at, signal, before, predicted, reward, paid, weighted } = recent;
      data.fringe.recent = { at, signal, before, predicted, reward, paid,
        ...(weighted !== undefined && { weighted }) };
    }
  }
  const o = nd.expectation.outlook;
  if (rules >= OUTLOOK_RULES && o?.recent) {
    const { at, signal, prior, single, predicted, observed, credit } = o.recent;
    data.outlook = { count:o.count, recent:{ at, signal, prior, single, predicted, observed, credit } };
  }
  return data;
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

// Keep the two estimates, the outcome and the payment on the same settled
// choice. The newest decision may be pending or have no mouth reading.
function settledFringe(e, observed) {
  const f = e.fringe;
  if (!f || !Number.isSafeInteger(f.samples) || f.samples < 0 || f.samples > e.count ||
      ![f.before, f.signal, f.error2].every(Number.isFinite) || f.signal < 0 || f.signal > 1 ||
      f.error2 < (observed - f.before) ** 2) return;
  const r = f.recent;
  if (!f.samples) return !r && !f.signal ? f : undefined;
  if (!r || !Number.isSafeInteger(r.at) || r.at < f.samples || r.at > e.count ||
      ![r.signal, r.before, r.predicted, r.reward, r.paid].every(Number.isFinite) ||
      r.signal <= 0 || r.signal > 1 || r.paid < 0 ||
      (r.at === e.count ? r.signal !== f.signal || r.before !== f.before ||
        r.predicted !== e.last || r.reward !== observed : f.signal !== 0)) return;
  return f;
}

function mouthForecast(f, count, reading) {
  const r = f.recent;
  if (!r) return '<small>No mouth signal in settled choices yet.</small>';
  const age = count - r.at;
  const when = age ? age.toLocaleString() + (age === 1 ? ' sample ago' : ' samples ago') : 'Last settled tick';
  const peak = Math.max(Math.abs(r.before), Math.abs(r.predicted), Math.abs(r.reward), .001);
  const signal = r.signal === 1 ? 'Touch · 100%' : 'Fringe only · ' +
    (r.signal < .001 ? '&lt;0.1' : r.signal > .999 ? '&gt;99.9' : (100 * r.signal).toFixed(1)) + '%';
  const reach = Number.isFinite(f.reach) && f.reach >= 0 && f.reach <= 1
    ? '<br>Fringe reach · ' + (100 * f.reach).toFixed(1) + '% of mouth radius' : '';
  return `<div class="cost-ledger" id="mouthForecast">
    <div class="sectionhead"><h3>Energy forecast</h3><small>${when}</small></div>
    ${reading('Last mouth signal', signal)}
    ${forecastRow('Without signal', r.before, peak, '#88bde9')}
    ${forecastRow('With signal', r.predicted, peak, '#c5a7ff')}
    ${forecastRow('Actual feedback', r.reward, peak, '#70e1c1')}
    ${Number.isFinite(r.weighted) ? reading('Blended estimate', amount(r.weighted)) : ''}
    ${reading('Gross loose food · all mouths', amount(r.paid))}
    <small>Strongest signal before the choice. Feedback includes other gains and costs.<br>${f.samples.toLocaleString()} of ${count.toLocaleString()} samples with signal${reach}</small>
  </div>`;
}

// Only compare completed horizons. Both estimates were frozen on the
// first reading, before the outcome or any of the following actions.
function outlookPanel(e, reading) {
  const o = e.outlook, r = o?.recent;
  if (!r || !Number.isSafeInteger(o.count) || o.count < 1 ||
      !Number.isSafeInteger(r.at) || r.at < o.count || r.at+HORIZON > e.count ||
      ![r.signal,r.prior,r.single,r.predicted,r.observed,r.credit].every(Number.isFinite) ||
      !(r.signal > 0 && r.signal < 1 && r.prior >= 0 && r.prior <= 1) ||
      Math.abs(r.single)>128 || Math.abs(r.predicted)>128 || Math.abs(r.credit)>Math.abs(r.predicted)) return '';
  const peak = Math.max(Math.abs(r.single),Math.abs(r.predicted),Math.abs(r.observed),.001);
  const percent = n => n === 1 ? '100%' : n === 0 ? '0%' :
    n > .999 ? '&gt;99.9%' : n < .001 ? '&lt;0.1%' : (n*100).toFixed(1)+'%';
  const age = e.count-r.at-HORIZON;
  const when = age ? age.toLocaleString()+(age===1?' step ago':' steps ago') : 'Just settled';
  return `<div class="cost-ledger" id="mouthOutlook">
    <div class="sectionhead"><h3>12-step forecast</h3><small>${when}</small></div>
    ${reading('Mouth signal',percent(r.prior)+' → '+percent(r.signal))}
    <small>Energy above the usual estimate over the next 12 steps</small>
    ${forecastRow('Strength only',r.single,peak,'#88bde9')}
    ${forecastRow('With change',r.predicted,peak,'#c5a7ff')}
    ${forecastRow('Actual outcome',r.observed,peak,'#70e1c1')}
    ${reading('After inherited weight',amount(r.credit))}
    <small>Later steps count less. Feedback includes all gains and costs after the original step.
      Different particles can trigger successive readings. ${o.count.toLocaleString()} complete ${o.count===1?'forecast':'forecasts'}.</small>
  </div>`;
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
  const fringe = rules >= FRINGE_RULES && settledFringe(e, observed);
  const estimate = fringe?.signal && Number.isFinite(fringe.recent.weighted)
    ? fringe.recent.weighted : blended && blendForecast(prior, e.last, weight);
  return (rules >= OUTLOOK_RULES ? outlookPanel(e, reading) : '') +
    (fringe ? mouthForecast(fringe, e.count, reading) : '') + `<div class="cost-ledger">
    <div class="sectionhead"><h3>Energy feedback</h3><small>Last settled tick</small></div>
    ${forecastRow('Prior mean', prior, peak, '#88bde9')}
    ${forecastRow('Learned forecast', e.last, peak, '#c5a7ff')}
    ${forecastRow('Observed', observed, peak, '#70e1c1')}
    ${blended ? reading('Inherited forecast weight', (weight * 100).toFixed(1) + '%') +
      reading('Blended estimate', amount(estimate)) +
      reading('Observed − blended', amount(observed - estimate)) :
      reading('Observed − learned', amount(observed - e.last))}
    <small>RMS error over ${ticks} in this brain<br>Prior mean ${rms(e.base2)} · Learned ${rms(e.error2)}${fringe?.samples ? '<br>Without mouth signal ' + rms(fringe.error2) : ''}</small>
  </div>`;
}
