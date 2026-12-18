// The two sites compare absolute depth with the original terrain. They
// are observations, never passage or viability tests in the simulation.
export function validRelief(value, size) {
  if (!Array.isArray(value) || value.length !== 2) return false;
  if (value[0] && value[1] && value[0][0] === value[1][0]) return false;
  return value.every(
    (p, i) =>
      p === null ||
      (Array.isArray(p) &&
        p.length === 3 &&
        Number.isSafeInteger(p[0]) &&
        p[0] >= 0 &&
        p[0] < size * size &&
        Number.isFinite(p[1]) &&
        p[1] >= 0 &&
        p[1] <= 1 &&
        Number.isFinite(p[2]) &&
        p[2] >= 0 &&
        p[2] <= 1 &&
        (i ? p[2] > p[1] : p[2] < p[1])),
  );
}

export function reliefLocation(world, side) {
  const { size, scaleX, scaleY } = world.fluid;
  if (!validRelief(world.relief, size) || ![0, 1].includes(side)) return null;
  const point = world.relief[side];
  if (!point) return null;
  return { x: ((point[0] % size) + 0.5) * scaleX, y: (Math.floor(point[0] / size) + 0.5) * scaleY };
}

const delta = (v) => (v < 0.0001 ? '&lt;0.01' : (100 * v).toFixed(v < 0.01 ? 2 : 1));
export function reliefPanel(world) {
  if (!validRelief(world.relief, world.fluid.size)) return '';
  const entries = world.relief
    .map((spot, i) => {
      if (!spot) return '';
      const v = Math.abs(spot[2] - spot[1]);
      const from = (1 - spot[1]) * 100,
        to = (1 - spot[2]) * 100;
      return `<button data-relief="${i}">
      <span>${i ? 'Deeper' : 'Shallower'} by ${delta(v)}%</span><span aria-hidden="true">↗</span>
      <i><s style="left:${Math.min(from, to)}%;width:${Math.abs(to - from)}%"></s><b style="left:${from}%"></b><em style="left:${to}%"></em></i>
    </button>`;
    })
    .join('');
  return (
    '<h3>Seabed change</h3>' +
    (entries
      ? entries +
        '<small>Largest changes since the start, as a share of the depth scale. The white mark shows the original depth. Select a site to visit it.</small>'
      : '<small>Ridges shift over tens of thousands of ticks. The largest changes will appear here.</small>')
  );
}

const displayed = new WeakMap();
export function showRelief(el, world) {
  if (!el) return;
  const signature = JSON.stringify(world.relief ?? null);
  if (displayed.get(el) === signature) return;
  displayed.set(el, signature);
  const content = reliefPanel(world);
  el.hidden = !content;
  el.innerHTML = content;
}
