// Named regions are fixed for the life of the ocean. Observe completed
// ticks, including admissions and removals. Dormant seeds are not residents.
export const EMPTY_TICKS = 1200;
export const RESIDENT_TICKS = 600;
const KEEP = 8;

const natural = n => Number.isSafeInteger(n) && n >= 0;
const point = (r, width, height) => natural(r.id) &&
  Number.isFinite(r.x) && r.x >= 0 && r.x < width &&
  Number.isFinite(r.y) && r.y >= 0 && r.y < height;

function validArrival(r, start, tick, areas, width, height) {
  if (!r || !point(r, width, height) || !natural(r.region) || r.region >= areas ||
      !natural(r.empty) || r.empty <= start || !natural(r.returned) ||
      r.returned - r.empty < EMPTY_TICKS || r.returned > tick ||
      (r.from !== null && (!natural(r.from) || r.from >= areas))) return false;
  if (r.via === 'seed')
    return r.landed === null ? r.from === null : natural(r.landed) && r.landed <= r.returned && r.from !== null;
  return r.landed === null && r.from !== r.region && (r.via === 'birth' ||
    (r.via === 'migrant' && r.from !== null));
}

function validHistory(r, tick, areas, width, height) {
  if (!r || !natural(r.start) || r.start > tick || !natural(r.total) ||
      !Array.isArray(r.recent) || r.recent.length !== Math.min(r.total, KEEP)) return false;
  let last = tick;
  for (const event of r.recent) {
    if (!validArrival(event, r.start, tick, areas, width, height) ||
        Object.keys(event).length !== 12 || !natural(event.births) || !event.births ||
        !natural(event.localAt) || event.localAt <= event.returned ||
        event.confirmed !== Math.max(event.localAt, event.returned + RESIDENT_TICKS) ||
        event.confirmed > last) return false;
    last = event.confirmed;
  }
  return true;
}

export function validRecolonization(report, tick, areas, width, height) {
  return validReport(report, tick, areas, width, height, false);
}

export function validBankRecolonization(report, tick, bankCount, width, height) {
  return natural(bankCount) && bankCount > 0 && validReport(report, tick, bankCount + 1, width, height, true);
}

function validReport(report, tick, areas, width, height, banks) {
  if (!validHistory(report, tick, areas, width, height) || Object.keys(report).length !== 4 ||
      !Array.isArray(report.occupied) || report.occupied.length > areas) return false;
  if (banks && report.recent.some(e => !e.region)) return false;
  let prior = banks ? 0 : -1;
  for (const r of report.occupied) {
    if (!r || Object.keys(r).length !== (banks ? 7 : 6) || !point(r, width, height) ||
        (banks && (!natural(r.population) || !r.population)) ||
        !natural(r.region) || r.region <= prior || r.region >= areas ||
        !natural(r.since) || r.since < report.start || r.since > tick ||
        !natural(r.births) || (r.births && r.since === tick)) return false;
    prior = r.region;
  }
  return true;
}

function validState(saved, w, areas, at, first) {
  const { tick, width, height } = w;
  if (!validHistory(saved, tick, areas.length, width, height) || Object.keys(saved).length !== 4 ||
      !Array.isArray(saved.rows) || saved.rows.length !== areas.length) return false;
  const inArea = e => e.region >= first && at(e.x, e.y) === e.region && e.id < w.state.nextSoftBodyId;
  if (!saved.recent.every(inArea)) return false;
  if (first && saved.rows[0] !== null) return false;
  let births = 0;
  for (let i = first; i < areas.length; i++) {
    const r = saved.rows[i];
    if (!r || Object.keys(r).length !== 4 || !natural(r.births)) return false;
    if (r.since === null) {
      if (areas[i].population || r.births || r.pending !== null ||
          (r.empty !== null && (!natural(r.empty) || r.empty <= saved.start || r.empty > tick))) return false;
      continue;
    }
    if (!areas[i].population || !natural(r.since) || r.since < saved.start || r.since > tick ||
        r.empty !== null || (r.births && r.since === tick)) return false;
    births += r.births;
    const p = r.pending;
    if (p !== null && (!validArrival(p, saved.start, tick, areas.length, width, height) ||
        Object.keys(p).length !== 10 || p.region !== i || !inArea(p) || p.returned !== r.since ||
        (r.births ? !natural(p.localAt) || p.localAt <= r.since || p.localAt > tick ||
          tick - r.since >= RESIDENT_TICKS : p.localAt !== null))) return false;
  }
  return births <= w.births && saved.total <= w.births;
}

function position(body) {
  const { x, y } = body.observation.path;
  return { id: body.id, x, y };
}

// The same body can move across a border many times. Only an uninterrupted
// occupation with new local reproduction can confirm a return. The first
// observed entrant need not be the parent. Never infer lineage from timing.
export function recolonization(w, saved) {
  return tracker(w, saved);
}

export function bankRecolonization(w, saved) {
  const banks = w.referenceBanks;
  if (banks?.count) return tracker(w, saved, banks);
}

