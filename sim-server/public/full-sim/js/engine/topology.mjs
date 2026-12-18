// World positions are canonical in storage. During a solve an intact body
// can straddle an edge. Resolve each encounter in one local image.
export const PERIODIC_RULES = 86;

export function wrap(value, span) {
  if (value >= 0 && value < span) return value;
  const r = value - Math.floor(value / span) * span;
  // A tiny negative offset can round up to the closed end of the interval.
  return r >= span || r < 0 ? 0 : r;
}

export function wrapDelta(delta, span) {
  const half = span * 0.5;
  if (delta >= -half && delta < half) return delta;
  return delta - Math.floor((delta + half) / span) * span;
}

export function nearestImage(value, origin, span) {
  const d = value - origin,
    half = span * 0.5;
  if (d >= -half && d < half) return value;
  return value - Math.floor((d + half) / span) * span;
}

// Iterate the exact existing bins, including a shorter final row or
// column. Simply taking floor(x / size) modulo the count gets that last
// bin wrong. Clip the run length to avoid visiting any physical bin twice.
function lastBin(lo, hi, first, count, span, size) {
  if (hi - lo >= span) return first + count - 1;
  const end = Math.floor(wrap(hi, span) / size);
  const crossed = Math.floor(lo / span) !== Math.floor(hi / span);
  return Math.min(first + count - 1, crossed ? end + count : end);
}

// Scratch array of inclusive [first,last] linear ranges in local row order.
export function binRuns(out, left, top, right, bottom, width, height, size) {
  const cols = Math.ceil(width / size),
    rows = Math.ceil(height / size);
  const x0 = Math.floor(wrap(left, width) / size),
    y0 = Math.floor(wrap(top, height) / size);
  const x1 = lastBin(left, right, x0, cols, width, size);
  const y1 = lastBin(top, bottom, y0, rows, height, size);
  let n = 0;
  for (let j = y0; j <= y1; j++) {
    const row = (j < rows ? j : j - rows) * cols;
    out[n++] = row + x0;
    out[n++] = row + Math.min(x1, cols - 1);
    if (x1 >= cols) {
      out[n++] = row;
      out[n++] = row + x1 - cols;
    }
  }
  return n;
}

export function wrapBody(body, width, height) {
  if (!body.massPoints.length) return;
  const { x, y } = body.getAveragePosition();
  const dx = wrap(x, width) - x,
    dy = wrap(y, height) - y;
  if (!dx && !dy) return;
  // A rigid translation preserves every spring and implicit velocity.
  // Pending cells are part of the same coordinate system as their anchors.
  for (const p of body.massPoints) translatePoint(p, dx, dy);
  if (body.maturation?.pending) for (const bud of body.maturation.pending) translatePoint(bud.point, dx, dy);
}

function translatePoint(p, dx, dy) {
  p.pos.x += dx;
  p.pos.y += dy;
  p.prevPos.x += dx;
  p.prevPos.y += dy;
}
