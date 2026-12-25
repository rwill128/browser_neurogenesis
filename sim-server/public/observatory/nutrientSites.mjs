import { SOLUTE_RULES } from './solute.mjs';
import { wrap } from '../full-sim/js/engine/topology.mjs';

// One actual tile every few cells, up to 96 × 96 sites even at 40×.
// Keep the full-resolution light, dye, nutrient and speed textures intact.
// Stock and recovery target are hundredths, then five bits of world bearing
// and three of speed (doubling from 1/8 world unit/s, top band 8+).
const stride = n => Math.max(4, Math.ceil(n / 96));
const turn = Math.PI / 16;
function siteBytes(size) {
  const side = size / stride(size);
  return 3 * side * side;
}

// The water helper already has this frame's stock and velocity. Only
// the sparse recovery readings are private to the world. Reuse a single
// strip of shared bytes for as long as the map pass owns the buffer.
export function prepareSites(world, reuse) {
  if (!(world.rules >= SOLUTE_RULES && world.targetNutrients)) return;
  const { size, Vx, Vy } = world.fluid;
  const bytes = reuse ?? new Uint8Array(new SharedArrayBuffer(siteBytes(size)));
  const step = stride(size);
  let at = 1;
  for (let y = 0; y < size; y += step)
    for (let x = 0; x < size; x += step, at += 3)
      bytes[at] = Math.round(world.targetNutrients[y * size + x] * 100);
  return { bytes, Vx, Vy };
}

export function writeSites({ bytes, Vx, Vy }, { size, scaleX, scaleY, referenceSize }, nutrients, target) {
  const step = stride(size);
  let at = 0;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const i = y * size + x;
      const dx = Vx[i] * scaleX, dy = Vy[i] * scaleY;
      const speed = Math.sqrt(dx * dx + dy * dy) * referenceSize;
      bytes[at] = Math.round(nutrients[i] * 100);
      if (target) bytes[at+1] = Math.round(target[i] * 100);
      bytes[at+2] = speed >= .125 ? (Math.min(7, 4 + Math.floor(Math.log2(speed))) << 5) |
        (Math.round(Math.atan2(dy, dx) / turn) & 31) : 0;
      at += 3;
    }
  }
}

export function encodeSites(bytes) {
  // Avoid the iterator and spread over 27,648 bytes in older browsers.
  if (bytes.toBase64) return bytes.toBase64();
  return btoa(String.fromCharCode.apply(null, bytes));
}

export function packNutrientSites(world) {
  if (!(world.rules >= SOLUTE_RULES && world.targetNutrients)) return;
  const { size, Vx, Vy } = world.fluid;
  const bytes = new Uint8Array(siteBytes(size));
  writeSites({ bytes, Vx, Vy }, world.fluid, world.state.nutrientField, world.targetNutrients);
  return encodeSites(bytes);
}

// Decode only when the map is open. Missing or malformed optional readings
// leave the full-resolution nutrient map available with its original key.
export function nutrientSites(world) {
  if (!(world.rules >= SOLUTE_RULES) || world.waterOmitted) return;
  const { size } = world.fluid;
  const step = stride(size), side = size / step;
  const data = world.nutrientSites;
  if (!Number.isInteger(side) || side < 1 || side > 96 || typeof data !== 'string' || data.length !== 4 * side * side) return;
  let raw;
  try { raw = atob(data); } catch { return; }
  if (raw.length !== side * side * 3) return;
  let peak = -1, excess = 0;
  for (let i = 0; i < raw.length; i += 3) {
    const n = raw.charCodeAt(i), target = raw.charCodeAt(i + 1), flow = raw.charCodeAt(i + 2);
    if (n > 200 || target > 200 || (flow && flow < 32)) return;
    if (n - target > excess) {
      peak = i / 3;
      excess = n - target;
    }
  }
  const dx = world.width / side, dy = world.height / side;
  const ox = dx / (2 * step), oy = dy / (2 * step);
  const x = col => ox + col * dx, y = row => oy + row * dy;
  function sample(point) {
    const col = wrap(Math.round((point.x - ox) / dx), side);
    const row = wrap(Math.round((point.y - oy) / dy), side);
    const i = 3 * (row * side + col);
    return { x: x(col), y: y(row), stock: raw.charCodeAt(i) / 100, target: raw.charCodeAt(i + 1) / 100 };
  }
  const surplus = peak < 0 ? null : { x: x(peak % side), y: y(Math.floor(peak / side)) };
  return { sample, surplus, side, x, y, dx, dy, flow: (col, row) => raw.charCodeAt(3 * (row * side + col) + 2) };
}

export function drawCurrents(ctx, sites, camera) {
  const { w, h, z } = camera.view;
  const { side, dx, dy } = sites;
  // Thin the stations at Fit, keeping each arrow pinned to a real cell.
  const skip = Math.max(1, Math.ceil(37 / (Math.min(dx, dy) * z)));
  const count = Math.max(1, Math.floor(side / skip));
  const index = k => Math.floor((k + .5) * side / count);
  ctx.beginPath();
  for (let j = 0; j < count; j++) {
    const row = index(j);
    const { y } = camera.screenPos({ x: 0, y: sites.y(row) });
    if (y < 0 || y > h) continue;
    for (let i = 0; i < count; i++) {
      const col = index(i), code = sites.flow(col, row);
      if (!code) continue;
      const { x } = camera.screenPos({ x: sites.x(col), y: 0 });
      if (x < 0 || x > w) continue;
      const a = (code & 31) * turn, u = Math.cos(a), v = Math.sin(a);
      const r = 3 + (code >> 5) * 1.3;
      const tx = x + u * r, ty = y + v * r;
      ctx.moveTo(x - u * r, y - v * r);
      ctx.lineTo(tx, ty);
      ctx.moveTo(tx - 4 * u - 3 * v, ty - 4 * v + 3 * u);
      ctx.lineTo(tx, ty);
      ctx.lineTo(tx - 4 * u + 3 * v, ty - 4 * v - 3 * u);
    }
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#021327a8';
  ctx.stroke();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#b6ecffa6';
  ctx.stroke();
}
