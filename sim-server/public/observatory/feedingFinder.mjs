// A recording-only comparison of inherited feeding cells. The recording's
// pedigree, tissue markers and geometry are sufficient. No simulator state is read.
import { wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { findLocus, recordedSources, sameReceipt } from './recordedTissue.mjs';

const GRACE = 35 * 60 + 2; // maximum delay through pollen then seed, as in recordedTissue
const ROLE_LIMIT = 65535; // saturate the *lower bound* on consecutive transmissions
const EATER = 1;
const PREDATOR = 0;
const role = (code) => (code >> 1) & 15;
const slot = (code) => code >>> 5;
const check = (ok) => {
  if (!ok) throw new Error('Inconsistent recording of feeding or ancestry.');
};

// Each path lists (self, first frame), then ONLY ancestors required on every
// compatible physical route. V1 intersects ambiguous routes. V2 has one
// recorded frame parent even if some roles came from the other parent.
// IDs decrease in the direction of ancestry. At their first common ID, the
// remaining suffixes agree, up to truncation. We never retain parent objects.
function common(a, b) {
  let i = 0,
    j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) return [i, j];
    if (a[i] > b[j]) i += 2;
    else j += 2;
  }
}

function birth(row, frame, known, depth) {
  const { id, parent, donor, cells, alleles } = row;
  // For each marker, store (number of path entries reached unchanged,
  // minimum unbroken births of this role including ambiguous crosses).
  const history = new Uint16Array(cells.length);
  const rec = { id, parent, donor, cells, alleles, path: [id, frame], history, old: null, last: 0, until: null };
  if (parent === -1) return rec;
  const { frames: sources, alternate } = recordedSources(row, known);
  if (!alleles && sources.some((p) => !p)) return rec;
  const [a, b] = sources;
  const match = !a ? null : b ? common(a.path, b.path) : [0, 0];
  if (match) {
    const [x, y] = match;
    const length = Math.min(depth * 2, a.path.length - x, b ? b.path.length - y : Infinity);
    rec.path = new Array(length + 2);
    rec.path[0] = id;
    rec.path[1] = frame;
    for (let k = 0; k < length; k++) rec.path[k + 2] = a.path[x + k];
  }
  let next = 0;
  for (let i = 0; i < cells.length; i += 2) {
    // An imported allele may extend the other parent's role run. It
    // cannot witness an unchanged role along the physical frame path.
    if (alleles?.imports[next] === i / 2) {
      next++;
      const j = alternate ? findLocus(alternate.cells, cells[i], cells[i + 1]) : -1;
      if (j >= 0 && alternate.cells[j + 1] >> 1 === cells[i + 1] >> 1)
        history[i + 1] = Math.min(ROLE_LIMIT, 1 + alternate.history[j + 1]);
      continue;
    }
    if (!a) continue;
    let through = rec.path.length / 2 - 1,
      run = ROLE_LIMIT;
    for (let s = 0; s < sources.length; s++) {
      const p = sources[s],
        j = findLocus(p.cells, cells[i], cells[i + 1]);
      if (j < 0 || p.cells[j + 1] >> 1 !== cells[i + 1] >> 1) {
        through = run = 0;
        break;
      }
      run = Math.min(run, 1 + p.history[j + 1]);
      // To certify the shared suffix we must first traverse every route
      // from the candidate parent to the beginning of that suffix.
      if (through) through = Math.max(0, Math.min(through, 1 + p.history[j] - match[s] / 2));
    }
    history[i] = through;
    history[i + 1] = run;
  }
  return rec;
}

function witness(a, b, origin) {
  const match = common(a.path, b.path);
  if (!match) return;
  const [x, y] = match;
  if (!x || !y || a.path[x] < origin) return; // two descendants, not the ancestor itself
  for (let i = 0; i < a.cells.length; i += 2) {
    const code = a.cells[i + 1];
    if (!(code & 1) || a.history[i] < x / 2) continue;
    const j = findLocus(b.cells, a.cells[i], code);
    if (j >= 0 && code === b.cells[j + 1] && b.history[j] >= y / 2) {
      return {
        ancestor: a.path[x],
        ancestorFrame: a.path[x + 1],
        shared: [a.cells[i], slot(code)],
        role: role(code),
      };
    }
  }
}

function collect(rec, row, elapsed, minBirths, into) {
  const old = rec.old;
  check(old.age + elapsed === row.age && row.growth >= old.growth);
  const light = row.light - old.light,
    food = row.food - old.food,
    prey = row.prey - old.prey;
  check(light >= 0 && food >= 0 && prey >= 0 && Number.isFinite(light + food + prey));
  // Growth events are cumulative. With no new construction and a constant
  // live point count, the same cells were present during the interval.
  // No assumption about birth size, past damage, or earlier growth.
  if (old.count !== row.count || old.growth !== row.growth || !(food || prey)) return;
  const gross = light + food + prey;
  for (let j = 0; j < row.cells.length; j += 2) {
    const code = row.cells[j + 1],
      type = role(code),
      run = rec.history[j + 1];
    if (type > EATER || run < minBirths || !(code & old.cells[j + 1] & 1)) continue;
    if (type === EATER && (!food || row.ambiguousFood || old.ambiguousFood || row.eaters !== 1 || old.eaters !== 1)) continue;
    if (type === PREDATOR && (!prey || row.predators !== 1 || old.predators !== 1)) continue;
    into[type].push({
      rec,
      old,
      row,
      origin: row.cells[j],
      slot: slot(code),
      run,
      light,
      food,
      prey,
      foodShare: food / gross,
      preyShare: prey / gross,
    });
  }
}

