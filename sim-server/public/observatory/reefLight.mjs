// Approximate each rock as an opaque sphere standing one radius above the
// substrate. A fixed 45° source in the upper left projects an ellipse with
// axes sqrt(2) r, r and centre offset r along the down-right diagonal.
// A finite source softens its edge. Diffuse sky light still reaches the floor.
const DIFFUSE = 0.2,
  EDGE = 0.2;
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

// Derived only from rock geometry. Nothing here belongs in a checkpoint.
// The permanent resource plane continues to receive all edits and debits.
// Index each projected footprint in at most 3 x 3 bins. No per-tick garbage.
export function createReefLight(rocks, width, height) {
  let side = 32;
  for (const r of rocks) {
    if (!(r.radius > 0 && Number.isFinite(r.radius + r.x + r.y)))
      throw new RangeError('Invalid reef geometry');
    side = Math.max(side, 1.5 * r.radius);
  }
  const stride = Math.ceil(width / side),
    rows = Math.ceil(height / side);
  const head = new Int32Array(stride * rows);
  const next = new Int32Array(1 + rocks.length * 9);
  const offsets = new Int32Array(next.length);
  const projected = new Float64Array(4 * rocks.length);
  function rebuild() {
    head.fill(0);
    let link = 0,
      i = 0;
    for (const rock of rocks) {
      const r = rock.radius;
      const x = rock.x + Math.SQRT1_2 * r,
        y = rock.y + Math.SQRT1_2 * r;
      const reach = REACH * r;
      projected[i] = x;
      projected[i + 1] = y;
      projected[i + 2] = 1 / (r * r);
      projected[i + 3] = reach;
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
      i += 4;
    }
  }
  function transmission(x, y) {
    if (x < 0 || y < 0 || x >= width || y >= height) return 1;
    const tile = Math.floor(y / side) * stride + Math.floor(x / side);
    let result = 1;
    for (let j = head[tile]; j; j = next[j]) {
      const i = offsets[j];
      const factor = transmit(x - projected[i], y - projected[i + 1], projected[i + 2]);
      if (factor === DIFFUSE) return DIFFUSE;
      // All rocks intercept the same direct source. Overlap cannot dim
      // diffuse light again. The strongest blocker defines the soft edge.
      if (factor < result) result = factor;
    }
    return result;
  }

  // The viewer samples the continuous field at cell centres. Touch only
  // projected footprints. Use the original incident values before 8-bit
  // clamping so overlapping shadows and sliders above 100% remain correct.
  function shadeTexture(field, incident, light, fluid) {
    const { size: n, scaleX: sx, scaleY: sy } = fluid;
    for (let i = 0; i < 4 * rocks.length; i += 4) {
      const x = projected[i],
        y = projected[i + 1],
        reach = projected[i + 3];
      const left = Math.max(0, Math.floor((x - reach) / sx));
      const right = Math.min(n - 1, Math.floor((x + reach) / sx));
      const top = Math.max(0, Math.floor((y - reach) / sy));
      const bottom = Math.min(n - 1, Math.floor((y + reach) / sy));
      for (let row = top; row <= bottom; row++) {
        const dy = (row + 0.5) * sy - y;
        for (let col = left; col <= right; col++) {
          const factor = transmit((col + 0.5) * sx - x, dy, projected[i + 2]);
          if (factor === 1) continue;
          const k = row * n + col;
          field[4 * k] = Math.min(field[4 * k], ((incident[k] * 255 * light) / 100) * factor);
        }
      }
    }
  }
  rebuild();
  return { rebuild, transmission, shadeTexture };
}
