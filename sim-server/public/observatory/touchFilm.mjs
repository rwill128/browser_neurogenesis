import { NodeType } from '../full-sim/js/classes/constants.js';
import { lastTouch, TOUCH_RULES } from '../full-sim/js/classes/touchResponse.mjs';
import { inspectMotors, dischargeBearing } from './motorView.mjs';

export function checkTouchWorld(world) {
  if (world.buffers || typeof world.step !== 'function' || !(world.rules >= TOUCH_RULES) ||
      !['adaptive', 'genetic'].includes(world.controller))
    throw Error('--touch needs a local R168+ adaptive or genetic world.');
}

// Select after warm-up. Indices can change and even a matching locus on
// a replacement is no reason to transfer this point's command history.
export function followTouch(world, id, cell) {
  checkTouchWorld(world);
  const start = world.tick, body = world.living.get(id);
  const point = body?.massPoints[cell - 1], type = point?.nodeType;
  if (!Number.isSafeInteger(cell) || cell < 1 || !body?.motionGene || point?.detached ||
      (type !== NodeType.SWIMMER && type !== NodeType.JET))
    throw Error('--touch N must identify a living swimmer or jet by cell number at the first frame.');
  const role = type === NodeType.JET ? 'Jet' : 'Swimmer';
  let lost = false;
  return () => {
    const alive = world.living.get(id) === body;
    const slot = alive ? body.massPoints.indexOf(point) : -1;
    if (slot < 0 || point.detached || point.nodeType !== type) lost = true;
    if (lost) return { role, alive, lost: true };

    const motors = inspectMotors(body);
    const row = motors.find(m => m.index === slot);
    if (!row || motors.some(m => m !== row && m.key === row.key))
      throw Error('Ambiguous motor pin on the tracked cell.');
    const hit = lastTouch(point);
    const reading = { role, alive, cell: slot + 1, pin: row.key, command: row.command, flow: row.flow };
    // Both the receipt and flow are reused in place by the engine. The
    // inspector copies the latter. Keep a dated receipt separate from it.
    if (hit && hit.tick >= start && hit.tick <= world.tick)
      reading[hit.tick === world.tick ? 'sample' : 'recent'] = { ...hit };
    return reading;
  };
}

// Effort at a single decision, compared with changing only the touch
// term. The cream arrow on the body always shows this frame's actual
// transfer to water. It is never extrapolated from the older command.
export function touchOverlay(source, id) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = source.width, h = canvas.height = source.height;
  const ctx = canvas.getContext('2d', {alpha:false});
  const scale = Math.min(w / 900, h / 620);
  const white = '#f4fbff', dim = '#b7cedb', mint = '#79efcc', blue = '#91baff', gold = '#fff7cf';
  const tickLabel = n => n.toLocaleString('en-US');
  function text(value, x, y, size, color, weight = 500, right = false) {
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px system-ui';
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillText(value, x, y);
  }
  function rect(x, y, width, height, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
  }
  function bar(label, value, y, color) {
    text(label, 16, y, 14, color, 600);
    rect(136, y - 5, 127, 10, 5, '#213948');
    if (value > 0) rect(136, y - 5, value * 127, 10, 5, color);
    const amount = value == null ? '—' : value > 0 && value < .005 ? '<1%' : Math.round(100 * value) + '%';
    text(amount, 311, y, 15, color, 650, true);
  }
  return (reading, tick) => {
    ctx.drawImage(source, 0, 0);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(16, 16);
    ctx.textBaseline = 'middle';
    rect(0, 0, 327, 166, 15, 'rgba(5,18,32,.94)');
    ctx.strokeStyle = 'rgba(190,227,250,.23)';
    ctx.stroke();
    text('#' + id + '  ·  ' + reading.role, 16, 23, 17, white, 670);
    text('Tick ' + tickLabel(tick), 311, 23, 14, dim, 550, true);
    if (reading.lost) {
      text(reading.alive ? 'Tracked cell lost' : 'Organism died', 16, 91, 16, dim);
    } else {
      const hit = reading.sample ?? reading.recent;
      const date = hit ? 'Contact sample at ' + tickLabel(hit.tick) : 'Waiting for a contact sample';
      text(date, 16, 52, 14, reading.sample ? mint : dim, 600);
      if (hit) text(reading.sample ? 'Now' : tick - hit.tick === 1 ? '1 tick ago' : (tick - hit.tick) + ' ticks ago',
        311, 52, 13, reading.sample ? mint : dim, 550, true);
      bar('Actual effort', hit?.command, 81, mint);
      bar('If shared touch', hit?.reference, 108, blue);
      rect(16, 127, 295, 1, 0, '#274152');
      const { flow } = reading;
      const pushed = flow && (flow.x || flow.y);
      text('Push on water now', 16, 146, 14, gold);
      if (pushed) {
        text('Gold arrow', 274, 146, 13, gold, 550, true);
        ctx.translate(297, 146);
        ctx.rotate(dischargeBearing(flow, TOUCH_RULES));
        ctx.beginPath();
        ctx.moveTo(-10, 0); ctx.lineTo(10, 0);
        ctx.lineTo(4, -5); ctx.moveTo(10, 0); ctx.lineTo(4, 5);
        ctx.lineCap = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = gold;
        ctx.stroke();
      } else text(flow ? 'None' : 'Unmeasured', 311, 146, 14, dim, 550, true);
    }
    ctx.restore();
    return canvas;
  };
}
