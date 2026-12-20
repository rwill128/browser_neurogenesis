// An optional live observation, independent of the exchange log and saves.
// Each of the 60 tick buckets contains only numbers.
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';

const sessions = new WeakMap();
const span = 60;

// Identity follows a surviving point through reindexing. Neither a replacement
// at its old slot nor a copy with its inherited locus can acquire the marker.
function observer(session) {
  const { clock, slots, tags, since } = session;
  let serial = 0;
  function tag(p) {
    let id = tags.get(p);
    if (id === undefined) tags.set(p, id = ++serial);
    return id;
  }
  return (attacker, prey, fang, target, paid) => {
    const tick = clock.deref()?.tick;
    if (!(tick > since)) return;
    const index = tick % span;
    let slot = slots[index];
    if (slot?.tick !== tick) slots[index] = slot = { tick, events: [] };
    slot.events.push(attacker.id, prey.id, paid, tag(fang), tag(target));
  };
}

export function startBiteFlow(world) {
  const grid = world.state?.spatialGrid;
  if (!grid || !(world.rules >= SURFACE_RULES)) return false;
  const current = sessions.get(grid);
  if (current?.clock.deref() === world && grid.observeBiteFlow === current.observe) return true;
  if ('observeBiteFlow' in grid) return false;
  const session = { clock: new WeakRef(world), since: world.tick, slots: new Array(span), tags: new WeakMap() };
  session.observe = observer(session);
  Object.defineProperty(grid, 'observeBiteFlow', { value: session.observe, configurable: true });
  sessions.set(grid, session);
  return true;
}

export function stopBiteFlow(world) {
  const grid = world.state?.spatialGrid, session = sessions.get(grid);
  if (session?.clock.deref() !== world) return;
  if (grid.observeBiteFlow === session.observe) delete grid.observeBiteFlow;
  sessions.delete(grid);
}

function index(body, tags, id) {
  if (!body) return -1;
  const points = body.massPoints;
  for (let i = 0; i < points.length; i++)
    if (!points[i].detached && tags.get(points[i]) === id) return i;
  return -1;
}

// The first tick is excluded. Fold in strike order to preserve the exact
// sum, including multiple fangs in the same step. No rolling subtraction
// or destructive reads when two viewers request the same completed frame.
export function snapshotBiteFlow(world) {
  const grid = world.state?.spatialGrid, session = sessions.get(grid);
  if (session?.clock.deref() !== world || grid.observeBiteFlow !== session.observe) return;
  const { tick, living } = world, { slots, tags } = session;
  const since = Math.max(session.since, tick - span);
  const attackers = new Map(), rows = [];
  for (let t = since + 1; t <= tick; t++) {
    const slot = slots[t % span];
    if (slot?.tick !== t) continue;
    const data = slot.events;
    for (let i = 0; i < data.length; i += 5) {
      const a = data[i], b = data[i + 1], paid = data[i + 2];
      if (!living.has(a) && !living.has(b)) continue;
      let victims = attackers.get(a);
      if (!victims) attackers.set(a, victims = new Map());
      let row = victims.get(b);
      if (!row) {
        row = { a, b, gain: 0, blocked: 0, hits: 0, last: t, paid, fang: -1, target: -1 };
        rows.push(row);
        victims.set(b, row);
      }
      row.gain += paid;
      row.hits++;
      if (paid === 0) row.blocked++;
      row.last = t;
      row.paid = paid;
      row.fang = data[i + 3];
      row.target = data[i + 4];
    }
  }
  if (!rows.length) return;
  for (const row of rows) {
    row.fang = index(living.get(row.a), tags, row.fang);
    row.target = index(living.get(row.b), tags, row.target);
  }
  rows.sort((p, q) => p.a - q.a || p.b - q.b);
  return { since, rows };
}
