// The closest free center lies on the desired axis or an edge of a
// rectangle expanded by the label's half-size. Reserve the first tag, too.
function place(view, boxes, [w, h], x, y) {
  const xs = [Math.max(w, Math.min(view.w - w, x))];
  const ys = [Math.max(h, Math.min(view.h - h, y))];
  let left = xs[0], top = ys[0], best = Infinity;
  for (const b of boxes) {
    xs.push(b.left - w, b.right + w);
    ys.push(b.top - h, b.bottom + h);
  }
  for (const u of xs) {
    if (u < w || u > view.w - w) continue;
    for (const v of ys) {
      const cost = (u - x) ** 2 + (v - y) ** 2;
      if (v < h || v > view.h - h || cost >= best) continue;
      if (boxes.some(b => u > b.left - w && u < b.right + w && v > b.top - h && v < b.bottom + h)) continue;
      best = cost;
      left = u;
      top = v;
    }
    if (best === 0) break;
  }
  boxes.push({ left: left - w, right: left + w, top: top - h, bottom: top + h });
  return [left, top];
}

// Lock onto the individuals that were neighbors at the moment of selection.
// A later, closer pair must never silently replace them.
export function pairTracker(inspect) {
  const root = document.getElementById('pairFocus');
  const markers = [...root.querySelectorAll('.neighbor')];
  let target;
  // Read the actual controls once per selection or layout change. A
  // playback bar can appear or resize even when the camera is stationary.
  const controls = root.ownerDocument?.querySelectorAll(
    '#ocean > .float, #ocean > .popover, #readout, #habitat, #engine, #status, #stopPair',
  );
  const observer = controls && new ResizeObserver(() => {
    if (target) target.layout = target.key = null;
  });
  function measure() {
    const area = root.getBoundingClientRect?.();
    const boxes = [];
    for (const control of controls ?? []) {
      const b = control.getBoundingClientRect();
      if (!b.width || !b.height || b.bottom <= area.top) continue;
      boxes.push({
        left: b.left - area.left, right: b.right - area.left,
        top: b.top - area.top, bottom: b.bottom - area.top,
      });
    }
    const sizes = markers.map(({ firstElementChild: b }) => [
      (b.offsetWidth ?? 76) / 2 + 4, (b.offsetHeight ?? 28) / 2 + 4,
    ]);
    return { boxes, sizes };
  }

  function stop() {
    observer?.disconnect();
    root.hidden = true;
    target = null;
    for (const marker of markers) marker.firstElementChild.onclick = null;
  }
  document.getElementById('stopPair').onclick = stop;
  function mark(camera, index, body, above, boxes) {
    const marker = markers[index];
    const v = camera.view;
    const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    let d = '',
      tip, feedingCell;
    for (const point of body.massPoints) {
      const { x, y } = camera.screenPos(point.pos);
      const r = Math.max(4, point.radius * v.z * 1.25 + 2);
      bounds.left = Math.min(bounds.left, x - r - 2);
      bounds.right = Math.max(bounds.right, x + r + 2);
      bounds.top = Math.min(bounds.top, y - r - 2);
      bounds.bottom = Math.max(bounds.bottom, y + r + 2);
      if (target.feeding && point.nodeType === 1 - index) feedingCell = { x, y, r };
      d +=
        'M' +
        (x + r) +
        ',' +
        y +
        'a' +
        r +
        ',' +
        r +
        ' 0 1 1 ' +
        -2 * r +
        ',0a' +
        r +
        ',' +
        r +
        ' 0 1 1 ' +
        2 * r +
        ',0';
      const end = y + (above ? -r : r);
      if (!tip || (above ? end < tip.y : end > tip.y)) tip = { x, y: end };
    }
    if (!tip) {
      tip = camera.screenPos(body.getAveragePosition());
      bounds.left = bounds.right = tip.x;
      bounds.top = bounds.bottom = tip.y;
    }
    const button = marker.firstElementChild;
    // Each seek constructs new display bodies, even if both IDs survive.
    button.onclick = () => inspect(body);
    if (feedingCell) {
      const ring = marker.querySelector('circle');
      ring.setAttribute('cx', feedingCell.x);
      ring.setAttribute('cy', feedingCell.y);
      ring.setAttribute('r', feedingCell.r + 2);
    }
    // Both silhouettes must be known before placing either label.
    boxes.push(bounds);
    return () => {
      const y = above
        ? Math.min(boxes[0].top, boxes[1].top) - 21
        : Math.max(boxes[0].bottom, boxes[1].bottom) + 21;
      const [labelX, labelY] = place(v, boxes, target.layout.sizes[index], tip.x, y);
      button.style.left = labelX + 'px';
      button.style.top = labelY + 'px';
      d += 'M' + tip.x + ',' + tip.y + 'L' + labelX + ',' + labelY;
      marker.querySelector('path').setAttribute('d', d);
    };
  }
  return {
    get active() {
      return !!target;
    },
    start(a, b, feeding = null) {
      target = { a, b, feeding, first: true };
      if (observer) {
        for (const el of [root, ...controls, ...markers.map(m => m.firstElementChild)]) observer.observe(el);
      }
      root.classList?.toggle('feeding', !!feeding);
    },
    stop,
    update(world, camera) {
      const span = target.feeding;
      if (span && world.tick !== span.start && world.tick !== span.end) {
        stop();
        return true;
      }
      const a = world.living.get(target.a),
        b = world.living.get(target.b);
      if (!a || !b) {
        stop();
        return false;
      }
      if (target.first) {
        root.hidden = false;
        for (const [i, body] of [a, b].entries()) {
          const button = markers[i].firstElementChild;
          button.textContent = '#' + body.id;
          button.setAttribute('aria-label', 'Inspect organism #' + body.id);
        }
      }
      camera.framePair(a, b, target.first);
      target.first = false;
      const { x, y, z, w, h } = camera.view;
      const key = [world.version, x, y, z, w, h].join();
      if (target.key === key) return true;
      target.key = key;
      const delta = (a.getAveragePosition().y - b.getAveragePosition().y) * z;
      if (target.above == null || Math.abs(delta) > 15) target.above = delta <= 0;
      target.layout ??= measure();
      const boxes = [];
      const first = mark(camera, 0, a, target.above, boxes);
      const second = mark(camera, 1, b, !target.above, boxes);
      boxes.push(...target.layout.boxes);
      first();
      second();
      return true;
    },
  };
}