const pose = (p) => [p.x, p.y, p.region + 1];
function compact({ row, old, run, light, food, prey }) {
  return {
    id: row.id,
    age: old.age,
    from: pose(old),
    to: pose(row),
    roleBirths: run,
    gains: [light, food, prey],
  };
}
function order(a, b) {
  return (
    b.score - a.score ||
    b.persistence - a.persistence ||
    a.separation - b.separation ||
    a.eater.id - b.eater.id ||
    a.predator.id - b.predator.id ||
    a.end - b.end
  );
}
const sameLocus = (a, b) => a.feeding[0] === b.feeding[0] && a.feeding[1] === b.feeding[1];

// One best contrast per locus at each duration scale (0, 1, 2–3, 4–7, ...).
// No more than 18 * limit compact cases survive, independent of run length.
function offer(bands, longest, item, limit) {
  // Keep duration extremes as well, even when a stronger but younger case
  // won the same band. They are used only if fewer than limit loci exist.
  if (longest.length < limit) {
    const i = longest.findIndex((p) => sameLocus(p, item));
    if (i < 0) longest.push(item);
    else if (byDuration(item, longest[i]) < 0) longest[i] = item;
  }
  const band = 32 - Math.clz32(item.persistence);
  const list = (bands[band] ??= []);
  if (list.length === limit && order(item, list.at(-1)) >= 0) return;
  const i = list.findIndex((q) => sameLocus(item, q));
  if (i >= 0) {
    if (order(item, list[i]) >= 0) return;
    list.splice(i, 1);
  }
  list.push(item);
  list.sort(order);
  if (list.length > limit) list.pop();
}

function byDuration(a, b) {
  return b.persistence - a.persistence || order(a, b);
}

function selection(bands, longest, limit) {
  const choices = bands.flat().sort(order);
  const examples = [];
  // Cycle through increasing minimum durations. Prefer a new locus before
  // considering a second pair at any one locus.
  let previous = -1;
  while (previous !== examples.length && examples.length < limit) {
    previous = examples.length;
    for (let i = 0; i < bands.length && examples.length < limit; i++) {
      if (!bands[i]) continue;
      const floor = i ? 2 ** (i - 1) : 0;
      const next = choices.find((q) => q.persistence >= floor && !examples.some((p) => sameLocus(p, q)));
      if (next) examples.push(next);
    }
  }
  // If all loci fit, a further case should demonstrate a real tradeoff.
  // Avoid repeating either individual, and keep at most three per locus.
  if (examples.length < limit) {
    const all = [...new Set([...choices, ...longest])];
    const alternatives = all
      .filter(
        (q) =>
          !all.some(
            (p) => sameLocus(p, q) && p.score >= q.score && p.persistence >= q.persistence && order(p, q) < 0,
          ),
      )
      .sort(byDuration);
    for (const q of alternatives) {
      if (examples.length >= limit) break;
      const same = examples.filter((p) => sameLocus(p, q));
      if (same.length >= 3 || same.some((p) => p.eater.id === q.eater.id || p.predator.id === q.predator.id))
        continue;
      examples.push(q);
    }
  }
  return examples;
}

