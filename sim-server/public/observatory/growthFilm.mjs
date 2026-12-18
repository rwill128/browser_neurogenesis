import { inspectSites, phaseColors } from './growthSites.mjs';
import { nodeNames } from './tissues.mjs';
import { strokeCell } from './strokeView.mjs';

// The film follows one address. A neighbor or surviving relative cannot
// take the subject's place if this individual dies during the recording.
export function growthSample(world, subject, number) {
  if (!subject) return { number, alive: false, cells: [] };
  if (world.buffers && world.selectedId !== subject.id)
    throw new Error('Missing organism detail for the recorded tick.');
  const sites = world.buffers ? world.development?.sites : inspectSites(subject);
  const row = sites?.find((site) => site.number === number);
  if (!row) throw new Error('Requested growth site is absent from this organism.');
  const { key, built, period, growing } = row;
  const build = row.pattern && built ? built : null;
  const cells = build
    ? row.pattern
        .filter(([use]) => use + 1 === build)
        .map(([, slot, mirror, , type]) => {
          const stroke = row.stroke && strokeCell(slot, mirror);
          return { ...(stroke ? { stroke } : { slot: slot + 1 }), mirror: !!mirror, role: nodeNames[type] };
        })
    : row.cells.map((index) => ({ role: nodeNames[subject.massPoints[index].nodeType] }));
  return {
    number,
    alive: true,
    key,
    built,
    period,
    growing,
    cells,
    build,
    phase: build && period ? (build - 1) % period : null,
    pin: build ? key + '/' + build : key,
  };
}

// Draw into a separate canvas before the browser discards the WebGL frame.
// Use a single fixed-size output buffer for the entire recording.
export function growthOverlay(source, id) {
  const { width, height } = source;
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  const ctx = target.getContext('2d', { alpha: false });
  const scale = Math.min(width / 790, height / 480, 1.35);
  return (sample, tick) => {
    ctx.drawImage(source, 0, 0);
    const { phase, built, build, cells, number, growing, alive } = sample;
    const color = phaseColors[phase ?? 0];
    const tag = build
      ? 'Build ' + build + (phase == null ? '' : '  ·  Phase ' + 'ABC'[phase])
      : built
        ? built + (built === 1 ? ' build' : ' builds')
        : 'Awaiting growth';
    const roles = cells.some((c) => c.stroke)
      ? 'Stroke  ·  ' + cells.length + (cells.length === 1 ? ' living cell' : ' living cells') +
        '  ·  ' + [...new Set(cells.map((c) => c.role))].join('  ·  ')
      : cells.map((c) => c.role + (c.mirror ? ' (mirror)' : '')).join('  ·  ');
    ctx.save();
    ctx.translate(21 * scale, height - 112 * scale);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(6,18,31,.91)';
    ctx.beginPath();
    ctx.roundRect(0, 0, 514, 91, 12);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b7ccdc';
    ctx.font = '14px system-ui';
    ctx.fillText(
      'Organism #' + id + '    /    Site ' + number + '    /    Tick ' + tick.toLocaleString('en-US'),
      18,
      22,
      357,
    );
    ctx.fillStyle = color;
    ctx.font = '600 16px system-ui';
    ctx.fillText(alive ? tag : 'Organism no longer alive', 18, 48);
    ctx.font = '15px system-ui';
    ctx.fillStyle = '#edf6ff';
    ctx.fillText(alive ? roles || 'No living cells traced yet' : 'Camera held at last position', 18, 71, 478);
    if (growing) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#92f0ce';
      ctx.fillText('Growing', 495, 22);
    }
    ctx.restore();
    return target;
  };
}
