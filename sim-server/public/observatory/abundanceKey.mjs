import { abundanceOverview, groups, levels, sampleAbundance, shades } from './abundance.mjs';

// The raster is interpolated between samples. The frame and its four
// counters always use an exact, whole window, including at the basin walls.
export function abundanceKey(key, frame, changed) {
  let group = 0,
    point,
    target,
    counters,
    hint;
  function close() {
    frame.hidden = true;
    point = target = counters = hint = null;
  }
  function open() {
    key.innerHTML = `<div class="abundanceKey">
      <strong>Organisms per 200 × 200</strong>
      <div class="abundanceRamp" style="background:linear-gradient(to right,${shades.join(',')})"></div>
      <div class="abundanceScale">${levels.map((v, i) => `<span>${v}${i === levels.length - 1 ? '+' : ''}</span>`).join('')}</div>
      <div class="abundanceGroups" role="group" aria-label="Top lifetime energy source">
        ${groups.map((label, i) => `<button type="button" aria-pressed="${i === group}">${label}<b></b></button>`).join('')}
      </div>
      <small></small>
    </div>`;
    const buttons = key.querySelectorAll('button');
    counters = key.querySelectorAll('b');
    hint = key.querySelector('small');
    buttons.forEach((button, i) => {
      button.onclick = () => {
        buttons[group].setAttribute('aria-pressed', 'false');
        group = i;
        button.setAttribute('aria-pressed', 'true');
        changed();
      };
    });
  }
  function update(world, camera) {
    if (!counters) return;
    const { view } = camera;
    const wide = abundanceOverview(world, view);
    if (target && (view.x !== target.cx || view.y !== target.cy || view.z !== target.z)) target = null;
    const pt =
      target ||
      (wide &&
        point && {
          x: view.x + (point.x - view.w / 2) / view.z,
          y: view.y + (point.y - view.h / 2) / view.z,
        }) ||
      view;
    const sample = sampleAbundance(world, pt.x, pt.y) ?? sampleAbundance(world, view.x, view.y);
    const { x, y } = camera.screenPos(sample);
    frame.hidden = false;
    frame.style.transform = `translate(${x}px,${y}px)`;
    frame.style.width = frame.style.height = 200 * view.z + 'px';
    counters.forEach((el, i) => {
      const value = String(sample.totals[i]);
      if (el.textContent !== value) el.textContent = value;
    });
    const [total, light, food, prey] = sample.totals;
    const none = total - light - food - prey;
    const text =
      (none ? none + ' with no intake' : 'In square') + (wide ? ' · Tap to zoom' : ' · Top source');
    if (hint.textContent !== text) hint.textContent = text;
  }
  return {
    open,
    close,
    update,
    get group() {
      return group;
    },
    // Clamping the camera against a wall can move its center several
    // windows from the spot tapped. Keep that spot until the next pan.
    pin(x, y, view) {
      point = null;
      target = { x, y, cx: view.x, cy: view.y, z: view.z };
    },
    pointAt(pt) {
      point = pt;
    },
  };
}
