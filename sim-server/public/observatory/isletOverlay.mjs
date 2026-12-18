import { chart, images } from './viewImages.mjs';

// Draw the original survey boundary beneath the selection marker. A
// shared edge cancels, including between rows translated across a seam.
export function islandEdges(shape, fluid) {
  const edges = new Map(),
    sx = fluid.scaleX,
    sy = fluid.scaleY;
  function edge(x, y, across) {
    const k = 2 * (y * (fluid.size + 1) + x) + Number(across);
    if (edges.has(k)) edges.delete(k);
    else edges.set(k, [x * sx, y * sy, (x + Number(across)) * sx, (y + Number(!across)) * sy]);
  }
  for (const [u, v, w] of shape.rects) {
    const x = Math.round(u / sx),
      y = Math.round(v / sy),
      count = Math.round(w / sx);
    edge(x, y, false);
    edge(x + count, y, false);
    for (let i = 0; i < count; i++) {
      edge(x + i, y, true);
      edge(x + i, y + 1, true);
    }
  }
  return edges;
}

export function isletOverlay() {
  const canvas = document.getElementById('isletOutline');
  const pin = document.getElementById('isletPin');
  const dismiss = document.getElementById('hideIslet');
  let current, path, transform;
  function close() {
    current = path = transform = null;
    canvas.hidden = pin.hidden = dismiss.hidden = true;
    if (canvas.width) canvas.width = 0;
  }
  dismiss.onclick = close;
  function open(id, shape, world) {
    current = shape;
    transform = null;
    path = new Path2D();
    for (const [x, y, u, v] of islandEdges(shape, world.fluid).values()) {
      path.moveTo(x, y);
      path.lineTo(u, v);
    }
    canvas.hidden = dismiss.hidden = false;
    dismiss.textContent = 'Island S' + id + ' · initial outline ×';
  }
  function draw(world, camera, selected, active) {
    if (!current) return;
    if (!active) return close();
    const body = world.living.get(selected);
    pin.hidden = !body;
    if (body) {
      const p = camera.screenPos(body.getAveragePosition());
      const box = body.getBoundingBox();
      const size = Math.max(28, Math.hypot(box.width, box.height) * camera.view.z + 8);
      if (pin.dataset.label !== '#' + selected) pin.dataset.label = '#' + selected;
      pin.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
      pin.style.setProperty('--ring', size + 'px');
    }
    const { x, y, z, w, h } = camera.view;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const key = [x, y, z, w, h, dpr].join();
    if (key === transform) return;
    transform = key;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (w / 2 - x * z), dpr * (h / 2 - y * z));
    const { left, top, width, height } = current;
    const frame = chart(world, camera.view);
    if (frame) {
      ctx.beginPath();
      ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
      ctx.clip();
    }
    ctx.lineCap = 'round';
    images(frame, left, top, left + width, top + height, (dx, dy) => {
      ctx.save();
      ctx.translate(left + dx, top + dy);
      ctx.strokeStyle = '#001320be';
      ctx.lineWidth = 3 / z;
      ctx.stroke(path);
      ctx.strokeStyle = '#8cede9b8';
      ctx.lineWidth = 1.2 / z;
      ctx.stroke(path);
      ctx.restore();
    });
  }
  return { open, close, draw };
}
