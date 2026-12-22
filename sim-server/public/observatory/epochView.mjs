import { epochAt, EPOCH_RULES } from './epochs.mjs';

const percent = n => n > 0 && n < 0.5 ? '<1%' : Math.round(n) + '%';
const height = fraction => 36 - 32 * fraction;

// Draw the actual schedule for the current epoch. Only the marker moves
// between changes of epoch, even when seeking through a recording.
function curve(seed, epochOrigin, { source, start, end }) {
  let path = '';
  for (let x = 0; x <= 224; x += 4) {
    const tick = start + Math.round(x * (end - start) / 224);
    const y = height(epochAt(seed, tick, epochOrigin)[source]);
    path += (x ? 'L' : 'M') + x + ' ' + y.toFixed(2);
  }
  return path;
}

export function epochView($, clock) {
  const label = $('epochReadout'), panel = $('epoch'), guide = $('epochGuide');
  const dot = $('epochNow');
  const history = $('epochHistory'), rows = $('epochRows');
  let lastCurve, lastHistory;
  function showCounts(world) {
    const counts = world.epochCensus;
    if (history.hidden !== !(counts?.length >= 2)) history.hidden = !(counts?.length >= 2);
    if (history.hidden) return;
    const key = counts.join('/') + '/' + (world.epochOrigin ?? 0);
    if (lastHistory === key) return;
    lastHistory = key;
    // Only complete sightings are shown. A missing sample is never a zero.
    const living = new Map(counts);
    const column = tick => '<td>' + (living.get(tick)?.toLocaleString() ?? '—') + '</td>';
    let html = '';
    for (const [tick] of counts) {
      const { start, trough, end, source } = epochAt(world.seed, tick, world.epochOrigin);
      if (tick !== start) continue;
      const name = source === 'light' ? 'Sun' : 'Food';
      html += '<tr><th scope="row" data-source="' + source + '">' + name + ' · ' + clock(start) +
        '</th>' + column(start) + column(trough) + column(end) + '</tr>';
    }
    rows.innerHTML = html;
  }
  function write(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  return function paint(world, showPanel) {
    const { rules, seed, tick, controls, epochOrigin } = world;
    const disabled = !(rules >= EPOCH_RULES);
    if (label.hidden !== disabled) label.hidden = panel.hidden = guide.hidden = disabled;
    if (disabled) return;

    const phase = epochAt(seed, tick, epochOrigin);
    const { source, start, trough, end } = phase;
    const falling = tick < trough;
    const sun = source === 'light';
    const now = percent(controls[source] * phase[source]);
    if (label.dataset.source !== source) label.dataset.source = source;
    write(label, (sun ? 'Sun ' : 'Food ') + (controls[source] ? now + (falling ? ' ↘' : ' ↗') : 'off'));
    if (!showPanel) return;
    showCounts(world);

    if (panel.dataset.source !== source) panel.dataset.source = source;
    write($('epochBaseLight'), percent(controls.light));
    write($('epochBaseFood'), percent(controls.food));
    write($('epochLight'), percent(controls.light * phase.light));
    write($('epochFood'), percent(controls.food * phase.food));

    const title = sun ? 'Sunlight' : 'Plankton supply';
    const off = controls[source] === 0;
    write($('epochTitle'), title + (off ? ' off' : falling ? ' falling' : ' recovering'));
    const minimum = epochAt(seed, trough, epochOrigin)[source];
    write($('epochMinimum'), off ? '' : 'Low ' + percent(controls[source] * minimum));
    const forecast = $('epochForecast');
    if (forecast.hidden !== off) forecast.hidden = off;
    if (off) return;
    const next = falling ? trough : end;
    write($('epochNext'), (falling ? 'Low at ' : 'Restored at ') + clock(next));
    write($('epochTick'), 'Tick ' + next.toLocaleString());

    const key = seed + '/' + (epochOrigin ?? 0) + '/' + start;
    if (lastCurve !== key) {
      $('epochCurve').setAttribute('d', curve(seed, epochOrigin, phase));
      lastCurve = key;
    }
    const x = String(Math.round(224 * (tick - start) / (end - start)));
    const y = String(Math.round(height(phase[source])));
    if (dot.getAttribute('cx') !== x) dot.setAttribute('cx', x);
    if (dot.getAttribute('cy') !== y) dot.setAttribute('cy', y);
  };
}
