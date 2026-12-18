import { donorState } from './donor-state.mjs';
import { seedState } from './seed-state.mjs';

// One comparison per world. The observation starts at a completed census.
// Neither a pedigree path nor a birth site implies continuous residence.
export const LOCAL = 1,
  EXTERNAL = 2,
  INCOMPLETE = 4,
  BASELINE = 8,
  PRIMARY = 16,
  PRIMARY_EXTERNAL = 32;
export const localRun = (flags) => flags >>> 6; // 3 means three or more consecutive local births.

// One metadata word followed by a bit set per known source region. Region
// codes are one-based, leaving zero for unknown. Bit 0 marks missing paths.
const REGION = 0x3fff,
  BIRTH = 15,
  RUN = 29,
  ORIGINAL = 1 << 31,
  BATCH = 2048;
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const valid = (ok) => {
  if (!ok) throw new Error('Invalid ancestral region comparison.');
};
const primary = (meta) => ((meta >>> 1) & REGION) - 1;
const birthplace = (meta) => ((meta >>> BIRTH) & REGION) - 1;
const runAt = (meta, r) => (birthplace(meta) === r ? (meta >>> RUN) & 3 : 0);

function table(regions, capacity) {
  valid(count(regions) && regions > 0 && regions <= REGION);
  const stride = 1 + Math.ceil(regions / 32);
  const data = new Uint32Array((capacity + 1) * stride);
  data[0] = 1; // Reserved row for a parent already absent at the pin.
  return { index: new Map(), stride, data };
}

function insert(db, id) {
  valid(count(id) && !db.index.has(id));
  const offset = (db.index.size + 1) * db.stride;
  if (offset === db.data.length) {
    const next = new Uint32Array(2 * offset);
    next.set(db.data);
    db.data = next;
  }
  db.index.set(id, offset);
  return offset;
}

const contains = (db, offset, r) => db.data[offset + 1 + (r >>> 5)] & (1 << r);
function outside(db, offset, r) {
  const word = r >>> 5;
  for (let i = 0; i < db.stride - 1; i++)
    if (db.data[offset + 1 + i] & (i === word ? ~(1 << r) : -1)) return true;
  return false;
}

// A dead donor can still contribute through a grain or either side of a
// dormant seed. Gamete objects can be shared, cloned or restored separately.
function visit(population, motes, keep) {
  for (const b of population) keep(b.id);
  for (const m of motes) {
    if (m.kind === 'pollen') keep(donorState(m.donor).record.id);
    else {
      const child = seedState(m);
      keep(child.seedParents?.[0]?.id ?? child.parentBodyId);
      keep(child.seedParents?.[1]?.id ?? child.pollenParentId);
    }
  }
}

export function pinAncestralRegions({ tick, regions, population }) {
  valid(count(tick));
  const n = regions.areas.length,
    db = table(n, 2 * population.length);
  for (const b of population) {
    const r = b.observation.regionId;
    valid(count(r) && r < n);
    const offset = insert(db, b.id);
    db.data[offset] = ORIGINAL | ((r + 1) << 1);
    db.data[offset + 1 + (r >>> 5)] = 1 << r;
  }
  return observer(tick, n, db, population.length);
}

function observer(tick, regions, db, live) {
  let due = db.index.size + Math.max(256, live >>> 1);

  // Called once per admitted offspring, after regions.register. Both parents
  // count regardless of which neural policy, if any, reached the offspring.
  function admit(b) {
    const {
      regionId: r,
      descent: { parents },
    } = b.observation;
    valid(count(r) && r < regions && parents.length <= 2);
    const a = db.index.get(parents[0]) ?? 0;
    const d = parents.length === 2 ? (db.index.get(parents[1]) ?? 0) : a;
    const offset = insert(db, b.id),
      data = db.data;
    data[offset] = (data[a] & ((1 << BIRTH) - 1)) | (data[d] & 1);
    for (let i = 1; i < db.stride; i++) data[offset + i] = data[a + i] | data[d + i];
    // A run in r can only have started on a path to a source outside r.
    // New pollen cannot borrow the history of a purely local parent.
    if (outside(db, offset, r)) {
      const run = Math.min(3, 1 + Math.max(runAt(data[a], r), runAt(data[d], r)));
      data[offset] |= ((r + 1) << BIRTH) | (run << RUN);
    }
  }

  // Call ONLY after all germinations, registrations and removals in a tick.
  // Work is amortized across births. Reclaim storage on sharp contractions too.
  function settle(population, motes) {
    const size = db.index.size;
    if (size < due && size <= 2 * (population.length + 2 * motes.length) + 256) return;
    const next = table(regions, Math.ceil(1.6 * population.length));
    visit(population, motes, (id) => {
      const src = db.index.get(id);
      if (src === undefined || next.index.has(id)) return;
      const dst = insert(next, id);
      for (let i = 0; i < db.stride; i++) next.data[dst + i] = db.data[src + i];
    });
    db = next;
    due = db.index.size + Math.max(256, population.length >>> 1);
  }

  function status(b) {
    const r = b.observation.regionId,
      offset = db.index.get(b.id) ?? 0,
      meta = db.data[offset];
    if (meta & ORIGINAL) return BASELINE; // Even if this resident has moved.
    const p = primary(meta);
    return (
      (runAt(meta, r) << 6) |
      (meta & 1 ? INCOMPLETE : 0) |
      (p < 0 ? 0 : p === r ? PRIMARY : PRIMARY | PRIMARY_EXTERNAL) |
      (contains(db, offset, r) ? LOCAL : 0) |
      (outside(db, offset, r) ? EXTERNAL : 0)
    );
  }

  function detail(id) {
    const offset = db.index.get(id) ?? 0,
      meta = db.data[offset],
      sources = [];
    for (let r = 0; r < regions; r++) if (contains(db, offset, r)) sources.push(r);
    return { tick, sources, primary: primary(meta), incomplete: !!(meta & 1), original: !!(meta & ORIGINAL) };
  }

  return Object.freeze({
    tick,
    admit,
    settle,
    status,
    detail,
    get size() {
      return db.index.size;
    },
    archive: (world) => archive(world, tick, regions, db),
  });
}

