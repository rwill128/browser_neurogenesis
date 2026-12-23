import { TRACTS, validSource } from './alleleSource.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';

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
const lastRole = rules => rules >= FOOT_RULES ? NodeType.FOOT : NodeType.REPULSOR;

// V2 gives each cross an explicit frame parent and flags inherited roles
// copied from the other parent. Direct births and founders have no receipt.
// Keep the original (origin, code) pairs in memory in both versions.
export const tissueField = (rules) => rules >= TRACTS ? 'tissueV2' : 'tissueV1';
const IMPORTED = LIMIT * 32;

export function extractTissue(population, rules = 24) {
  const v2 = rules >= TRACTS;
  let capacity = 0;
  for (const b of population) {
    check(integer(b.id) && b.blueprintPoints.length <= LIMIT);
    // A 53-bit origin takes up to eight bytes. The imported bit can take
    // a descriptor from two bytes to three.
    capacity += 2 + (v2 ? 11 : 10) * b.blueprintPoints.length;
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
    check(validSource(b, rules));
    const r = b.alleleSource;
    const tag = r ? (r.frame === b.parentBodyId ? 1 : 2) : 0;
    let next = 0;
    write(v2 ? b.blueprintPoints.length * 4 + tag : b.blueprintPoints.length);
    const seen = new Set();
    for (const p of b.blueprintPoints) {
      const match = locus.exec(p.policyLocus);
      check(match && !seen.has(p.policyLocus));
      seen.add(p.policyLocus);
      const origin = Number(match[1]),
        index = Number(match[2]);
      check(integer(origin) && origin <= b.id && index < LIMIT && integer(p.nodeType) && p.nodeType <= lastRole(rules));
      const present = b.massPoints.some((q) => q.policyOrigin === p.policyLocus && q.nodeType === p.nodeType);
      // A receipt lists surviving imports in final blueprint order. New
      // positions created during mutation belong to this child alone.
      const imported = r && r.loci[next] === p.policyLocus;
      if (imported) next++;
      write(origin);
      write(index * 32 + p.nodeType * 2 + Number(present) + (imported ? IMPORTED : 0));
    }
  }
  return bytes.slice(0, pos);
}

// Decode before sorting rows. Keep small independent arrays so a single
// deceased pollen donor cannot keep its entire display packet in memory.
export function attachTissue(rows, data, rules = 24) {
  const v2 = rules >= TRACTS;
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
    const header = read(), tag = v2 ? header % 4 : 0;
    const size = v2 ? Math.floor(header / 4) : header;
    check(size <= LIMIT && offset + size * 2 <= bytes.length);
    if (v2) check(tag !== 3 && (row.donor >= 0) === (tag !== 0));
    if (tag) {
      check(row.parent >= 0 && row.donor !== row.parent);
      row.alleles = { frame: tag === 1 ? row.parent : row.donor, imports: [] };
    }
    const cells = [];
    for (let j = 0; j < size; j++) {
      const origin = read();
      let code = read();
      if (code >= IMPORTED) {
        check(tag && origin <= Math.min(row.parent, row.donor));
        row.alleles.imports.push(j);
        code -= IMPORTED;
      }
      if (v2 && origin !== row.id) check(origin <= (row.alleles?.frame ?? row.parent));
      check(origin <= row.id && code < IMPORTED && ((code & 31) >> 1) <= lastRole(rules) && findLocus(cells, origin, code) === -1);
      cells.push(origin, code);
    }
    row.cells = cells;
  }
  check(offset === bytes.length);
  return rows;
}

export function findLocus(cells, origin, code) {
  for (let j = 0; j < cells.length; j += 2) {
    if (cells[j] === origin && slot(cells[j + 1]) === slot(code)) return j;
  }
  return -1;
}

// The frame supplies every inherited position, even one whose role came
// from elsewhere. Mutation can change a role without changing the locus.
// An unseen parent's complete blueprint is unknown and remains possible.
function possible(parent, id, cells) {
  if (!parent) return true;
  for (let j = 0; j < cells.length; j += 2)
    if (cells[j] !== id && findLocus(parent.cells, cells[j], cells[j + 1]) < 0) return false;
  return true;
}

export function sameReceipt(a, b) {
  return a === b || (a && b && a.frame === b.frame && a.imports.length === b.imports.length &&
    a.imports.every((index, i) => index === b.imports[i]));
}

// V1 must consider every plausible frame. V2 names the frame and the
// specific exceptions to it. A donor need only have the imported loci.
export function recordedSources({ id, parent, donor, cells, alleles }, known) {
  const a = known.get(parent), b = known.get(donor);
  if (alleles) {
    check(parent >= 0 && donor >= 0 && (alleles.frame === parent || alleles.frame === donor));
    const [frame, alternate] = alleles.frame === parent ? [a, b] : [b, a];
    check(possible(frame, id, cells));
    let prior = -1;
    for (const index of alleles.imports) {
      const j = index * 2;
      check(integer(index) && index > prior && j < cells.length && cells[j] <= Math.min(parent, donor));
      check(!alternate || findLocus(alternate.cells, cells[j], cells[j + 1]) >= 0);
      prior = index;
    }
    return { frames: [frame], alternate };
  }
  const frames = [];
  if (possible(a, id, cells)) frames.push(a);
  if (donor >= 0 && possible(b, id, cells)) frames.push(b);
  check(frames.length);
  return { frames };
}