function tracker(w, saved, banks) {
  // Bank rank zero combines small islands and open water. It is a valid
  // source, never an occupied destination. Leave its archive slot null.
  const first = banks ? 1 : 0;
  const areas = banks ? Array.from({ length: banks.count + 1 }, () => ({ population: 0 })) : w.regions.areas;
  const at = banks ? banks.bankAt : (x, y) => w.regions.regionAt(x, y).id;
  const ranks = banks && new WeakMap(), counts = banks && new Uint32Array(areas.length);
  const current = body => banks ? ranks.get(body) : body.observation.regionId;
  function classify(body) {
    const { x, y } = body.observation.path;
    const rank = at(x, y);
    ranks.set(body, rank);
    return rank;
  }

  // Reuse the existing final-position walk. Track only one representative
  // per region, breaking simultaneous arrivals by ID, plus actual changes.
  let residents = new Array(areas.length), next = new Array(areas.length);
  const moved = new Map(), newborns = [];
  function visit(list, body, region) {
    if (!list[region] || list[region].id > body.id) list[region] = body;
  }
  for (const body of w.population) {
    const region = banks ? classify(body) : body.observation.regionId;
    if (region < first) continue;
    if (banks) areas[region].population++;
    visit(residents, body, region);
  }
  if (saved !== undefined && !validState(saved, w, areas, at, first))
    throw new Error('Invalid recolonization history in checkpoint.');
  const { start, recent, rows } = saved === undefined ? {
    start: w.tick, recent: [],
    rows: areas.map((a, i) => i < first ? null :
      ({ since: a.population ? w.tick : null, empty: null, births: 0, pending: null })),
  } : structuredClone(saved);
  let total = saved?.total ?? 0;

  function observe(body, previous) {
    if (banks) previous = ranks.get(body);
    const region = banks ? classify(body) : body.observation.regionId;
    if (region >= first) {
      if (banks) counts[region]++;
      visit(next, body, region);
    }
    if (previous === region) return;
    if (previous != null) moved.set(body.id, previous);
    else if (region >= first && body.parentBodyId != null) newborns.push(body);
  }

  function arrival(body, region, empty) {
    let via, from, landed = null;
    if (moved.has(body.id)) {
      via = 'migrant';
      from = moved.get(body.id);
    } else if (body.parentBodyId == null) {
      // No recorded previous location or parent. This admission cannot
      // establish how a vacant area was reached.
      return null;
    } else if (body.pollenParentId != null) {
      via = 'seed';
      const j = body.observation.journey;
      from = j ? at(j[6], j[7]) : null;
      landed = j?.[8] ?? null;
    } else {
      via = 'birth';
      const parent = w.living.get(body.parentBodyId);
      from = moved.get(body.parentBodyId) ?? (parent ? current(parent) : null);
    }
    return { region, ...position(body), empty, returned: w.tick, via, from, landed, localAt: null };
  }

  // A second immigrant or another old seed cannot establish a return by
  // itself. For two-parent offspring require observed local fertilization,
  // seed launch and sprouting in this occupation. Direct parents must be
  // resident on both sides of the birth tick, independent of visit order.
  function localBirth(body, region, since) {
    if (body.pollenParentId != null) {
      const j = body.observation.journey;
      return j && j[3] > since && at(j[4], j[5]) === region &&
        at(j[6], j[7]) === region && at(j[13], j[14]) === region;
    }
    const parent = w.living.get(body.parentBodyId);
    return parent && !moved.has(parent.id) && current(parent) === region &&
      parent.observation.tick < w.tick;
  }

  function finish() {
    const tick = w.tick;
    for (const body of newborns) {
      const region = current(body), row = rows[region];
      if (row.since === null || !localBirth(body, region, row.since)) continue;
      row.births++;
      if (row.pending) row.pending.localAt ??= tick;
    }
    for (let region = first; region < rows.length; region++) {
      if (banks) {
        areas[region].population = counts[region];
        counts[region] = 0;
      }
      const row = rows[region];
      if (!areas[region].population) {
        if (row.since !== null) {
          row.empty = tick;
          row.since = row.pending = null;
          row.births = 0;
        }
      } else if (row.since === null) {
        if (row.empty !== null && tick - row.empty >= EMPTY_TICKS)
          row.pending = arrival(next[region], region, row.empty);
        row.since = tick;
        row.empty = null;
      } else if (row.pending && row.births && tick - row.since >= RESIDENT_TICKS) {
        total++;
        recent.unshift({ ...row.pending, births: row.births, confirmed: tick });
        if (recent.length > KEEP) recent.pop();
        row.pending = null;
      }
    }
    newborns.length = 0;
    if (moved.size) moved.clear();
    const prior = residents;
    residents = next;
    next = prior;
    next.fill(null);
  }

  function report() {
    const occupied = [];
    for (let region = first; region < rows.length; region++) {
      const body = residents[region];
      if (!body) continue;
      const row = rows[region];
      occupied.push({ region, since: row.since, births: row.births, ...position(body),
        ...(banks && { population: areas[region].population }) });
    }
    return { start, total, recent: recent.map(e => ({ ...e })), occupied };
  }
  const snapshot = () => structuredClone({ start, total, recent, rows });
  return { observe, finish, snapshot, report };
}