function* compare([predators, eaters], start, end, frame, radius, visit, period) {
  // Equal bins of at least one radius avoid a short final bin hiding
  // neighbors around the seam. Scan each bin only once in small worlds.
  const bins = span => Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(span / radius)));
  const cols = period ? bins(period.width) : Infinity;
  const rows = period ? bins(period.height) : Infinity;
  const distance = (a, b) => period
    ? Math.hypot(wrapDelta(a.x - b.x, period.width), wrapDelta(a.y - b.y, period.height))
    : Math.hypot(a.x - b.x, a.y - b.y);
  const grid = new Map();
  const key = (p, x, y) => p.origin + '/' + p.slot + '/' + x + '/' + y;
  const cell = (x, span, n) => Math.min(n - 1, Math.floor(wrap(x, span) / (span / n)));
  const cellX = period ? x => cell(x, period.width, cols) : x => Math.floor(x / radius);
  const cellY = period ? y => cell(y, period.height, rows) : cellX;
  let work = 0;
  for (const e of eaters) {
    const bucket = key(e, cellX(e.row.x), cellY(e.row.y));
    if (!grid.has(bucket)) grid.set(bucket, []);
    grid.get(bucket).push(e);
    if (++work % 1024 === 0) yield;
  }
  for (const p of predators) {
    if (++work % 1024 === 0) yield;
    const x = cellX(p.row.x),
      y = cellY(p.row.y);
    for (let dx = cols === 1 ? 0 : -1; dx <= (cols <= 2 ? 0 : 1); dx++)
      for (let dy = rows === 1 ? 0 : -1; dy <= (rows <= 2 ? 0 : 1); dy++) {
        const candidates = grid.get(period ? key(p, wrap(x + dx, cols), wrap(y + dy, rows)) : key(p, x + dx, y + dy));
        if (!candidates) continue;
        for (const e of candidates) {
          if (++work % 256 === 0) yield;
          const separation = Math.max(distance(e.row, p.row), distance(e.old, p.old));
          if (separation > radius) continue;
          // Both directions must differ. A greater food share on the eater
          // side and a greater live-prey share on the predator side.
          const score = Math.min(e.foodShare - p.foodShare, p.preyShare - e.preyShare);
          if (!(score > 0)) continue;
          const proof = witness(e.rec, p.rec, e.origin);
          if (!proof) continue;
          visit({
            start,
            end,
            frame,
            score,
            persistence: Math.min(e.run, p.run),
            separation,
            ...proof,
            feeding: [e.origin, e.slot],
            eater: compact(e),
            predator: compact(p),
          });
        }
      }
  }
}

// Synchronous frames are useful for offline checks. The file reader below
// also yields during crowded frames so a user can cancel an ongoing search.
export function feedingFinder({ radius = 100, limit = 12, depth = 32, minBirths = 1, onMatch, period } = {}) {
  check(Number.isFinite(radius) && radius > 0 && Number.isInteger(limit) && limit > 0 && limit <= 100);
  check(Number.isInteger(depth) && depth > 0 && depth <= 256);
  check(Number.isInteger(minBirths) && minBirths >= 0 && minBirths <= ROLE_LIMIT);
  const known = new Map(),
    bands = [],
    longest = [];
  let tick = -1,
    frame = -1,
    found = 0;
  function visit(item) {
    found++;
    offer(bands, longest, item, limit);
    onMatch?.(item);
  }
  function* steps(end, rows, measure = true, span = period) {
    check(Number.isSafeInteger(end) && end > tick);
    if (rows.length && !rows[0].cells) throw new Error('This recording lacks tissue markers.');
    const into = [[], []];
    frame++;
    let prev = -1,
      work = 0;
    // New parents and offspring may first appear in the same unsorted frame.
    for (const p of rows.slice().sort((a, b) => a.id - b.id)) {
      if (++work % 512 === 0) yield;
      check(p.id > prev && p.parent < p.id && p.donor < p.id && Array.isArray(p.cells));
      check(p.donor === -1 || (p.parent >= 0 && p.parent !== p.donor));
      prev = p.id;
      let rec = known.get(p.id);
      if (!rec) {
        rec = birth(p, frame, known, depth);
        known.set(p.id, rec);
      } else {
        check(
          rec.old && rec.parent === p.parent && rec.donor === p.donor && rec.cells.length === p.cells.length &&
            sameReceipt(rec.alleles, p.alleles),
        );
        for (let j = 0; j < p.cells.length; j += 2)
          check(rec.cells[j] === p.cells[j] && rec.cells[j + 1] >> 1 === p.cells[j + 1] >> 1);
        if (measure) collect(rec, p, end - tick, minBirths, into);
      }
      rec.old = p;
      rec.cells = p.cells;
      rec.last = end;
    }
    yield* compare(into, tick, end, frame, radius, visit, span);
    // As in the tissue tracer, start the clock at first observed absence.
    // Process any delayed births first, even with widely spaced samples.
    for (const [id, rec] of known) {
      if (++work % 4096 === 0) yield;
      if (rec.last === end) continue;
      rec.old = null;
      rec.until ??= end + GRACE;
      if (end >= rec.until) known.delete(id);
    }
    tick = end;
  }
  function result() {
    return { found, examples: selection(bands, longest, limit) };
  }
  return {
    steps,
    result,
    sample(end, rows, measure) {
      for (const _ of steps(end, rows, measure)) {
        /* finish one frame */
      }
      return result();
    },
    get size() {
      return known.size;
    },
  };
}

export async function findFeeding(source, options, signal, progress) {
  const finder = feedingFinder(options);
  const total = source.ticks.length;
  let deadline = performance.now() + 12;
  for (let i = 0; i < total; i++) {
    signal?.throwIfAborted();
    const rows = await source.parents(i, signal, true);
    signal?.throwIfAborted();
    for (const _ of finder.steps(source.ticks[i], rows, true, source.period)) {
      signal?.throwIfAborted();
      if (performance.now() >= deadline) {
        if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
        else await new Promise((resolve) => setTimeout(resolve, 0));
        signal?.throwIfAborted();
        deadline = performance.now() + 12;
      }
    }
    signal?.throwIfAborted();
    progress?.(i + 1, total);
  }
  signal?.throwIfAborted();
  return finder.result();
}
