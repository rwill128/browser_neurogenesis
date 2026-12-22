import { NodeType } from '../full-sim/js/classes/constants.js';
import { RESERVOIR_RULES, reservoirCapacity } from '../full-sim/js/engine/reservoir.mjs';
import { pointRole } from './displayGeometry.mjs';

// One sparse tuple per occupied or ruptured gland. The stored pigment
// can differ from this tick's command. The two bytes measure the fraction
// still inside and the fraction whose wall has yet to be rebuilt.
function pigment(p) {
  const [r, g, b] = p.dyeBlend;
  return Math.round(r) << 16 | Math.round(g) << 8 | Math.round(b);
}

function levels(body, p) {
  const capacity = reservoirCapacity(body, p);
  if (!(capacity > 0)) return 0;
  const fill = Math.round(255 * p.dyeStock / capacity);
  const torn = Math.round(510 * (p.dyeRepair ?? 0) / capacity);
  return fill << 8 | torn;
}

function appearance(color, state) {
  return {
    rgb: [(color >> 16) / 255, (color >> 8 & 255) / 255, (color & 255) / 255],
    fill: (state >> 8) / 255, torn: (state & 255) / 255,
  };
}

export function recordReservoir(rows, body, index, p) {
  const state = levels(body, p);
  if (state) (rows ??= []).push(body.id, index, pigment(p), state);
  return rows;
}

export function readReservoirs(rows, view, count) {
  if (rows === undefined) return;
  if (!(view.rules >= RESERVOIR_RULES && Array.isArray(rows) && rows.length &&
      rows.length % 4 === 0 && rows.length <= count * 4)) throw Error('Invalid dye reservoirs.');
  const out = new Map();
  for (let k = 0; k < rows.length; k += 4) {
    const id = rows[k], index = rows[k+1], color = rows[k+2], state = rows[k+3];
    // Two independently rounded, complementary fractions can add to 256.
    if (pointRole(view.living.get(id), index) !== NodeType.EMITTER ||
        !Number.isInteger(color) || color < 0 || color > 0xffffff ||
        !Number.isInteger(state) || state < 1 || state > 0xffff ||
        (state >> 8) + (state & 255) > 256) throw Error('Invalid dye reservoir.');
    let cells = out.get(id);
    if (!cells) out.set(id, cells = []);
    if (cells[index]) throw Error('Duplicate dye reservoir.');
    cells[index] = appearance(color, state);
  }
  return out;
}

// Direct offline rendering uses exactly the same precision as a recording.
export function reservoirsFor(world, body) {
  if (!(world.rules >= RESERVOIR_RULES)) return;
  if (world.buffers) return world.reservoirs?.get(body.id);
  let cells;
  for (let j = 0; j < body.massPoints.length; j++) {
    const p = body.massPoints[j];
    if (p.nodeType !== NodeType.EMITTER || !(p.dyeStock || p.dyeRepair)) continue;
    const state = levels(body, p);
    if (state) (cells ??= [])[j] = appearance(pigment(p), state);
  }
  return cells;
}
