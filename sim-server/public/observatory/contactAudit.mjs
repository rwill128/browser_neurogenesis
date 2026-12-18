import { visitSweeps } from '../full-sim/js/engine/bodyPairs.mjs';
import { crossed } from '../full-sim/js/engine/meshClearance.mjs';

// Read complete poses independently of the impact shortlist. A rock,
// wall or newly admitted body can cause a crossing after that pass.
// Do not retain any tissue, add anything to a world or advance its RNG.
function enclose(boxes, i, body) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const {
    pos: { x, y },
    radius,
  } of body.massPoints) {
    l = Math.min(l, x - radius);
    r = Math.max(r, x + radius);
    t = Math.min(t, y - radius);
    b = Math.max(b, y + radius);
  }
  boxes[i] = l;
  boxes[i + 1] = r;
  boxes[i + 2] = t;
  boxes[i + 3] = b;
}

// Strict intersection excludes parallel links, shared tips and glancing
// touches. Report a real intersection in world coordinates for inspection.
function intersection(p, q, u, v) {
  const dx = q.x - p.x,
    dy = q.y - p.y;
  const sx = v.x - u.x,
    sy = v.y - u.y;
  const t = ((u.x - p.x) * sy - (u.y - p.y) * sx) / (dx * sy - dy * sx);
  return { x: p.x + t * dx, y: p.y + t * dy };
}

export function contactAudit(world) {
  const work = {};
  let boxes = new Float64Array(0),
    previous = new Map(),
    current = new Map();
  let initial, last;
  let initialPairs = 0,
    initialPairTicks = 0,
    onsets = 0,
    pairTicks = 0,
    linkTicks = 0;
  let overlaps = 0,
    deepOverlaps = 0,
    bodyTicks = 0,
    longest = null,
    deepest = null;
  return function sample() {
    const { tick, population, width, height } = world;
    if (last !== undefined && tick !== last + 1)
      throw new Error('Contact audit requires consecutive completed ticks.');
    const baseline = last === undefined;
    if (baseline) initial = tick;
    last = tick;
    const count = population.length;
    if (boxes.length < 4 * count) boxes = new Float64Array(5 * count);
    for (let i = 0; i < count; i++) enclose(boxes, 4 * i, population[i]);
    current.clear();
    const examples = [];
    let started = 0;
    if (!baseline) bodyTicks += count;
    visitSweeps(boxes, count, width, height, work, (i, j) => {
      let a = population[i],
        b = population[j];
      if (a.id > b.id) [a, b] = [b, a];
      if (!baseline) {
        for (let m = 0; m < a.massPoints.length; m++) {
          const p = a.massPoints[m];
          for (let n = 0; n < b.massPoints.length; n++) {
            const q = b.massPoints[n];
            const d2 = (p.pos.x - q.pos.x) ** 2 + (p.pos.y - q.pos.y) ** 2;
            const r = p.radius + q.radius;
            if (d2 >= r * r) continue;
            overlaps++;
            if (4 * d2 < r * r) deepOverlaps++;
            const depth = 1 - Math.sqrt(d2) / r;
            if (!deepest || depth > deepest.depth)
              deepest = { tick, ids: [a.id, b.id], cells: [m, n], depth };
          }
        }
      }
      let links = 0,
        first;
      for (const s of a.springs) {
        const p = s.p1.pos,
          q = s.p2.pos;
        for (const t of b.springs) {
          const u = t.p1.pos,
            v = t.p2.pos;
          if (!crossed(p.x, p.y, q.x, q.y, u.x, u.y, v.x, v.y)) continue;
          if (!links) first = intersection(p, q, u, v);
          links++;
        }
      }
      if (!links) return;
      const key = a.id + '/' + b.id;
      let since = previous.get(key);
      if (since === undefined) {
        since = tick;
        started++;
        if (examples.length < 8) examples.push({ ids: [a.id, b.id], links, ...first });
      }
      current.set(key, since);
      if (baseline) return;
      linkTicks += links;
      pairTicks++;
      if (since === initial) initialPairTicks++;
      else if (!longest || tick - since + 1 > longest.ticks)
        longest = { ids: [a.id, b.id], from: since, through: tick, ticks: tick - since + 1 };
    });
    const ended = previous.size + started - current.size;
    // Keep reports bounded even when opening an older, highly tangled save.
    const exits = [];
    if (ended)
      for (const [key, from] of previous) {
        if (current.has(key)) continue;
        exits.push({ ids: key.split('/').map(Number), from, through: tick - 1, initial: from === initial });
        if (exits.length === 8) break;
      }
    if (baseline) initialPairs = started;
    else onsets += started;
    [current, previous] = [previous, current];
    return {
      totals: {
        from: initial,
        steps: tick - initial,
        bodyTicks,
        initialPairs,
        initialPairTicks,
        onsets,
        activePairs: previous.size,
        pairTicks,
        linkTicks,
        overlaps,
        deepOverlaps,
        longest,
        deepest,
      },
      change: started || ended ? { baseline, started, ended, examples, exits } : null,
    };
  };
}
