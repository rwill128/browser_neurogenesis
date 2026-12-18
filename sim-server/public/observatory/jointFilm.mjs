import { inspectJoints } from './jointAngle.mjs';
import { tracePath } from './hingeTrace.mjs';

// Resolve the one-based row number at the start. Never reuse it when a
// different joint moves up in the list after shedding a piece of tissue.
export function followJoint(number) {
  let pin,
    lost = false;
  return (world, subject) => {
    if (!subject) return { alive: false };
    if (world.buffers && world.selectedId !== subject.id)
      throw new Error('Missing joint detail for the recorded tick.');
    const rows = world.buffers ? world.development?.joints : inspectJoints(subject);
    if (!pin) {
      pin = rows?.[number - 1]?.key;
      if (!pin) throw new Error('Requested elastic joint is absent at the start tick.');
    }
    const joint = rows?.find((r) => r.key === pin);
    if (!joint) lost = true;
    const total = rows?.length ?? 0;
    if (lost) return { alive: true, lost, total };
    const { key, ...reading } = joint;
    return { alive: true, total, pin: key, ...reading };
  };
}

export function jointOverlay(source, id) {
  const { width, height } = source;
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  const ctx = target.getContext('2d', { alpha: false });
  const scale = Math.min(width / 795, height / 540, 1.45);
  const recent = [];
  const blue = '#91caff',
    gold = '#ffe39a';
  const degrees = (a) => (Math.round(a) > 0 ? '+' : '') + Math.round(a) + '°';
  function text(value, x, y, size, color, align = 'left') {
    ctx.textAlign = align;
    ctx.font = '550 ' + size + 'px system-ui';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }
  return (row, tick) => {
    ctx.drawImage(source, 0, 0);
    ctx.save();
    ctx.translate(20 * scale, height - 169 * scale);
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(5,17,30,.93)';
    ctx.beginPath();
    ctx.roundRect(0, 0, 358, 149, 15);
    ctx.fill();
    ctx.strokeStyle = 'rgba(171,216,255,.24)';
    ctx.stroke();
    text('Elastic joint', 17, 22, 18, '#eff9ff');
    text('#' + id + '   /   Tick ' + tick.toLocaleString('en-US'), 340, 22, 14, '#bed1e0', 'right');
    if (!row.alive || row.lost) {
      text(row.lost ? 'Joint lost' : 'Organism no longer alive', 17, 82, 16, '#d2e0ea');
    } else {
      recent.push({ tick, angle: row.signed });
      while (recent[0].tick < tick - 360) recent.shift();
      ctx.save();
      ctx.translate(14, 43);
      ctx.scale(1.17, 1.34);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#334b5c';
      ctx.stroke(new Path2D('M3 24H177'));
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = blue;
      ctx.stroke(new Path2D('M3 ' + (24 - (row.rest * 21) / 180) + 'H177'));
      ctx.setLineDash([]);
      ctx.strokeStyle = gold;
      ctx.lineWidth = 1.65;
      ctx.stroke(new Path2D(tracePath(recent)));
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(177, 24 - (row.signed * 21) / 180, 2.65, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();
      text('Now', 242, 60, 14, gold);
      text(degrees(row.signed), 340, 60, 16, gold, 'right');
      text('Rest', 242, 88, 14, blue);
      text(degrees(row.rest), 340, 88, 16, blue, 'right');
      text('6 s    ·    0° is straight', 17, 127, 13, '#b4c8d7');
      const stage = row.stage < 1 ? ' · ' + Math.floor(row.stage * 100) + '% grown' : ' in body';
      text(row.total + (row.total === 1 ? ' joint' : ' joints') + stage, 340, 127, 13, '#b4c8d7', 'right');
    }
    ctx.restore();
    return target;
  };
}
