import { PERIODIC_RULES, nearestImage, wrap } from '../full-sim/js/engine/topology.mjs';
import { cover } from './viewImages.mjs';
import { terrainEpoch } from './terrainEpoch.mjs';
import { nodeNames, tissueColor } from './tissues.mjs';

// Scale the actual points and springs as a single unit. No role or body
// shape is inferred from parentage. These are portraits of one sighting.
export function portrait({ cells, links }) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const roles = new Map();
  for (let i = 0; i < cells.length; i += 4) {
    const x = cells[i],
      y = cells[i + 1],
      r = Math.max(0, cells[i + 2]),
      role = cells[i + 3];
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
    roles.set(role, (roles.get(role) ?? 0) + 1);
  }
  const scale = 50 / Math.max(0.01, x1 - x0, y1 - y0);
  const x = (i) => (32 + (cells[i * 4] - (x1 + x0) / 2) * scale).toFixed(2);
  const y = (i) => (32 + (cells[i * 4 + 1] - (y1 + y0) / 2) * scale).toFixed(2);
  let path = '',
    nodes = '';
  for (let j = 0; j < links.length; j += 2)
    path += 'M' + x(links[j]) + ' ' + y(links[j]) + 'L' + x(links[j + 1]) + ' ' + y(links[j + 1]);
  for (let i = 0; i < cells.length / 4; i++) {
    const r = Math.max(0.8, cells[i * 4 + 2] * scale),
      color = tissueColor(cells[i * 4 + 3]);
    nodes +=
      '<g transform="translate(' +
      x(i) +
      ' ' +
      y(i) +
      ')"><circle r="' +
      r.toFixed(2) +
      '" fill="#0d1b29" stroke="' +
      color +
      '" stroke-width="1.2"/><circle r="' +
      (r * 0.66).toFixed(2) +
      '" fill="' +
      color +
      '"/></g>';
  }
  const title = Array.from(roles, ([id, n]) => nodeNames[id] + ' × ' + n).join(', ');
  return (
    '<svg viewBox="0 0 64 64" role="img" aria-label="' +
    title +
    '"><title>' +
    title +
    '</title><path fill="none" stroke="#84a9b1" stroke-width="2.6" d="' +
    path +
    '"/>' +
    nodes +
    '</svg>'
  );
}

export function mapWindow(spots, width, height, aspect, whole, periodic = false) {
  let left = width,
    top = height,
    right = 0,
    bottom = 0;
  if (periodic && !whole && spots.length) {
    [left, right] = cover(spots.map(p => p.x), width);
    [top, bottom] = cover(spots.map(p => p.y), height);
  } else for (const { x, y } of spots) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const w = whole
    ? Math.max(width, height * aspect)
    : Math.max(Math.min(160, width), (right - left) * 1.28, (bottom - top) * aspect * 1.28);
  const h = w / aspect;
  if (periodic && !whole && spots.length) return { x: (left + right - w) / 2, y: (top + bottom - h) / 2, w, h };
  const start = (a, b, span, size) =>
    span >= size ? (size - span) / 2 : Math.min(size - span, Math.max(0, (a + b - span) / 2));
  return { x: start(left, right, w, width), y: start(top, bottom, h, height), w, h };
}

