// The viewer keeps a small contact log. No IDs are reserved, no state
// enters an organism or a save, and batch runs need no extra grid search.
import { motorKeys, motorNoise } from '../full-sim/js/engine/motorNoise.mjs';
import { sigmoid } from '../full-sim/js/utils.js';
import { coreMean, receivedMean } from './responses.mjs';

const limit = 8;
const histories = new WeakMap();

function originalReach(body, point, seed) {
  const nd = body.brain?.brainNode?.neuronData,
    s = nd?.temporal;
  if (
    !nd?.pendingState ||
    !nd.temporalUpdates ||
    !s?.weights.length ||
    s.received === undefined ||
    !Number.isFinite(point.predatorRadiusGene)
  )
    return;
  const outputs = nd.policyLayout.outputs,
    key = point.policyOrigin + '/0/PREDATOR/0';
  for (const a of nd.currentFrameActionDetails) {
    if (outputs[a.outputIndex] !== key) continue;
    const mean = receivedMean(s, a, coreMean(nd, a));
    if (mean === a.mean || sigmoid(a.sampledAction) !== point.currentExertionLevel) return;
    // Recreate the same keyed draw in engine order. No new random samples.
    const z = motorNoise(seed, body.id, body.absoluteAgeTicks, motorKeys(outputs)[a.outputIndex >>> 1]);
    if (a.mean + z * a.stdDev !== a.sampledAction) return;
    return (
      Math.max(0, point.radius) *
      body._sanitizePredatorRadiusGene(point.predatorRadiusGene) *
      sigmoid(mean + z * a.stdDev)
    );
  }
}

// Restrict the question to none versus at least one. An eligible target
// inside BOTH radii decides this immediately, even if a different animal
// would be reached by only one. Use the physics stencil and frozen positions.
export function closestSwitch(body, p, actual, received, gx, gy, cols, rows) {
  const grid = body.spatialGrid,
    split = grid.pointCounts,
    bounds = grid.contactBounds;
  if (!split) return;
  const { x, y } = p.pos,
    hi = Math.max(actual, received),
    lo = Math.min(actual, received) ** 2;
  let best = hi * hi,
    hit;
  for (let yy = Math.max(0, gy - 1); yy <= Math.min(rows - 1, gy + 1); yy++) {
    for (let xx = Math.max(0, gx - 1); xx <= Math.min(cols - 1, gx + 1); xx++) {
      const cell = yy * cols + xx,
        n = split[cell],
        k = 5 * cell;
      if (!n) continue;
      if (
        bounds &&
        (bounds[k] - x > hi || x - bounds[k + 1] > hi || bounds[k + 2] - y > hi || y - bounds[k + 3] > hi)
      )
        continue;
      const bucket = grid[cell];
      if (bucket[0].bodyRef === body && bucket[n - 1].bodyRef === body) continue;
      for (let j = 0; j < n; j++) {
        const item = bucket[j];
        if (item.bodyRef === body) continue;
        const q = item.pointRef,
          pos = bounds ? item : q.pos,
          dx = x - pos.x,
          dy = y - pos.y,
          d2 = dx * dx + dy * dy;
        if (d2 >= best || q.detached || q.isFixed || !(item.bodyRef.creatureEnergy > 0)) continue;
        if (d2 < lo) return;
        best = d2;
        hit = item;
      }
    }
  }
  return hit;
}

// A small drawing of the actual pair, relative to the fang. Override the
// marked endpoint with its indexed position, even if the prey moved first.
function pose(b, center, point, at) {
  const cells = b.massPoints.map((p) => {
    const pos = p === point ? at : p.pos;
    return [pos.x - center.x, pos.y - center.y, p.radius, p.nodeType];
  });
  const links = [];
  for (const spring of b.springs) {
    const a = b.massPoints.indexOf(spring.p1),
      b2 = b.massPoints.indexOf(spring.p2);
    if (a >= 0 && b2 >= 0) links.push([a, b2]);
  }
  return { cells, links };
}

