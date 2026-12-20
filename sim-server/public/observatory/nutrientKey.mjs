import { drawCurrents, nutrientSites } from './nutrientSites.mjs';

export const NUTRIENT_LAYER = 2;

// The probe snaps to a marked tile. The surrounding color field is the
// normal full-resolution water texture, interpolated between cell centers.
export function nutrientKey(key, canvas, { current, camera, changed, notify }) {
  let ctx, sites, source, controls, cursor, tapped, legacy, arrows = true, wideLife = false;
  const wide = () => camera.view.z < .45;
  function close() {
    canvas.hidden = true;
    cursor = tapped = source = sites = controls = legacy = null;
  }
  function open(ramp) {
    close();
    legacy = ramp;
    key.innerHTML = ramp;
  }
  function install() {
    key.innerHTML = `<div class="nutrientKey">
      <div><strong>Dissolved nutrients</strong><button data-life hidden>Life</button></div>
      <div class="stockRamp">0<i></i>1.64+</div>
      <div class="stockValues">
        <span>● Marked tile<output></output></span>
        <span title="The nutrient level this tile recovers toward between withdrawals and water movement">Recovery target<output></output></span>
      </div>
      <div><button data-surplus title="Visit the sample furthest above its local recovery target">Find surplus</button>
      <button data-arrows aria-pressed="${arrows}">↗ Current</button></div>
      <small>Longer arrows show faster water</small>
    </div>`;
    const life = key.querySelector('[data-life]'), flow = key.querySelector('[data-arrows]');
    const hint = key.querySelector('small');
    const [stock, target] = key.querySelectorAll('output');
    controls = { life, stock, target, hint };
    life.onclick = () => { wideLife = !wideLife; changed(); };
    flow.onclick = () => {
      arrows = !arrows;
      flow.setAttribute('aria-pressed', String(arrows));
      update();
    };
    key.querySelector('[data-surplus]').onclick = () => {
      if (!sites.surplus) return notify('No sampled tile is above its recovery target.');
      cursor = tapped = null;
      camera.visit(sites.surplus.x, sites.surplus.y, true);
      changed();
    };
  }
  function refresh() {
    const w = current();
    const data = !w.waterOmitted && w.nutrientSites;
    if (data === source) return;
    source = data;
    sites = nutrientSites(w);
    if (sites && !controls) install();
    if (!sites && controls) {
      controls = null;
      canvas.hidden = true;
      key.innerHTML = legacy;
    }
  }
  function update() {
    refresh();
    if (!controls) return;
    const { view: v } = camera;
    controls.life.hidden = !wide();
    controls.life.setAttribute('aria-pressed', String(wideLife));
    if (tapped && (v.x !== tapped.x || v.y !== tapped.y || v.z !== tapped.z)) tapped = null;
    const pt = cursor && camera.worldPos(cursor.x, cursor.y);
    const sample = sites.sample(pt || tapped?.point || v);
    const { x, y } = camera.screenPos(sample);
    const visible = x >= 0 && x <= v.w && y >= 0 && y <= v.h;
    const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    write(controls.stock, visible ? '≈' + sample.stock.toFixed(2) : '—');
    write(controls.target, visible ? '≈' + sample.target.toFixed(2) : '—');
    write(controls.hint, !visible ? 'Zoom out to see the nearest sample' :
      arrows ? 'Longer arrows show faster water' : 'Hover or tap to sample a tile');

    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = Math.round(v.w * dpr), h = Math.round(v.h * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    canvas.hidden = false;
    ctx ??= canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, v.w, v.h);
    ctx.save();
    const width = current().width * v.z, height = current().height * v.z;
    ctx.beginPath();
    ctx.rect((v.w - width) / 2, (v.h - height) / 2, width, height);
    ctx.clip();
    if (arrows) drawCurrents(ctx, sites, camera);
    if (visible) {
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#081221';
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffdb8a';
      ctx.stroke();
    }
    ctx.restore();
  }
  function survey(pt, visit) {
    if (!controls) return false;
    cursor = pt && camera.screenPos(pt);
    // A touch ends with pointerleave. Keep the tile until a pan or another reading.
    if (pt) tapped = visit ? { point: pt, ...camera.view } : null;
    if (pt && wide() && !wideLife) {
      if (visit) {
        const site = sites.sample(pt);
        cursor = tapped = null;
        camera.visit(site.x, site.y, true);
      } else update();
      return true;
    }
    update();
    return false;
  }
  return { open, close, update, survey, get overview() {
    refresh();
    return !!sites && wide() && !wideLife;
  } };
}
