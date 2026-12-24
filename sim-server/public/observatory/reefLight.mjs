import { lightByte } from './mapLight.mjs';
import { binRuns, wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { DIFFUSE_LIGHT as DIFFUSE } from '../full-sim/js/engine/canopy.mjs';

// Approximate each rock as an opaque sphere standing one radius above the
// substrate. A fixed 45° source in the upper left projects an ellipse with
// axes sqrt(2) r, r and centre offset r along the down-right diagonal.
// A finite source softens its edge. Diffuse sky light still reaches the floor.
const EDGE = 0.2;
const REACH = Math.sqrt(1.5) * (1 + EDGE);
const INNER2 = (1 - EDGE) ** 2,
  OUTER2 = (1 + EDGE) ** 2;

function transmit(dx, dy, invRadius2) {
  const along = dx + dy;
  const q = (dx * dx + dy * dy - 0.25 * along * along) * invRadius2;
  if (q >= OUTER2) return 1;
  if (q <= INNER2) return DIFFUSE;
  const t = (Math.sqrt(q) - (1 - EDGE)) / (2 * EDGE);
  return DIFFUSE + (1 - DIFFUSE) * t * t * (3 - 2 * t);
}

export function reefTransmission({ width, height, periodic, side, stride, head, next, offsets, projected }, x, y) {
  if (periodic) {
    x = wrap(x, width);
    y = wrap(y, height);
  } else if (x < 0 || y < 0 || x >= width || y >= height) return 1;
  const tile = Math.floor(y / side) * stride + Math.floor(x / side);
  let result = 1;
  for (let j = head[tile]; j; j = next[j]) {
    const i = offsets[j];
    const dx = x - projected[i], dy = y - projected[i + 1];
    const factor = transmit(periodic ? wrapDelta(dx, width) : dx, periodic ? wrapDelta(dy, height) : dy, projected[i + 2]);
    if (factor === DIFFUSE) return DIFFUSE;
    // All rocks intercept the same direct source. Overlap cannot dim
    // diffuse light again. The strongest blocker defines the soft edge.
    if (factor < result) result = factor;
  }
  return result;
}

// Derived only from rock geometry. Nothing here belongs in a checkpoint.
// The permanent resource plane continues to receive all edits and debits.
// Each projected footprint is shorter than two bin widths on each axis.
// A joined interval can also touch a short final bin, hence up to 4 x 4.
export function createReefLight(rocks, width, height, periodic = false) {
  let side = 32;
  for (const r of rocks) {
    if (!(r.radius > 0 && Number.isFinite(r.radius + r.x + r.y)))
      throw new RangeError('Invalid reef geometry');
    side = Math.max(side, 1.5 * r.radius);
  }
  const stride = Math.ceil(width / side),
    rows = Math.ceil(height / side);
  let head = new Int32Array(stride * rows);
  let next = new Int32Array(1 + rocks.length * (periodic ? 16 : 9));
  const runs = [];
  let offsets = new Int32Array(next.length);
  let projected = new Float64Array(4 * rocks.length);
  const index = { width, height, periodic, side, stride, head, next, offsets, projected };
  function rebuild() {
    head.fill(0);
    let link = 0,
      i = 0;
    for (const rock of rocks) {
      const r = rock.radius;
      const x = rock.x + Math.SQRT1_2 * r,
        y = rock.y + Math.SQRT1_2 * r;
      const reach = REACH * r;
      projected[i] = periodic ? wrap(x, width) : x;
      projected[i + 1] = periodic ? wrap(y, height) : y;
      projected[i + 2] = 1 / (r * r);
      projected[i + 3] = reach;
      if (periodic) {
        const n = binRuns(runs, x - reach, y - reach, x + reach, y + reach, width, height, side);
        for (let j = 0; j < n; j += 2)
          for (let k = runs[j]; k <= runs[j + 1]; k++) {
            next[++link] = head[k];
            offsets[link] = i;
            head[k] = link;
          }
      } else {
        const x0 = Math.max(0, Math.floor((x - reach) / side));
        const x1 = Math.min(stride - 1, Math.floor((x + reach) / side));
        const y0 = Math.max(0, Math.floor((y - reach) / side));
        const y1 = Math.min(rows - 1, Math.floor((y + reach) / side));
        for (let row = y0; row <= y1; row++) {
          for (let k = row * stride + x0; k <= row * stride + x1; k++) {
            next[++link] = head[k];
            offsets[link] = i;
            head[k] = link;
          }
        }
      }
      i += 4;
    }
  }
  function transmission(x, y) {
    return reefTransmission(index, x, y);
  }

  // Promote the host's existing bins once, on first use by a body
  // worker. A reef update rebuilds these same arrays after the bodies
  // finish. No rock objects or duplicate shadow maps travel each tick.
  function sharedIndex() {
    if (!(head.buffer instanceof SharedArrayBuffer)) {
      const share = a => {
        const b = new a.constructor(new SharedArrayBuffer(a.byteLength));
        b.set(a);
        return b;
      };
      head = index.head = share(head);
      next = index.next = share(next);
      offsets = index.offsets = share(offsets);
      projected = index.projected = share(projected);
    }
    return index;
  }

  // The viewer samples the continuous field at cell centres. Touch only
  // projected footprints. Use the original incident values before 8-bit
  // clamping so overlapping shadows and sliders above 100% remain correct.
  function shadeTexture(field, incident, light, fluid, climate) {
    const { size: n, scaleX: sx, scaleY: sy } = fluid;
    for (let i = 0; i < 4 * rocks.length; i += 4) {
      const x = projected[i],
        y = projected[i + 1],
        reach = projected[i + 3];
      const x0 = Math.floor((x - reach) / sx), x1 = Math.floor((x + reach) / sx);
      const y0 = Math.floor((y - reach) / sy), y1 = Math.floor((y + reach) / sy);
      const left = periodic ? wrap(x0, n) : Math.max(0, x0);
      const top = periodic ? wrap(y0, n) : Math.max(0, y0);
      const right = periodic ? left + Math.min(n - 1, x1 - x0) : Math.min(n - 1, x1);
      const bottom = periodic ? top + Math.min(n - 1, y1 - y0) : Math.min(n - 1, y1);
      for (let j = top; j <= bottom; j++) {
        const row = j < n ? j : j - n;
        const dy = (row + 0.5) * sy - y;
        for (let l = left; l <= right; l++) {
          const col = l < n ? l : l - n;
          const dx = (col + 0.5) * sx - x;
          const factor = transmit(periodic ? wrapDelta(dx, width) : dx, periodic ? wrapDelta(dy, height) : dy, projected[i + 2]);
          if (factor === 1) continue;
          const k = row * n + col;
          field[4 * k] = Math.min(field[4 * k], lightByte(incident, k, light, climate) * factor);
        }
      }
    }
  }
  rebuild();
  return { rebuild, transmission, shadeTexture, sharedIndex };
}
