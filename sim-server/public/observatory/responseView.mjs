import { command, commandText, percent, bearing, visibleBuildCommand } from './commandView.mjs';
import { pinnedSite, inspectSites, selectSite } from './growthSites.mjs';
import { inspectResponses } from './responses.mjs';
import { cues } from './historyCues.mjs';

const fields = {
  'Local R': 'Local red',
  'Local G': 'Local green',
  'Local B': 'Local blue',
  'Target R': 'Target red',
  'Target G': 'Target green',
  'Target B': 'Target blue',
  // The original slot name is also part of inherited neural keys.
  Transmittance: 'Eye signal',
};

// Compare what is visible at the panel's precision. A jet can change
// bearing without changing its magnitude, and a closed grip stays closed.
function showsInteraction(s) {
  return (
    s?.interaction > 0 &&
    (percent(s.actual) !== percent(s.direct) ||
      (s.angle != null && bearing(s.angle) !== bearing(s.angle - s.directTurn)))
  );
}

function showsReceipt(s) {
  return s?.receivedShift > 0 && (percent(s.received) !== percent(s.without) ||
    (s.angle != null && bearing(s.angle - s.receivedTurn) !== bearing(s.angle - s.turn)));
}

function explanation(info, sample, showDirect, showReceipt) {
  if (!info.links) return 'No matching sensors and actuators are active.';
  if (!sample && !(info.updates || info.inherited || info.grown))
    return 'No sensory history links have changed yet.';
  if (!sample) return 'No fresh comparison for these sensory links.';
  if (showReceipt)
    return 'Inherited uses the strength of each sensory link when it arrived, including links received during growth. ' +
      (showDirect ? 'Direct only drops combinations from the current links. ' : '') +
      'Muted drops all sensory history links. Each reading uses the same neural state, signals and random draw.';
  if (showDirect)
    return 'Direct only keeps individual sensory links and drops their learned combinations. Muted drops both. The neural state and random draw stay fixed.';
  if (info.products)
    return 'Muted removes both individual and combined links from recent signals, keeping the same neural state and random draw.';
  return 'Muted repeats this choice with the same neural state and random draw, leaving out the direct links from recent sensations.';
}

// Prefer a command with two independently visible effects. The readings
// can cancel each other, so muting every family may hide such a command.
function jointShift(row) {
  let first = 0, second = 0;
  for (const { shift } of row.sample?.omissions ?? []) {
    if (shift > first) { second = first; first = shift; }
    else if (shift > second) second = shift;
  }
  return second;
}

function omissionRows(info, sample) {
  let result = '';
  if (sample?.omissions?.length) result = '<span class="omit-sense">Mute one history group at a time</span>' +
    sample.omissions.map(({value,turn}, i) => command(info.families[i], value,
      sample.angle == null ? null : sample.angle - turn, 'omitted', false, sample)).join('');
  if (sample?.parts && info.cues) {
    const keys=info.cues.filter(k=>k!=='flow' && Object.hasOwn(cues,k));
    if (keys.length===sample.parts.length) result+='<span class="omit-sense">Mute just one kind of reading</span>'+
      sample.parts.map(({value,turn}, i) => command(cues[keys[i]][0],value,
        sample.angle==null ? null : sample.angle-turn,'omitted', false, sample)).join('');
  }
  return result;
}

