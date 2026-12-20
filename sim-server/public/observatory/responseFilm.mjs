import { commandText } from './commandView.mjs';
import { inspectResponses } from './responses.mjs';

// Resolve the human-readable label once. If a neighboring organ takes
// over that display number, the recording must never jump to it.
export function followCommand(label) {
  let key,
    lost = false;
  return (world, subject) => {
    if (!subject) return { alive: false, label };
    if (world.buffers && world.selectedId !== subject.id)
      throw new Error('Missing command detail for this tick.');
    const info = world.buffers ? world.development?.responses : inspectResponses(subject);
    const matches = info?.rows.filter((r) => (key ? r.key === key : r.label === label)) ?? [];
    if (!key && matches.length !== 1)
      throw new Error('Choose an active command by its exact label in Sensory history.');
    if (matches.length !== 1) lost = true;
    if (lost) return { alive: true, lost: true, label };
    const row = matches[0];
    key = row.key;
    const sample = row.sample;
    const cell = sample?.source?.cell;
    return {
      alive: true,
      pin: key,
      label: row.label,
      cells: row.cells,
      families: info.families,
      updates: info.updates,
      coupled: Boolean(info.products),
      sample,
      source: cell == null ? null : { cell, signal: sample.source.sense },
    };
  };
}

const mint = '#75f1c3',
  ice = '#87ccff',
  violet = '#c7aff4',
  amber = '#ffc26b';
const rows = [
  ['Actual', mint, 'actual'],
  ['Inherited', '#ff9382', 'received'],
  ['Direct only', ice, 'direct'],
  ['Muted', violet, 'without'],
];
const bearing = (angle) => String(((Math.round((angle * 180) / Math.PI) % 360) + 360) % 360) + '°';
const angle = (s, k) => s.angle - (
  k === 'direct' ? s.directTurn : k === 'received' ? s.receivedTurn : k === 'without' ? s.turn : 0
);

// A fixed instrument for the current decision. Dots retain recent
// observations in world coordinates, with no invented in-between samples.
export function commandOverlay(source, id) {
  const { width, height } = source;
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  const ctx = target.getContext('2d', { alpha: false });
  const scale = Math.min(width / 770, height / 530, 1.45);
  const recent = [];
  const ink = (x, y, r, fill) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  function line(x, y, u, v, color, size = 1) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.lineWidth = size;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function text(s, x, y, color, size = 14, weight = 500, align = 'left', max = 400) {
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px system-ui';
    ctx.textAlign = align;
    ctx.fillText(s, x, y, max);
  }
  return (reading, tick) => {
    ctx.drawImage(source, 0, 0);
    const { sample, label, alive, lost } = reading;
    if (sample) recent.push({ tick, s: sample });
    while (recent.length && recent[0].tick < tick - 60) recent.shift();
    // Keep the instrument readable during cooldowns. The old reading has
    // its own explicit timestamp and the per-tick data still has a gap.
    const last = alive && !lost ? recent.at(-1) : null;
    const s = last?.s;
    const vector = s?.angle != null;
    ctx.save();
    ctx.translate(20 * scale, height - 183 * scale);
    ctx.scale(scale, scale);
    ctx.lineCap = 'round';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(5,17,30,.93)';
    ctx.beginPath();
    ctx.roundRect(0, 0, 416, 163, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(184,224,255,.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
    text(label, 17, 24, '#eff9ff', 19, 650, 'left', 185);
    text('#' + id + '   /   Tick ' + tick.toLocaleString('en-US'), 396, 24, '#bed1e0', 14, 500, 'right', 191);
    if (!s) {
      text(
        !alive ? 'Organism no longer alive' : lost ? 'Tracked actuator lost' : 'No new command this tick',
        17,
        83,
        '#d2e0ea',
        17,
      );
      ctx.restore();
      return target;
    }
    const shown = rows.filter(([, , k]) => s[k] != null && (k !== 'received' || s.receivedShift > 0));
    const left = vector ? 145 : 18,
      end = vector ? 274 : 334;
    if (vector) {
      ctx.save();
      ctx.translate(72, 93);
      ink(0, 0, 48, '#0e2538');
      ctx.strokeStyle = '#44617a';
      for (const radius of [24, 48]) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, 2 * Math.PI);
        ctx.stroke();
      }
      line(-48, 0, 48, 0, '#3c5066');
      line(0, -48, 0, 48, '#3c5066');
      for (let j = shown.length - 1; j >= 0; j--) {
        const [, color, k] = shown[j];
        for (const r of recent) {
          if (r.s[k] == null || r.s.angle == null) continue;
          const a = angle(r.s, k),
            len = r.s[k] * 48;
          ctx.globalAlpha = 0.46 * (1 - (tick - r.tick) / 61);
          ink(Math.cos(a) * len, Math.sin(a) * len, 1.75, color);
        }
        ctx.globalAlpha = 1;
        const a = angle(s, k),
          len = s[k] * 48;
        line(0, 0, Math.cos(a) * len, Math.sin(a) * len, color, j === 0 ? 2.8 : 1.6);
        ink(Math.cos(a) * len, Math.sin(a) * len, j === 0 ? 3.7 : 2.85, color);
      }
      ink(0, 0, 2.1, '#e5effa');
      ctx.restore();
    }
    for (const [j, [name, color, k]] of shown.entries()) {
      const y = shown.length === 2 ? 65 + 34 * j : shown.length === 3 ? 56 + 26 * j : 49 + 21 * j;
      text(name, left, y, color, 14, 600);
      line(left + 85, y, end, y, '#2b4154', 5);
      if (s[k]) line(left + 85, y, left + 85 + (end - left - 85) * s[k], y, color, 5);
      text(commandText(s[k], s), vector ? 342 : 397, y, color, 14, 550, 'right');
      if (vector && s[k]) text(bearing(angle(s, k)), 397, y, color, 14, 550, 'right');
    }
    const cue = reading.source;
    if (!sample) {
      text('Last command at tick ' + last.tick.toLocaleString('en-US'), left, 138, '#b4c8d7', 13);
    } else if (cue) {
      ink(left + 3, 138, 3.5, amber);
      text(cue.signal + ' · cell ' + (cue.cell + 1), left + 14, 138, '#ebd9ae', 13, 500, 'left', 241);
    } else text('No single signal changed the command', left, 138, '#b4c8d7', 12, 500, 'left', 250);
    ctx.restore();
    return target;
  };
}
