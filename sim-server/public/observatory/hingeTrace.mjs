import { inspectBend } from './jointAngle.mjs';

// Indices refer to one complete view. Never borrow geometry from the
// previously selected animal while waiting for a remote inspection.
export function pinnedBend(world, body, pin) {
  if (!body || !pin?.startsWith('hinge-')) return null;
  const bend = world.buffers ? world.selectedId === body.id && world.development?.bend : inspectBend(body);
  if (bend?.key !== pin || !Number.isFinite(bend.signed)) return null;
  const a = body.massPoints[bend.left],
    pivot = body.massPoints[bend.living],
    b = body.massPoints[bend.right];
  return a && pivot && b ? { a, pivot, b, angle: bend.signed } : null;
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
  return (world, focus, pin) => {
    const hinge = pinnedBend(world, focus, pin);
    if (!hinge) {
      if (!panel.hidden) panel.hidden = true;
      owner = material = null;
      samples.length = 0;
      return;
    }
    const { tick } = world;
    const { angle } = hinge;
    if (owner !== focus || material !== pin || tick < samples.at(-1)?.tick) samples.length = 0;
    owner = focus;
    material = pin;
    if (samples.at(-1)?.tick === tick) return;
    while (samples.length && tick - samples[0].tick > duration) samples.shift();
    samples.push({ tick, angle });
    panel.hidden = false;
    const value = Math.round(angle);
    panel.querySelector('strong').textContent = (value > 0 ? '+' : '') + value + '°';
    panel.querySelector('.samples').setAttribute('d', tracePath(samples));
    panel.querySelector('circle').setAttribute('cy', y(angle));
  };
}