// Canonical ID order excludes stale rows regardless of sweep timing. Keep
// unresolved pending parents explicit so an omitted row is detectable.
function references(world) {
  const ids = new Set();
  visit(world.population, world.dispersal.motes, (id) => {
    valid(count(id) && id < world.state.nextSoftBodyId);
    ids.add(id);
  });
  return ids;
}

function archive(world, tick, regions, db) {
  const ids = references(world),
    rows = ids.size;
  const meta = { version: 1, tick, at: world.tick, regions, rows, frames: Math.ceil(rows / BATCH) };
  // Flat JSON batches preserve safe-integer IDs above 32 bits and work with
  // the existing record reader. No frame aliases the live table.
  function* batches() {
    let batch = [];
    for (const id of ids) {
      const src = db.index.get(id) ?? 0;
      batch.push(id);
      for (let i = 0; i < db.stride; i++) batch.push(db.data[src + i]);
      if (batch.length === BATCH * (db.stride + 1)) {
        yield batch;
        batch = [];
      }
    }
    if (batch.length) yield batch;
  }
  return { meta, batches };
}

export function ancestralRegionFrameCount(meta, bodies, motes, header) {
  if (meta === undefined) return 0;
  valid(
    meta?.version === 1 &&
      count(meta.tick) &&
      count(meta.at) &&
      meta.tick <= meta.at &&
      count(meta.regions) &&
      meta.regions > 0 &&
      meta.regions <= REGION &&
      count(meta.rows) &&
      meta.rows >= bodies &&
      meta.rows <= bodies + 2 * motes &&
      meta.frames === Math.ceil(meta.rows / BATCH),
  );
  if (header) valid(meta.at === header.world.tick && meta.regions === header.regions?.areas?.length);
  return meta.frames;
}

export async function restoreAncestralRegions(world, meta, read) {
  if (meta === undefined) return undefined;
  ancestralRegionFrameCount(meta, world.population.length, world.dispersal.motes.length);
  valid(meta.at === world.tick && meta.regions === world.regions.areas.length);
  const ids = references(world);
  valid(ids.size === meta.rows);
  const db = table(meta.regions, ids.size),
    tail = meta.regions % 32;
  let batch, pos;
  for (const id of ids) {
    const row = db.index.size;
    if (row % BATCH === 0) {
      batch = await read();
      valid(Array.isArray(batch) && batch.length === Math.min(BATCH, ids.size - row) * (db.stride + 1));
      pos = 0;
    }
    valid(batch[pos++] === id);
    const offset = insert(db, id);
    for (let i = 0; i < db.stride; i++) {
      const value = batch[pos++];
      valid(count(value) && value <= 0xffffffff);
      db.data[offset + i] = value;
    }
    if (tail) valid(!(db.data[offset + db.stride - 1] >>> tail));
    const flags = db.data[offset],
      p = primary(flags),
      r = birthplace(flags),
      run = (flags >>> RUN) & 3;
    valid(p < 0 ? flags & 1 : p < meta.regions && contains(db, offset, p));
    valid(run ? r >= 0 && r < meta.regions && outside(db, offset, r) : r === -1);
    if (flags & ORIGINAL) valid(!(flags & 1) && !run && !outside(db, offset, p));
    if (row < world.population.length) {
      const b = world.population[row];
      valid(
        b.id === id &&
          count(b.observation.tick) &&
          b.observation.tick <= world.tick &&
          !!(flags & ORIGINAL) === b.observation.tick <= meta.tick,
      );
    }
  }
  return observer(meta.tick, meta.regions, db, world.population.length);
}
