import { inspectResponses } from './responses.mjs';

const percent = (n) => (100 * n).toFixed(1) + '%';
const bearing = (a) => ((Math.round((a * 180) / Math.PI) % 360) + 360) % 360;
const fields = {
  'Local R': 'Local red',
  'Local G': 'Local green',
  'Local B': 'Local blue',
  'Target R': 'Target red',
  'Target G': 'Target green',
  'Target B': 'Target blue',
};

function command(label, value, angle, style) {
  const degrees = angle == null ? '' : '<em>' + bearing(angle) + '°</em>';
  return (
    '<span class="command ' +
    style +
    '"><span>' +
    label +
    '</span><i><b style="width:' +
    percent(value) +
    '"></b></i><strong>' +
    percent(value) +
    '</strong>' +
    degrees +
    '</span>'
  );
}

export function responsePanel(info, pin) {
  if (!info?.families.length) return '';
  const pinned = info.rows.find((r) => r.key === pin);
  let row = pinned;
  if (!pinned)
    for (const candidate of info.rows) {
      if (candidate.sample && (!row || candidate.sample.change > row.sample.change)) row = candidate;
    }
  const sample = row?.sample;
  const source = sample?.source;
  const lead = !info.links
    ? 'No matching sensors and actuators are active.'
    : sample
      ? 'Muted repeats this choice with the same neural state and random draw, leaving out the direct links from recent sensations.'
      : 'No fresh command in this observation.';
  const trace = sample
    ? command('Actual', sample.actual, sample.angle, 'actual') +
      command('Muted', sample.without, sample.angle == null ? null : sample.angle - sample.turn, 'muted')
    : '';
  const cell = source ? (fields[source.sense] ?? source.sense) : null;
  const description = source
    ? '<small class="origin"><i aria-hidden="true"></i>' +
      cell +
      ' · cell ' +
      (source.cell + 1) +
      ' had the largest individual effect</small>'
    : '';
  const received = (info.inherited ?? 0) + info.grown;
  return `<section class="block response"><div class="sectionhead"><h2>Sensory history</h2><small>Half-life ${info.halfLife.toFixed(1)} ticks</small></div>
    <div class="response-family">${info.families.join(' · ')}${info.links ? ' · ' + info.links.toLocaleString() + ' links' : ''}</div>
    ${
      row
        ? `<button class="response-choice" data-response="${row.key}" aria-pressed="${!!pinned}">
      <span class="response-title"><strong>${row.label}</strong><span>${pinned ? 'Unpin' : 'Track command'}</span></span>
      ${trace}${description}</button>`
        : ''
    }
    <p>${lead}</p>
    ${info.links ? `<small>${info.updates.toLocaleString()} updates · ${received.toLocaleString()} changes inherited${info.grown ? ' (' + info.grown + ' at growth)' : ''}</small>` : ''}
    </section>`;
}

export function pinnedResponse(world, body, pin) {
  if (!body || !pin?.startsWith('response-')) return null;
  const info = world.buffers
    ? world.selectedId === body.id && world.development?.responses
    : inspectResponses(body);
  return (info && info.rows.find((r) => r.key === pin)) || null;
}

// Pair only actual observations. Missed frames and cooling effectors
// leave empty space. Each vertical segment joins two evaluations of one draw.
const duration = 360;
export function pairedPaths(samples, tick) {
  const paths = { actual: '', muted: '', bridges: '' };
  for (const r of samples) {
    if (tick - r.tick > duration || r.tick > tick) continue;
    const x = (177 - ((tick - r.tick) * 174) / duration).toFixed(2);
    const y = (47 - r.actual * 44).toFixed(2),
      ghost = (47 - r.without * 44).toFixed(2);
    paths.actual += 'M' + x + ' ' + y + 'h0';
    paths.muted += 'M' + x + ' ' + ghost + 'h0';
    paths.bridges += 'M' + x + ' ' + y + 'V' + ghost;
  }
  return paths;
}

export function responsePlot(panel) {
  const samples = [];
  let owner, part, lastTick;
  return (world, body, pin) => {
    const row = pinnedResponse(world, body, pin);
    if (!row) {
      if (!panel.hidden) panel.hidden = true;
      samples.length = 0;
      owner = part = lastTick = null;
      return;
    }
    const { tick } = world;
    if (owner !== body || part !== pin || tick < lastTick) {
      samples.length = 0;
      lastTick = null;
    }
    owner = body;
    part = pin;
    if (tick === lastTick) return;
    lastTick = tick;
    while (samples.length && tick - samples[0].tick > duration) samples.shift();
    const s = row.sample;
    if (s) samples.push({ tick, actual: s.actual, without: s.without });
    panel.hidden = false;
    panel.querySelector('span').textContent = row.label;
    panel.querySelector('strong').textContent = s ? percent(s.actual) : '—';
    const paths = pairedPaths(samples, tick);
    for (const key of Object.keys(paths)) panel.querySelector('.' + key).setAttribute('d', paths[key]);
  };
}

// Actual and muted arrows show the command in world coordinates at the
// decision. Fluid discharge and body motion have their own measurements.
export function responseMarks(world, body, pin, zoom, ring, arrow) {
  const row = pinnedResponse(world, body, pin);
  if (!row) return;
  const sample = row.sample;
  const source = sample?.source?.cell;
  for (const j of row.cells) {
    const p = body.massPoints[j];
    if (!p) continue;
    const radius = p.radius * 1.48 + 0.25 + 1.5 / zoom;
    ring(p.pos, radius, 'actual');
    if (sample?.angle != null) {
      const draw = (angle, magnitude, kind) => {
        const x = Math.cos(angle),
          y = Math.sin(angle);
        const offset = radius + 4 / zoom;
        const length = (8 + 42 * magnitude) / zoom;
        arrow(p.pos.x + x * offset, p.pos.y + y * offset, x, y, length, kind);
      };
      draw(sample.angle - sample.turn, sample.without, 'muted');
      draw(sample.angle, sample.actual, 'actual');
    }
  }
  if (source != null && body.massPoints[source]) {
    const p = body.massPoints[source];
    ring(p.pos, p.radius * 1.48 + 0.25 + (row.cells.includes(source) ? 5 : 1.5) / zoom, 'sensor');
  }
}
