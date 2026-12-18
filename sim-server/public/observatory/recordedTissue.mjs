// Observation only. Each row corresponds to one entry of recordedParents in
// population order. Count followed by pairs (source body, slot*32 + role*2 +
// presence), all unsigned base-128 integers. Never pack an ID into a bit field.
// All inherited physical cells have persistent origin tags since rules 24.
// Newly grown sites have their own identities and are outside this assay.
const LIMIT = 512;
const locus = /^locus\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/;
const check = (ok) => {
  if (!ok) throw new Error('Invalid recording of inherited tissue.');
};
const integer = (x) => Number.isSafeInteger(x) && x >= 0;
const slot = (code) => code >>> 5;

export function extractTissue(population) {
  let capacity = 0;
  for (const b of population) {
    check(integer(b.id) && b.blueprintPoints.length <= LIMIT);
    capacity += 2 + 10 * b.blueprintPoints.length;
  }
  const bytes = new Uint8Array(capacity);
  let pos = 0;
  function write(n) {
    while (n >= 128) {
      bytes[pos++] = 128 + (n % 128);
      n = Math.floor(n / 128);
    }
    bytes[pos++] = n;
  }
  for (const b of population) {
    write(b.blueprintPoints.length);
    const seen = new Set();
    for (const p of b.blueprintPoints) {
      const match = locus.exec(p.policyLocus);
      check(match && !seen.has(p.policyLocus));
      seen.add(p.policyLocus);
      const origin = Number(match[1]),
        index = Number(match[2]);
      check(integer(origin) && origin <= b.id && index < LIMIT && integer(p.nodeType) && p.nodeType <= 9);
      const present = b.massPoints.some((q) => q.policyOrigin === p.policyLocus && q.nodeType === p.nodeType);
      write(origin);
      write(index * 32 + p.nodeType * 2 + Number(present));
    }
  }
  return bytes.slice(0, pos);
}

// Decode before sorting rows. Keep small independent arrays so a single
// deceased pollen donor cannot keep its entire display packet in memory.
export function attachTissue(rows, data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let offset = 0;
  function read() {
    let n = 0;
    for (let factor = 1; factor <= 2 ** 49; factor *= 128) {
      check(offset < bytes.length);
      const v = bytes[offset++];
      n += factor * (v & 127);
      if (v < 128) {
        check(integer(n) && (factor === 1 || v !== 0));
        return n;
      }
    }
    check(false);
  }
  for (const row of rows) {
    const size = read();
    check(size <= LIMIT && offset + size * 2 <= bytes.length);
    const cells = [];
    for (let j = 0; j < size; j++) {
      const origin = read(),
        code = read();
      check(origin <= row.id && code < LIMIT * 32 && (code & 31) < 20 && find(cells, origin, code) === -1);
      cells.push(origin, code);
    }
    row.cells = cells;
  }
  check(offset === bytes.length);
  return rows;
}

function find(cells, origin, code) {
  for (let j = 0; j < cells.length; j += 2) {
    if (cells[j] === origin && slot(cells[j + 1]) === slot(code)) return j;
  }
  return -1;
}

// A cross chooses ONE complete graph before mutation. Birth can change
// tissue type without changing the locus, so exclude a supplier only by
// missing locus, never by type. A new cell's name starts with its own ID.
// An unseen parent's complete blueprint is unknown and remains possible.
function possible(parent, id, cells) {
  if (!parent) return true;
  for (let j = 0; j < cells.length; j += 2)
    if (cells[j] !== id && find(parent.cells, cells[j], cells[j + 1]) < 0) return false;
  return true;
}

function transmitted(parents, cells) {
  // A marker survives only if the same original cell and role are proved
  // through every possible source. It may no longer be physically present.
  if (!parents.length || parents.some((p) => !p?.marks)) return;
  let marks;
  for (let j = 0; j < cells.length; j += 2) {
    const kept = parents.every((p) => {
      const k = find(p.cells, cells[j], cells[j + 1]);
      return k >= 0 && p.marks[k / 2] && p.cells[k + 1] >> 1 === cells[j + 1] >> 1;
    });
    if (kept) (marks ??= new Uint8Array(cells.length / 2))[j / 2] = 1;
  }
  return marks;
}

// A released grain survives at most 10 seconds and a seed another 25 at
// 60 steps per second. Start conservatively at the first observed absence.
// Sweep AFTER processing a new sample, even with arbitrarily wide gaps.
// If adapting to another ecology, update this bound or retain live gametes.
const grace = 35 * 60 + 2;

export function createTissueTrace(origin) {
  check(integer(origin));
  const known = new Map();
  let last = -1,
    found = false;
  function sample(tick, rows, visit) {
    check(integer(tick) && tick > last);
    let living = 0,
      present = 0,
      ambiguous = 0;
    let prev = -1;
    for (const row of rows.slice().sort((a, b) => a.id - b.id)) {
      const { id, parent, donor, cells } = row;
      check(integer(id) && id > prev && Array.isArray(cells));
      check([parent, donor].every((p) => p === -1 || (integer(p) && p < id)));
      check(donor === -1 || (parent >= 0 && donor !== parent));
      prev = id;
      let rec = known.get(id);
      if (rec) {
        check(rec.seen === last && rec.parent === parent && rec.donor === donor);
        check(rec.cells.length === cells.length);
        for (let j = 0; j < cells.length; j += 2)
          check(rec.cells[j] === cells[j] && rec.cells[j + 1] >> 1 === cells[j + 1] >> 1);
      } else {
        rec = { parent, donor, cells, depth: 0, both: false };
        known.set(id, rec);
        if (id === origin) {
          check(!found);
          found = true;
          rec.marks = new Uint8Array(cells.length / 2).fill(1);
        } else if (found && id > origin && parent >= 0) {
          const a = known.get(parent),
            b = known.get(donor);
          const options = [];
          if (possible(a, id, cells)) options.push(a);
          if (donor >= 0 && possible(b, id, cells)) options.push(b);
          check(options.length);
          rec.marks = transmitted(options, cells);
          if (rec.marks) {
            rec.depth = 1 + Math.min(...options.map((p) => p.depth));
            rec.both = options.length === 2;
          }
        }
      }
      rec.seen = tick;
      if (!rec.marks || id === origin) continue;
      let plan = 0,
        body = 0;
      for (let j = 0; j < rec.marks.length; j++) {
        if (!rec.marks[j]) continue;
        const code = cells[2 * j + 1];
        const role = 1 << ((code >> 1) & 15);
        plan |= role;
        if (code & 1) body |= role;
      }
      const visible = body !== 0;
      living++;
      if (visible) present++;
      if (rec.both) ambiguous++;
      visit?.(row, { present: visible, plan, body, depth: rec.depth, both: rec.both });
    }
    for (const [id, rec] of known) {
      if (rec.seen === tick) continue;
      rec.until ??= tick + grace;
      if (tick >= rec.until) known.delete(id);
    }
    last = tick;
    return { tick, living, present, ambiguous };
  }
  return {
    sample,
    get found() {
      return found;
    },
    get size() {
      return known.size;
    },
  };
}
