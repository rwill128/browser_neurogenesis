import { nodeNames, tissueName } from './tissues.mjs';

export const BRANCH_LOSS_RULES = 158;
export const BRANCH_LOSS_TICKS = 240;
export const BRANCH_LOSS_LIMIT = 16;
// Ordinary worlds grow up to 24 cells. Bound the wire cost independently
// of a source's body size and the number still alive at the next sample.
const MAX_CELLS = 64, MAX_LINKS = 256;
const sessions = new WeakMap();
const roles = new Set([...nodeNames,'Thorn']);

function trim(rows, tick) {
  while (rows.length && rows.at(-1).tick <= tick - BRANCH_LOSS_TICKS) rows.pop();
}

// Senescence precedes the grip pass. These are the previous tick's
// uninterrupted contacts. Either body may shed cells this tick, so match
// by physical identity even if a partner has already compacted its slots.
function lostGrips(pass,body,removed,indices) {
  if (!pass) return;
  let count = 0;
  for (const p of removed) if (pass.busy.has(p)) count++;
  if (!count) return;
  const grips = [];
  for (const link of pass.links) {
    const a = link.a === body;
    if (!a && link.b !== body) continue;
    const p = a ? link.p : link.q;
    if (!removed.has(p)) continue;
    const {row} = link;
    grips.push(Object.freeze({
      site:indices.get(p), partner:a ? row.b : row.a,
      role:tissueName(a ? link.q : link.p), age:row.age,
      sent:a ? row.forward : row.backward, received:a ? row.backward : row.forward,
    }));
    if (grips.length === count) break;
  }
  if (grips.length) return Object.freeze(grips);
}

// Observe only real cuts. The scalar is the change in energyLostToShedding,
// including reserve above the post-expiry capacity. It excludes tissue
// energy and can differ from the energy that actually became particles.
export function startBranchLosses(world) {
  const grid = world.state?.spatialGrid;
  if (!(world.rules >= BRANCH_LOSS_RULES) || !grid || sessions.has(world) || grid.observeBranchLoss) return;
  const rows = [];
  function observe(body, removed, expired, energy) {
    const {id, massPoints, springs} = body, tick = world.tick;
    if (massPoints.length > MAX_CELLS || springs.length > MAX_LINKS) return;
    trim(rows,tick);
    const worn = new Set();
    for (const p of removed) {
      if (worn.size === expired) break;
      worn.add(p);
    }
    // Copy before compaction. Even survivors move before the next display
    // frame, and the owner may already be dead when the viewer asks.
    const cells = massPoints.map(p => Object.freeze({
      x:p.pos.x, y:p.pos.y, radius:p.radius, role:tissueName(p),
      loss:worn.has(p) ? 'expired' : removed.has(p) ? 'shed' : 'kept',
    }));
    const indices = new Map(massPoints.map((p,i) => [p,i]));
    const links = springs.map(s => Object.freeze([indices.get(s.p1),indices.get(s.p2)]));
    const grips = lostGrips(world.state.claspPass,body,removed,indices);
    rows.unshift(Object.freeze({id,tick,energy,cells:Object.freeze(cells),links:Object.freeze(links),
      ...(grips && {grips})}));
    if (rows.length > BRANCH_LOSS_LIMIT) rows.pop();
  }
  Object.defineProperty(grid,'observeBranchLoss',{value:observe,configurable:true});
  sessions.set(world,rows);
}

export function snapshotBranchLosses(world) {
  const rows = sessions.get(world);
  if (!rows) return;
  trim(rows,world.tick);
  if (rows.length) return rows.slice();
}

const natural = n => Number.isSafeInteger(n) && n >= 0;
function check(ok) {
  if (!ok) throw Error('Invalid branch loss in display frame.');
}

// A recording can refer to a dead animal. Verify the event against its
// own opening geometry, never against today's cells or re-used slots.
function checkMesh(cells, links, view) {
  check(Array.isArray(cells) && cells.length >= 3 && cells.length <= MAX_CELLS &&
    Array.isArray(links) && links.length >= cells.length - 1 && links.length <= MAX_LINKS);
  const graph = [];
  for (const p of cells) {
    check(p && Object.keys(p).length === 5 && roles.has(p.role) &&
      Number.isFinite(p.radius) && p.radius > 0 && p.radius < Math.min(view.width,view.height) &&
      Number.isFinite(p.x) && p.x >= -view.width && p.x <= 2*view.width &&
      Number.isFinite(p.y) && p.y >= -view.height && p.y <= 2*view.height &&
      ['kept','expired','shed'].includes(p.loss));
    graph.push([]);
  }
  for (const link of links) {
    check(Array.isArray(link) && link.length === 2);
    const [a,b] = link;
    check(natural(a) && natural(b) && a !== b && a < cells.length && b < cells.length);
    graph[a].push(b);
    graph[b].push(a);
  }
  function component(start, skip) {
    const part = new Set([start]);
    for (const i of part) for (const j of graph[i]) if (!skip?.has(j)) part.add(j);
    return part;
  }
  check(component(0).size === cells.length);
  const seen = new Set();
  for (let i=0;i<cells.length;i++) if (cells[i].loss === 'expired') seen.add(i);
  check(seen.size > 0);
  // The solver keeps the largest component, preferring the first on ties.
  let kept, parts = 0;
  for (let i=0;i<cells.length;i++) if (!seen.has(i)) {
    const part = component(i,seen);
    for (const j of part) seen.add(j);
    if (!kept || part.size > kept.size) kept = part;
    parts++;
  }
  check(parts >= 2 && cells.every((p,i) => kept.has(i) === (p.loss === 'kept')));
}

function checkGrips({id,tick,cells,grips}) {
  check(Array.isArray(grips) && grips.length > 0 && grips.length < cells.length);
  const used = new Set();
  for (const g of grips) {
    check(g && Object.keys(g).length === 6 && natural(g.site) && g.site < cells.length &&
      cells[g.site].loss !== 'kept' && !used.has(g.site) &&
      natural(g.partner) && g.partner !== id && roles.has(g.role) &&
      natural(g.age) && g.age > 0 && g.age < tick &&
      Number.isFinite(g.sent) && g.sent >= 0 && Number.isFinite(g.received) && g.received >= 0);
    used.add(g.site);
  }
}

export function readBranchLosses(rows,view) {
  if (rows === undefined) return;
  check(view.rules >= BRANCH_LOSS_RULES && Array.isArray(rows) &&
    rows.length > 0 && rows.length <= BRANCH_LOSS_LIMIT);
  let previous = view.tick;
  const ids = new Set();
  for (const row of rows) {
    check(row && Object.keys(row).length === (row.grips === undefined ? 5 : 6) && natural(row.id) &&
      natural(row.tick) && row.tick > 0 && row.tick <= previous && row.tick > view.tick-BRANCH_LOSS_TICKS &&
      Number.isFinite(row.energy) && row.energy >= 0);
    if (row.tick !== previous) ids.clear();
    check(!ids.has(row.id));
    ids.add(row.id);
    previous = row.tick;
    checkMesh(row.cells,row.links,view);
    if (row.grips !== undefined) checkGrips(row);
  }
  return rows;
}
