import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { MAX_TOOTH_REACH } from '../full-sim/js/classes/livingSurface.mjs';
import { CONTACT_TICKS } from './biteFlow.mjs';

// Simulation ticks only. A paused frame, a backward seek and a live view
// at the same tick show the same response. Longer than the point-to-point
// symbols so a brief touch is still apparent after the animals separate.
export const LIGHT_TICKS = 36;
export const FANG = 0, DEFENSE = 1, INTAKE = 2, LOSS = 3;
export const lightColors = ['#ff2448', '#247bff', '#2dffbc', '#ff6036'];

// The most recent hit on each body lights its membrane. On a tie prefer
// the struck tissue. The close diagram still shows both directions.
// Keep a missing endpoint missing even when its old index has been reused.
export function biteLights(tick, flow, reduced = false, pair = null) {
  if (!flow || tick <= flow.since || tick - flow.since > 60) return;
  let lights;
  function add(id, index, role, age, row) {
    if (index < 0) return;
    const old = lights?.get(id);
    if (old && (old.age < age || (old.age === age && (old.role & 1) >= (role & 1)))) return;
    const phase = reduced ? 0 : age / LIGHT_TICKS;
    // The membrane quad is always axis-aligned. Use its spare rotation
    // slot for the source cell, two bits of color and fractional age.
    const code = 1 + index * 4 + role + phase;
    (lights ??= new Map()).set(id, { index, role, age, phase, code, row });
  }
  for (const row of flow.rows) {
    const age = tick - row.last;
    if (age < 0 || age >= LIGHT_TICKS) continue;
    if (pair && !((row.a === pair.a && row.b === pair.b) || (row.a === pair.b && row.b === pair.a))) continue;
    add(row.a, row.fang, row.paid > 0 ? INTAKE : FANG, age, row);
    add(row.b, row.target, row.paid > 0 ? LOSS : DEFENSE, age, row);
  }
  return lights;
}

export function cellLight(p, source, light) {
  const reach = Math.max(source.radius, 1.5);
  const d = Math.hypot(p.pos.x - source.pos.x, p.pos.y - source.pos.y) / reach;
  const front = Math.max(0, 1 - Math.abs(d - 12 * light.phase) / 4);
  return (1 - light.phase) * (.62 * Math.max(0, 1 - d / 9) + .36 * front);
}

// The solver keeps each body in a continuous local image, including at
// a seam. Interpolate before wrapping into the camera's image. Once the
// strand has gone, only the site of the original withdrawal is known.
export function linkSite(shape, link) {
  if (link.edge === -1) return { pos:link, radius:0 };
  const edge = shape.springs[link.edge];
  if (!edge) return;
  const a = edge.p1.pos, b = edge.p2.pos, t = link.fraction;
  return { pos:{x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t}, radius:linkRadius(edge) };
}

// At colony scale a cell can be smaller than one pixel. Wrap two open
// strokes around a recent contact, leaving both cells visible between
// them. The split shows the two roles even if their centers almost meet.
export function wideStrikes(world, lights, z, read, draw) {
  if (!lights || z >= 1.25) return;
  for (const light of lights.values()) {
    const { row, phase, age } = light;
    if (age >= CONTACT_TICKS || row.fang < 0 || (row.target < 0 && !row.link)) continue;
    // Draw once per row, even if both animals are currently lit.
    if (light.role & 1 && lights.get(row.a)?.row === row) continue;
    const a = world.living.get(row.a), b = world.living.get(row.b);
    if (!a || !b) continue;
    const p = read(a).massPoints[row.fang];
    if (!p) continue;
    // Decoding a recorded neighbor reuses the first borrowed shape.
    const { x, y } = p.pos, r = p.radius;
    const shape = read(b);
    const q = row.link ? linkSite(shape,row.link) : shape.massPoints[row.target];
    if (!q) continue;
    const dx = wrapDelta(q.pos.x-x, world.width), dy = wrapDelta(q.pos.y-y, world.height);
    const distance = Math.hypot(dx, dy);
    if (!distance || distance > (row.link ? MAX_TOOTH_REACH : 3)*r + q.radius + 2) continue;
    const angle = Math.atan2(dy,dx);
    const size = Math.max(4.5/z, distance*.5 + Math.max(r, q.radius) + 1/z);
    const alpha = 1 - Math.min(1, phase * LIGHT_TICKS / CONTACT_TICKS) ** 3;
    const cx = x+dx*.5, cy = y+dy*.5;
    draw(cx, cy, size, angle + Math.PI, lightColors[row.paid ? INTAKE : FANG], alpha);
    draw(cx, cy, size, angle, lightColors[row.paid ? LOSS : DEFENSE], alpha);
  }
}
