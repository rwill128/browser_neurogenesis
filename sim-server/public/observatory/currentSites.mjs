import { wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';

const ring = Array.from({ length: 8 }, (_, k) => {
  const a = Math.PI * k / 4;
  return [Math.cos(a), Math.sin(a)];
});
const directions = Array.from({ length: 32 }, (_, k) => {
  const a = Math.PI * k / 16;
  return [Math.cos(a), Math.sin(a)];
});

// Only when asked. Require turning in the same sense on every side.
// A shear layer, radial inflow or single fast jet is insufficient evidence.
export function eddies({ side, dx, dy, flow, x, y }) {
  const found = [];
  for (const radius of [1, 2, 3]) {
    if (2 * radius >= side) continue;
    const offsets = ring.map(([u, v]) => {
      const i = Math.round(radius * u), j = Math.round(radius * v);
      const length = Math.hypot(i * dx, j * dy);
      return [i, j, -j * dy / length, i * dx / length];
    });
    for (let row = 0; row < side; ++row) {
      for (let col = 0; col < side; ++col) {
        let turning = 0, strength = 0;
        for (const [i, j, tx, ty] of offsets) {
          const code = flow(wrap(col+i, side), wrap(row+j, side));
          if (!code) continue;
          const [u,v] = directions[code & 31];
          const tangent = tx*u + ty*v;
          if (Math.abs(tangent) < .4) continue;
          turning += Math.sign(tangent);
          strength += Math.abs(tangent) * (code >> 5);
        }
        if (Math.abs(turning) >= 7) found.push({ x: x(col), y: y(row), score: strength });
      }
    }
  }
  return found;
}

// Use the speed map shown in the viewer. Compare a small patch just
// outside a fixed rock to eight samples farther out. Ignore solid centers.
export function shelters({ width, height, rocks, fluid: { size }, textures }) {
  const field = textures?.field;
  if (!field) return [];
  const speed = (x,y) => {
    const col = Math.floor(wrap(x,width) * size / width);
    const row = Math.floor(wrap(y,height) * size / height);
    return field[4*(row*size + col) + 3];
  };
  const found = [];
  for (const r of rocks) if (r.fixed) {
    for (const [u,v] of ring) {
      const x = wrap(r.x + (r.radius + 19)*u, width);
      const y = wrap(r.y + (r.radius + 19)*v, height);
      let near = 0, far = 0, faster = 0;
      for (const [a,b] of ring) near += speed(x+10*a, y+10*b);
      near /= ring.length;
      for (const [a,b] of ring) {
        const s = speed(x+72*a, y+72*b);
        far += s;
        if (s > 2*near) faster++;
      }
      far /= ring.length;
      if (faster >= 5 && far > 2*near && far >= 6)
        found.push({ x, y, score: far - 2*near });
    }
  }
  return found;
}

// Don't land inside a rock, or visit several samples of the same feature.
// The bounded history stores positions only. Recheck the flow on each click.
export function nextCurrentSite(world, candidates, history) {
  const distance = (a,b) => Math.hypot(wrapDelta(a.x-b.x, world.width), wrapDelta(a.y-b.y, world.height));
  // Prefer a spot with life to watch. Bin once per click even in a large
  // recording. This never feeds back into steering or the water solver.
  const nx = Math.max(1, Math.floor(world.width / 100));
  const ny = Math.max(1, Math.floor(world.height / 100));
  const col = p => Math.floor(p.x * nx / world.width);
  const row = p => Math.floor(p.y * ny / world.height);
  const tile = (x,y) => wrap(x,nx) + nx*wrap(y,ny);
  const bins = new Map();
  function add(p, rock) {
    const key = tile(col(p), row(p));
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push({ x: p.x, y: p.y, rock });
  }
  for (const r of world.rocks) add(r, r.radius);
  for (const b of world.population) add(b.getAveragePosition(), 0);
  let best, priority = -1;
  for (const p of candidates) {
    let occupied = false, blocked = false;
    for (let j = -1; j <= 1; ++j) for (let i = -1; i <= 1; ++i) {
      const bin = bins.get(tile(col(p)+i, row(p)+j));
      if (!bin) continue;
      for (const q of bin) {
        const d = distance(p,q);
        if (q.rock && d < q.rock+12) blocked = true;
        if (!q.rock && d < 100) occupied = true;
      }
    }
    if (blocked) continue;
    const seen = history.some(h => distance(h,p) < 150);
    const rank = (seen ? 0 : 2) + Number(occupied);
    if (rank > priority || (rank === priority && p.score > best.score)) {
      best = p;
      priority = rank;
    }
  }
  if (best) {
    if (priority < 2) history.length = 0;
    history.push(best);
    if (history.length > 15) history.shift();
  }
  return best;
}