// Use relief from the frame being viewed. Only the actual sightings
// are overlaid. A segment joining two centers would imply a route that
// the recording never observed.
export function ancestorMap(canvas, select) {
  const context = canvas.getContext('2d'),
    base = document.createElement('canvas');
  const { width: W, height: H } = canvas;
  base.width = W;
  base.height = H;
  const ctx = base.getContext('2d');
  let dots = [],
    spots = [],
    previous,
    view;
  function build(world, line, whole) {
    spots = [];
    for (const member of line.members) for (const sighting of member.sightings) spots.push(sighting);
    const periodic = world.rules >= PERIODIC_RULES;
    view = mapWindow(spots, world.width, world.height, W / H, whole, periodic);
    const cx = view.x + view.w / 2, cy = view.y + view.h / 2;
    const { chemistry, labels } = world.textures,
      n = world.fluid.size;
    const image = ctx.createImageData(W, H),
      data = image.data;
    const cell = (v, bound) => Math.min(n - 1, Math.max(0, Math.floor(((periodic ? wrap(v, bound) : v) * n) / bound)));
    for (let y = 0; y < H; y++) {
      const py = view.y + ((y + 0.5) * view.h) / H,
        gy = cell(py, world.height);
      const gy0 = cell(py - view.h / H, world.height);
      for (let x = 0; x < W; x++) {
        const px = view.x + ((x + 0.5) * view.w) / W;
        if (periodic ? Math.abs(px - cx) > world.width / 2 || Math.abs(py - cy) > world.height / 2
          : px < 0 || py < 0 || px > world.width || py > world.height) continue;
        const gx = cell(px, world.width),
          at = gy * n + gx,
          j = (y * W + x) * 4;
        const light = 1 - chemistry[at * 4 + 3] / 255;
        const edge =
          labels[at] !== labels[gy0 * n + gx] ||
          labels[at] !== labels[gy * n + cell(px - view.w / W, world.width)];
        const mark = edge ? 49 : (light * 10) % 1 < 0.075 ? 8 : 0;
        data[j] = 8 + light * 7 + mark;
        data[j + 1] = 19 + light * 89 + mark;
        data[j + 2] = 39 + light * 63 + mark;
        data[j + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    dots = spots.map(s => {
      const x = periodic ? nearestImage(s.x, cx, world.width) : s.x;
      const y = periodic ? nearestImage(s.y, cy, world.height) : s.y;
      return { s, x: ((x - view.x) * W) / view.w, y: ((y - view.y) * H) / view.h };
    });
  }
  // Place labels beside real observations. Use the selected sighting for its
  // own area and an observed point near the mean for each remaining area.
  let tags = [];
  function annotate(world, selected) {
    const groups = new Map();
    for (const dot of dots) {
      const id = dot.s.region;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(dot);
    }
    const ratio = W / Math.max(260, canvas.getBoundingClientRect().width);
    const font = Math.min(30, 12 * ratio);
    const small = font * 0.89,
      height = font * 3.1;
    const bySize = [...groups].sort(
      ([ia, a], [ib, b]) =>
        Number(ib === selected.region) - Number(ia === selected.region) || b.length - a.length,
    );
    tags = [];
    for (const [id, list] of bySize.slice(0, 4)) {
      const active = selected.region === id;
      const center = list.reduce((p, d) => ({ x: p.x + d.x / list.length, y: p.y + d.y / list.length }), {
        x: 0,
        y: 0,
      });
      const dist = (d) => Math.hypot(d.x - center.x, d.y - center.y);
      const anchor = active
        ? list.find((d) => d.s === selected)
        : list.reduce((a, b) => (dist(a) <= dist(b) ? a : b));
      const { x, y } = anchor;
      const label = world.regions.areas[id]?.name ?? 'Region ' + (id + 1);
      const note = active
        ? '#' + selected.id + ' · ' + selected.tick.toLocaleString()
        : list.length + (list.length === 1 ? ' sighting' : ' sightings');
      context.font = '600 ' + font + 'px system-ui';
      const width = Math.min(
        W * 0.42,
        Math.max(context.measureText(label).width, context.measureText(note).width * 0.91) + font * 1.7,
      );
      let best;
      for (const side of [1, -1])
        for (const shift of [0, -1, 1, -2, 2, -3, 3]) {
          const left = Math.max(10, Math.min(W - width - 10, x + side * font * 2.4 - (side < 0 ? width : 0)));
          const top = Math.max(10, Math.min(H - height - 10, y - height / 2 + shift * (height + 10)));
          const includes = (d, pad) =>
            d.x > left - pad && d.x < left + width + pad && d.y > top - pad && d.y < top + height + pad;
          if (top < 44 * ratio && left + width > W - 105 * ratio) continue;
          if (
            tags.some(
              (t) =>
                t.left + t.width + 8 > left &&
                t.left < left + width + 8 &&
                t.top + height + 8 > top &&
                t.top < top + height + 8,
            )
          )
            continue;
          if (dots.some((d) => includes(d, d.s === selected ? 22 : 10))) continue;
          const targetX = side === 1 ? left : left + width,
            targetY = top + height / 2;
          const cost = Math.hypot(x - targetX, y - targetY);
          if (!best || cost < best.cost) best = { cost, left, top, targetX, targetY };
        }
      if (!best) continue;
      const { left, top, targetX, targetY } = best;
      tags.push({ left, top, width, height, s: anchor.s });
      const accent = active ? '#ffdb94' : '#a2dfd2';
      context.strokeStyle = active ? '#f2c879' : '#6fb3b0';
      context.lineWidth = 1.8;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(targetX, targetY);
      context.stroke();
      context.beginPath();
      context.roundRect(left, top, width, height, font * 0.46);
      context.fillStyle = '#081723e6';
      context.fill();
      if (active) context.stroke();
      context.fillStyle = accent;
      context.fillText(label, left + font * 0.75, top + font * 1.29, width - font * 1.5);
      context.font = small + 'px system-ui';
      context.fillStyle = '#b3c9d5';
      context.fillText(note, left + font * 0.75, top + font * 2.48, width - font * 1.5);
    }
  }
  function nearest(event) {
    const box = canvas.getBoundingClientRect(),
      x = ((event.clientX - box.left) * W) / box.width,
      y = ((event.clientY - box.top) * H) / box.height;
    for (const t of tags)
      if (x >= t.left && x <= t.left + t.width && y >= t.top && y <= t.top + t.height) return t.s;
    let closest,
      best = (18 * W) / box.width;
    for (const d of dots) {
      const gap = Math.hypot(d.x - x, d.y - y);
      if (gap < best) {
        closest = d;
        best = gap;
      }
    }
    return closest?.s;
  }
  canvas.onclick = (e) => {
    const s = nearest(e);
    if (s) select(s);
  };
  canvas.onpointermove = (e) => {
    const s = nearest(e);
    canvas.style.cursor = s ? 'pointer' : 'default';
    canvas.title = s ? '#' + s.id + ' · Tick ' + s.tick.toLocaleString() : '';
  };
  const circle = (x, y, r, fill, stroke, width) => {
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fillStyle = fill;
    context.fill();
    context.lineWidth = width;
    context.strokeStyle = stroke;
    context.stroke();
  };
  function draw(world, line, selected, whole) {
    const epoch = terrainEpoch(world);
    if (previous?.line !== line || previous.whole !== whole || previous.epoch !== epoch) {
      build(world, line, whole);
      previous = { line, whole, epoch };
    }
    context.clearRect(0, 0, W, H);
    context.drawImage(base, 0, 0);
    annotate(world, selected);
    for (const d of dots) circle(d.x, d.y, 6, '#83ecca', '#06222a', 2);
    for (const d of dots) if (d.s.id === selected.id) circle(d.x, d.y, 8, '#ffd587', '#0d2028', 3);
    const focus = dots.find((d) => d.s === selected);
    if (focus) {
      const { x, y } = focus;
      circle(x, y, 19, '#ffd58730', '#ffdc92', 2.5);
      circle(x, y, 9, '#ffda8c', '#152334', 3);
    }
  }
  return {
    draw,
    clear() {
      tags = dots = spots = [];
      previous = null;
    },
  };
}
