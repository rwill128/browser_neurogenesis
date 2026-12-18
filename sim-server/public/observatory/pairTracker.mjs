// Lock onto the individuals that were neighbors at the moment of selection.
// A later, closer pair must never silently replace them.
export function pairTracker(inspect) {
  const root = document.getElementById('pairFocus');
  const markers = [...root.querySelectorAll('.neighbor')];
  let target;
  function stop() {
    root.hidden = true;
    target = null;
    for (const marker of markers) marker.firstElementChild.onclick = null;
  }
  document.getElementById('stopPair').onclick = stop;
  function mark(camera, index, body, other, above) {
    const marker = markers[index];
    const v = camera.view;
    let d = '',
      tip;
    for (const point of body.massPoints) {
      const { x, y } = camera.screenPos(point.pos);
      const r = Math.max(4, point.radius * v.z * 1.25 + 2);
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
    if (!tip) tip = camera.screenPos(body.getAveragePosition());
    const button = marker.firstElementChild;
    // Keep the two tags on opposite sides of the combined bodies, even
    // when a small neighbor is tucked inside a larger one's limbs.
    const box = other.getBoundingBox();
    const limit = camera.screenPos({ x: 0, y: above ? box.minY : box.maxY }).y;
    const labelX = Math.min(v.w - 42, Math.max(42, tip.x));
    const labelY = Math.min(
      v.h - 18,
      Math.max(18, above ? Math.min(tip.y, limit) - 23 : Math.max(tip.y, limit) + 23),
    );
    button.style.left = labelX + 'px';
    button.style.top = labelY + 'px';
    d += 'M' + tip.x + ',' + tip.y + 'L' + labelX + ',' + labelY;
    marker.querySelector('path').setAttribute('d', d);
  }
  return {
    get active() {
      return !!target;
    },
    start(a, b) {
      target = { a, b, first: true };
    },
    stop,
    update(world, camera) {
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
          button.onclick = () => inspect(body);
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
      mark(camera, 0, a, b, target.above);
      mark(camera, 1, b, a, !target.above);
      return true;
    },
  };
}