export function responsePanel(info, pin) {
  if (!info?.families.length && !info?.unwired?.length) return '';
  const pinned = info.rows.find((r) => r.key === pin);
  const mixed = info.products
    ? info.rows.filter((r) => showsInteraction(r.sample)).sort((a, b) => b.sample.interaction - a.sample.interaction)
    : [];
  // A combination can cancel the direct response. That is still a
  // visible change, even when Actual and Muted happen to coincide.
  const receivedRows = info.rows.filter(r => showsReceipt(r.sample))
    .sort((a, b) => b.sample.receivedShift - a.sample.receivedShift);
  const joint = info.rows.filter(r => jointShift(r) >= 0.05).sort((a,b) => jointShift(b) - jointShift(a));
  let row = pinned ?? joint[0] ?? (receivedRows[0]?.sample.receivedShift >= 0.05 ? receivedRows[0] : mixed[0]);
  if (!row)
    for (const candidate of info.rows) {
      if (candidate.sample && (!row || candidate.sample.change > row.sample.change)) row = candidate;
    }
  const sample = row?.sample;
  const source = sample?.source;
  const showDirect = showsInteraction(sample);
  const showReceipt = showsReceipt(sample);
  const wide = showReceipt || showDirect;
  const grip = typeof sample?.gripWasClosed === 'boolean'
    ? 'Each reading starts ' + (sample.gripWasClosed ? 'closed' : 'open') + '. A closed grip needs rock contact to hold. '
    : '';
  const lead = grip + explanation(info, sample, showDirect, showReceipt);
  const inherited = showReceipt
    ? command('Inherited', sample.received, sample.angle == null ? null : sample.angle - sample.receivedTurn, 'received', true, sample)
    : '';
  const direct = showDirect
    ? command('Direct only', sample.direct, sample.angle == null ? null : sample.angle - sample.directTurn, 'direct', true, sample)
    : '';
  const trace = sample
    ? command('Actual', sample.actual, sample.angle, 'actual', wide, sample) +
      inherited + direct +
      command('Muted', sample.without, sample.angle == null ? null : sample.angle - sample.turn, 'muted', wide, sample)
    : '';
  const cell = source ? (fields[source.sense] ?? source.sense) : null;
  const description = source
    ? '<small class="origin"><i aria-hidden="true"></i>' +
      cell +
      ' · cell ' +
      (source.cell + 1) +
      (info.products
        ? ' had the largest effect when omitted. Combinations were recalculated with the other signals held fixed.</small>'
        : ' had the largest individual effect</small>')
    : '';
  const others = [...new Set([...joint, ...mixed, ...receivedRows])].filter((r) => r !== row);
  const choices = others.length
    ? '<div class="response-family" style="margin-top:8px">' + (receivedRows.length || joint.length ? 'Compare ' : 'Combinations changed ') +
      others
        .map((r) => `<button data-response="${r.key}" aria-pressed="false"><u>${r.label}</u></button>`)
        .join(' · ') +
      '</div>'
    : '';
  const received = (info.inherited ?? 0) + info.grown;
  const pending = info.waiting;
  const waiting = pending
    ? '<p>' + pending.links.toLocaleString() +
      (pending.links === 1 ? ' inherited link is dormant' : ' inherited links are dormant') +
      (pending.mixed ? ' (' + pending.mixed.toLocaleString() + ' from combined signals)' : '') +
      '. Activation requires matching sensors and a motor.</p>'
    : '';
  return `<section class="block response" id="sensoryHistory"><div class="sectionhead"><h2>Sensory history</h2><small>Half-life ${info.halfLife.toFixed(1)} ticks</small></div>
    ${info.families.length ? '<div class="response-family">' + info.families.join(' · ') + (info.links ? ' · ' + info.links.toLocaleString() + ' links' : '') + '</div>' : ''}
    ${info.unwired && info.families.length > 1 ? '<p>This brain can compare ' + info.families.length + ' kinds of input with their own recent levels. A link can have zero weight.</p>' : ''}
    ${info.unwired?.length ? '<small>Not wired here · ' + info.unwired.join(' · ') + '</small>' : ''}
    ${
      row
        ? `<button class="response-choice" data-response="${row.key}" aria-pressed="${!!pinned}">
      <span class="response-title"><strong>${row.label}</strong><span>${pinned ? 'Unpin' : 'Track command'}</span></span>
      ${trace}${omissionRows(info,sample)}${description}</button>`
        : ''
    }
    ${choices}<p>${lead}</p>${waiting}
    ${info.links ? `<small>${info.updates.toLocaleString()} updates · ${received.toLocaleString()} changes inherited${info.grown ? ' (' + info.grown + ' at growth)' : ''}${info.retained < received ? ' · ' + info.retained.toLocaleString() + ' still wired' : ''}</small>` : ''}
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
  const paths = { actual: '', muted: '', direct: '', received: '', bridges: '' };
  for (const r of samples) {
    if (tick - r.tick > duration || r.tick > tick) continue;
    const x = (177 - ((tick - r.tick) * 174) / duration).toFixed(2);
    const y = (47 - r.actual * 44).toFixed(2),
      ghost = (47 - r.without * 44).toFixed(2);
    paths.actual += 'M' + x + ' ' + y + 'h0';
    paths.muted += 'M' + x + ' ' + ghost + 'h0';
    if (r.received != null) paths.received += 'M' + x + ' ' + (47 - r.received * 44).toFixed(2) + 'h0';
    if (r.direct != null) paths.direct += 'M' + x + ' ' + (47 - r.direct * 44).toFixed(2) + 'h0';
    paths.bridges += 'M' + x + ' ' + y + 'V' + ghost;
  }
  return paths;
}

export function responsePlot(panel) {
  const samples = [];
  let owner, part, lastTick;
  return (world, body, pin, identity = body) => {
    const row = pinnedResponse(world, body, pin);
    if (!row) {
      if (!panel.hidden) panel.hidden = true;
      samples.length = 0;
      owner = part = lastTick = null;
      return;
    }
    const { tick } = world;
    if (owner !== identity || part !== pin || tick < lastTick) {
      samples.length = 0;
      lastTick = null;
    }
    owner = identity;
    part = pin;
    if (tick === lastTick) return;
    lastTick = tick;
    while (samples.length && tick - samples[0].tick > duration) samples.shift();
    const s = row.sample;
    if (s) samples.push({ tick, actual: s.actual, without: s.without, direct: s.direct, received: showsReceipt(s) ? s.received : undefined });
    panel.hidden = false;
    panel.querySelector('span').textContent = row.label;
    panel.querySelector('strong').textContent = s ? commandText(s.actual, s) : '—';
    const paths = pairedPaths(samples, tick);
    panel.querySelector('em').hidden = !paths.direct;
    panel.querySelector('u').hidden = !paths.received;
    for (const key of Object.keys(paths)) panel.querySelector('.' + key).setAttribute('d', paths[key]);
  };
}

// Command arrows show the sampled directions in world coordinates at the
// decision. Fluid discharge and body motion have their own measurements.
export function responseMarks(world, body, pin, zoom, ring, arrow) {
  const build = pin?.startsWith('growth-');
  let row;
  if (build) {
    if (!body || !pin.includes('/')) return;
    if (world.buffers) row = pinnedSite(world, body, pin);
    else {
      const sites = inspectSites(body);
      inspectResponses(body, sites);
      row = selectSite(sites, pin);
    }
    row = visibleBuildCommand(row);
  } else row = pinnedResponse(world, body, pin);
  if (!row) return;
  const sample = build ? row : row.sample;
  const source = sample?.source?.cell;
  for (const j of row.cells) {
    const p = body.massPoints[j];
    if (!p) continue;
    const radius = build ? p.radius * 1.57 + 0.25 + 4 / zoom : p.radius * 1.48 + 0.25 + 1.5 / zoom;
    ring(p.pos, radius, 'actual');
    if (sample?.angle != null) {
      const draw = (angle, magnitude, kind) => {
        if (!magnitude) return;
        const x = Math.cos(angle),
          y = Math.sin(angle);
        const offset = radius + 4 / zoom;
        const length = (8 + 42 * magnitude) / zoom;
        arrow(p.pos.x + x * offset, p.pos.y + y * offset, x, y, length, kind);
      };
      if (build) draw(sample.restoredAngle, sample.restored, 'received');
      else draw(sample.angle - sample.turn, sample.without, 'muted');
      if (showsReceipt(sample)) draw(sample.angle - sample.receivedTurn, sample.received, 'received');
      if (showsInteraction(sample)) draw(sample.angle - sample.directTurn, sample.direct, 'direct');
      draw(sample.angle, sample.actual, 'actual');
    }
  }
  if (source != null && body.massPoints[source]) {
    const p = body.massPoints[source];
    ring(p.pos, p.radius * 1.48 + 0.25 + (row.cells.includes(source) ? 5 : 1.5) / zoom, 'sensor');
  }
}
