import { preciseTurn, turnSource, turnBreakdown } from './turnView.mjs';
import { inspectBend, inspectJoints } from './jointAngle.mjs';

// Indices refer to one complete view. Never borrow geometry from the
// previously selected animal while waiting for a remote inspection.
export function pinnedBend(world, body, pin) {
  if (!body || !pin?.startsWith('hinge-')) return null;
  if (world.buffers && world.selectedId !== body.id) return null;
  const bend = pin.startsWith('hinge-elastic-')
    ? (world.buffers ? world.development?.joints : inspectJoints(body))?.find((j) => j.key === pin)
    : world.buffers
      ? world.development?.bend
      : inspectBend(body);
  if (bend?.key !== pin || !Number.isFinite(bend.signed)) return null;
  const a = body.massPoints[bend.left],
    pivot = body.massPoints[bend.living],
    b = body.massPoints[bend.right];
  if (!a || !pivot || !b) return null;
  const tracking = { a, pivot, b, angle: bend.signed };
  if (Number.isFinite(bend.rest)) tracking.rest = bend.rest;
  return tracking;
}

// Hold the first spoke fixed and draw the direction of the second at
// rest, at its current radius. This describes angle, never target length.
export function restMark(hinge) {
  if (hinge?.rest == null) return null;
  const { a, pivot, b } = hinge;
  const alpha = Math.atan2(a.pos.y - pivot.pos.y, a.pos.x - pivot.pos.x) + Math.PI * (1 + hinge.rest / 180);
  const radius = Math.hypot(b.pos.x - pivot.pos.x, b.pos.y - pivot.pos.y);
  return { x: pivot.pos.x + radius * Math.cos(alpha), y: pivot.pos.y + radius * Math.sin(alpha) };
}

const duration = 360;
const y = (angle) => 24 - angle * (21 / 180);

// Six seconds of observations, spaced by simulation tick. At most one
// sample per tick. A missed interval or a wrap at ±180° breaks the line.
export function tracePath(samples) {
  const end = samples.at(-1)?.tick;
  let path = '',
    previous;
  for (const sample of samples) {
    const x = 177 - (end - sample.tick) * (174 / duration);
    const join =
      previous && sample.tick - previous.tick <= 30 && Math.abs(sample.angle - previous.angle) <= 180;
    path += (join ? 'L' : 'M') + x.toFixed(2) + ' ' + y(sample.angle).toFixed(2);
    if (!join) path += 'h0';
    previous = sample;
  }
  return path;
}

export function hingePlot(panel) {
  const samples = [];
  let owner, material;
  return (world, focus, pin, identity = focus) => {
    const hinge = pinnedBend(world, focus, pin);
    if (!hinge) {
      if (!panel.hidden) panel.hidden = true;
      owner = material = null;
      samples.length = 0;
      return;
    }
    const { tick } = world;
    const { angle } = hinge;
    if (owner !== identity || material !== pin || tick < samples.at(-1)?.tick) samples.length = 0;
    owner = identity;
    material = pin;
    if (samples.at(-1)?.tick === tick) return;
    while (samples.length && tick - samples[0].tick > duration) samples.shift();
    samples.push({ tick, angle });
    panel.hidden = false;
    const value = Math.round(angle);
    const rest = hinge.rest;
    panel.querySelector('.rest').setAttribute('d', rest == null ? '' : 'M1 ' + y(rest).toFixed(2) + 'H179');
    panel.querySelector('small').textContent =
      rest == null ? '6 s · 0° is straight' : '6 s · Rest ' + degrees(rest);
    panel.querySelector('strong').textContent = (value > 0 ? '+' : '') + value + '°';
    panel.querySelector('.samples').setAttribute('d', tracePath(samples));
    panel.querySelector('circle').setAttribute('cy', y(angle));
  };
}

function degrees(n) {
  const rounded = Math.round(n);
  return (rounded > 0 ? '+' : '') + rounded + '°';
}

// Draw the same signed convention as the live plot. The first spoke
// points left, so the angle of the second directly shows bend from straight.
function miniature(row) {
  const spoke = (n, color, dash) => {
    const x = 29 + Math.cos((n * Math.PI) / 180) * 21;
    const y = 25 + Math.sin((n * Math.PI) / 180) * 21;
    return (
      '<path d="M29 25L' +
      x.toFixed(2) +
      ' ' +
      y.toFixed(2) +
      '" stroke="' +
      color +
      '" stroke-width="2"' +
      (dash ? ' stroke-dasharray="3 3"' : '') +
      '/><circle r="3" cx="' +
      x.toFixed(2) +
      '" cy="' +
      y.toFixed(2) +
      '" fill="' +
      color +
      '"/>'
    );
  };
  return (
    '<svg viewBox="0 0 56 50" width="56" height="50" aria-hidden="true">' +
    '<path d="M6 25H29" stroke="#ffe39a" stroke-width="2"/><circle cx="6" cy="25" r="3" fill="#ffe39a"/>' +
    spoke(row.rest, '#91caff', true) +
    spoke(row.signed, '#ffe39a', false) +
    '<circle cx="29" cy="25" r="4" stroke="#ffe39a" stroke-width="2" fill="#0e1e2c"/></svg>'
  );
}

export function jointPanel(rows, pin, sites) {
  if (!rows?.length) return '';
  return (
    '<section class="block elasticJoints"><h2>Elastic joints</h2>' +
    rows
      .map((row) => {
        const source = turnSource(row, sites);
        const format = row.turn ? preciseTurn : degrees;
        const name = [row.left, row.living, row.right].map((n) => n + 1).join('–');
        const progress = row.stage < 1 ? ' · ' + Math.floor(row.stage * 100) + '% grown' : '';
        return (
          '<button data-hinge="' +
          row.key +
          '" aria-pressed="' +
          (pin === row.key) +
          '">' +
          miniature(row) +
          '<span><b>Cells ' +
          name +
          '</b> · ' +
          (source?.role ?? (row.grown ? 'Growth' : 'Frame')) +
          (source ? '<span class="turnSource">' + source.label + '</span>' : '') +
          '<small>Rest ' +
          format(row.rest) +
          ' <strong>Now ' +
          format(row.signed) +
          '</strong></small><small>Stiffness ' +
          Number(row.k.toPrecision(3)) +
          progress +
          '</small>' +
          (row.turn && pin === row.key ? turnBreakdown(row.turn) : '') +
          '</span></button>'
        );
      })
      .join('') +
    '<p>Choose a joint to trace its bend. Blue shows its resting direction and gold shows the living arm. Zero is straight. Stiffness is the value at full growth.</p></section>'
  );
}