function transmitted(parents, cells) {
  // A marker survives only if the same original cell and role are proved
  // through every possible source. It may no longer be physically present.
  if (!parents.length || parents.some((p) => !p?.marks)) return;
  let marks;
  for (let j = 0; j < cells.length; j += 2) {
    const kept = parents.every((p) => {
      const k = findLocus(p.cells, cells[j], cells[j + 1]);
      return k >= 0 && p.marks[k / 2] && p.cells[k + 1] >> 1 === cells[j + 1] >> 1;
    });
    if (kept) (marks ??= new Uint8Array(cells.length / 2))[j / 2] = 1;
  }
  return marks;
}

function fromReceipt(rec, frame, alternate) {
  const { cells, alleles } = rec;
  let next = 0;
  for (let j = 0; j < cells.length; j += 2) {
    const imported = alleles.imports[next] === j / 2;
    if (imported) next++;
    const p = imported ? alternate : frame;
    if (!p?.marks) continue;
    const k = findLocus(p.cells, cells[j], cells[j + 1]);
    if (k < 0 || !p.marks[k / 2] || p.cells[k + 1] >> 1 !== cells[j + 1] >> 1) continue;
    (rec.marks ??= new Uint8Array(cells.length / 2))[j / 2] = 1;
    rec.depth = rec.depth ? Math.min(rec.depth, 1 + p.depth) : 1 + p.depth;
  }
}

// A specific position has a different question from the all-roles assay.
// Keep following the supplied position when its role changes. An identical
// role at a different position, or via a different supplier, cannot qualify.
function positionLink(row, known, anchor) {
  const { parent, donor, cells, alleles } = row;
  const j = findLocus(cells, anchor.owner, anchor.code);
  if (j < 0) return;
  const index = j / 2;
  let previous = parent;
  if (donor >= 0) {
    check(alleles);
    previous = alleles.frame;
    if (alleles.imports.includes(index)) previous = previous === parent ? donor : parent;
  }
  const prior = known.get(previous)?.position;
  if (!prior) return;
  const role = (cells[j + 1] >> 1) & 15;
  return {
    index, role, previous,
    via: previous === donor ? 'Pollen' : donor >= 0 ? 'Seed parent' : 'Parent',
    depth: prior.depth + 1,
    changed: prior.changed || prior.role !== role,
  };
}

// A released grain survives at most 10 seconds and a seed another 25 at
// 60 steps per second. Start conservatively at the first observed absence.
// Sweep AFTER processing a new sample, even with arbitrarily wide gaps.
// If adapting to another ecology, update this bound or retain live gametes.
const grace = 35 * 60 + 2;

export function createTissueTrace(origin, position = null) {
  check(integer(origin));
  if (position) check(integer(position.index) && integer(position.role));
  let anchor;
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
        check(rec.cells.length === cells.length && sameReceipt(rec.alleles, row.alleles));
        for (let j = 0; j < cells.length; j += 2)
          check(rec.cells[j] === cells[j] && rec.cells[j + 1] >> 1 === cells[j + 1] >> 1);
      } else {
        rec = { parent, donor, cells, depth: 0, both: false, alleles: row.alleles };
        const sources = row.alleles && recordedSources(row, known);
        known.set(id, rec);
        if (id === origin) {
          check(!found);
          found = true;
          if (position) {
            const j = position.index * 2;
            check(j < cells.length && ((cells[j + 1] >> 1) & 15) === position.role);
            anchor = { owner: cells[j], code: cells[j + 1] };
            rec.position = { index: position.index, role: position.role, depth: 0, changed: false };
          } else rec.marks = new Uint8Array(cells.length / 2).fill(1);
        } else if (found && id > origin && parent >= 0) {
          if (position) {
            rec.position = positionLink(row, known, anchor);
            if (rec.position) {
              rec.depth = rec.position.depth;
              rec.marks = new Uint8Array(cells.length / 2);
              rec.marks[rec.position.index] = 1;
            }
          } else if (sources) fromReceipt(rec, sources.frames[0], sources.alternate);
          else {
            const { frames } = recordedSources(row, known);
            rec.marks = transmitted(frames, cells);
            if (rec.marks) {
              rec.depth = 1 + Math.min(...frames.map((p) => p.depth));
              rec.both = frames.length === 2;
            }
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
      visit?.(row, { present: visible, plan, body, depth: rec.depth, both: rec.both }, rec.position);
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
    get locus() {
      return anchor && 'locus/' + anchor.owner + '/' + slot(anchor.code);
    },
    get found() {
      return found;
    },
    get size() {
      return known.size;
    },
  };
}