function observer(world, log) {
  return function (body, p, fang, actual, gx, gy, cols, rows) {
    const received = originalReach(body, p, world.seed);
    if (received === undefined || received === actual) return;
    const item = closestSwitch(body, p, actual, received, gx, gy, cols, rows);
    if (!item) return;
    const other = item.bodyRef,
      target = other.massPoints.indexOf(item.pointRef);
    if (target < 0) return;
    const pos = body.spatialGrid.contactBounds ? item : item.pointRef.pos;
    const before = body.creatureEnergy,
      gross = body.energyGainedFromPredation;
    // Complete the observation after transfers and before self-damage. The
    // totals refer to all prey reached by this fang in this one contact pass.
    return () => {
      const taken = body.energyGainedFromPredation - gross,
        stored = body.creatureEnergy - before;
      const hit = body.preyPredatedThisTick.has(fang + ':' + other.id);
      if (hit !== actual > received || hit !== taken > 0) return;
      const front = pose(body, p.pos),
        back = pose(other, p.pos, item.pointRef, pos);
      const event = {
        tick: world.tick,
        id: body.id,
        prey: other.id,
        fang,
        target,
        actual,
        received,
        taken,
        stored,
        front,
        back,
      };
      if (!validBite(event, world.tick)) return;
      if (log.length === limit) log.shift();
      log.push(event);
    };
  };
}

// Start observing when the first display frame is requested. An old save
// opened as a recording cannot reconstruct interactions between samples.
export function snapshotBites(world) {
  const grid = world.state?.spatialGrid;
  if (!(world.rules >= 45) || world.rules >= 61 || !grid) return;
  let log = histories.get(grid);
  if (!log) {
    log = [];
    Object.defineProperty(grid, 'observeBite', { value: observer(world, log), configurable: true });
    histories.set(grid, log);
  }
  return log.slice();
}

const integer = (n) => Number.isSafeInteger(n) && n >= 0;
const length = (n) => Number.isFinite(n) && n >= 0 && n <= 10000;
const pair = (a, n) => Array.isArray(a) && a.length === n;
function validPose(shape, i) {
  const cells = shape?.cells,
    links = shape?.links;
  return (
    Array.isArray(cells) &&
    cells.length <= 64 &&
    integer(i) &&
    i < cells.length &&
    cells.every(
      (p) =>
        pair(p, 4) &&
        Number.isFinite(p[0]) &&
        Number.isFinite(p[1]) &&
        Math.abs(p[0]) <= 1e6 &&
        Math.abs(p[1]) <= 1e6 &&
        length(p[2]) &&
        integer(p[3]) &&
        p[3] < 10,
    ) &&
    Array.isArray(links) &&
    links.length <= 512 &&
    links.every((e) => pair(e, 2) && e.every((j) => integer(j) && j < cells.length))
  );
}
function validBite(v, tick) {
  if (
    !integer(v?.tick) ||
    v.tick > tick ||
    !integer(v.id) ||
    !integer(v.prey) ||
    v.id === v.prey ||
    !validPose(v.front, v.fang) ||
    !validPose(v.back, v.target) ||
    !length(v.actual) ||
    !length(v.received) ||
    !length(v.taken) ||
    !length(v.stored) ||
    v.stored > v.taken + 1e-8
  )
    return false;
  const p = v.front.cells[v.fang],
    q = v.back.cells[v.target],
    square = q[0] * q[0] + q[1] * q[1];
  const hit = square < v.actual * v.actual,
    before = square < v.received * v.received;
  return p[0] === 0 && p[1] === 0 && p[3] === 0 && hit !== before && hit === v.taken > 0;
}
export function validBites(events, tick) {
  return (
    Array.isArray(events) &&
    events.length <= limit &&
    events.every((v, i) => validBite(v, tick) && (!i || events[i - 1].tick <= v.tick))
  );
}
