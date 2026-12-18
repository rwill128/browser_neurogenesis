// Events have three different clocks. A pollination can precede the
// observation window, while its landing and birth occur inside it.
import { referenceBanks } from './referenceBanks.mjs';
import { seedState } from './seed-state.mjs';
import { donorState } from './donor-state.mjs';

export const PASSAGE_RULES = 81;
function empty() {
  return {
    pollinations: 0,
    pollenKnown: 0,
    pollenCross: 0,
    landings: 0,
    flightKnown: 0,
    flightCross: 0,
    sprouts: 0,
    sproutKnown: 0,
    sproutCross: 0,
    viaPollen: 0,
    viaSeed: 0,
    both: 0,
    reproduced: 0,
  };
}
const keys = Object.keys(empty());
const natural = (x) => Number.isSafeInteger(x) && x >= 0;
export function validPassages(r, tick, stats) {
  if (!natural(stats?.pollinated) || !natural(stats?.germinated)) return false;
  if (!r || Object.keys(r).length !== 4 || !natural(r.start) || r.start > tick || !natural(r.banks))
    return false;
  for (const v of [r.regions, r.bank]) {
    if (!v || !keys.every((k) => natural(v[k])) || Object.keys(v).length !== keys.length) return false;
    if (v.viaPollen > v.sproutCross || v.viaSeed > v.sproutCross) return false;
    if (
      v.pollinations > stats.pollinated ||
      v.pollenKnown > v.pollinations ||
      v.pollenCross > v.pollenKnown ||
      v.landings > stats.pollinated ||
      v.flightKnown > v.landings ||
      v.flightCross > v.flightKnown ||
      v.sprouts > stats.germinated ||
      v.sproutKnown > v.sprouts ||
      v.sproutCross > v.sproutKnown ||
      v.reproduced > v.sproutCross ||
      v.both > v.viaPollen ||
      v.both > v.viaSeed ||
      v.viaPollen - v.both + v.viaSeed !== v.sproutCross
    )
      return false;
  }
  if (r.banks < 2 && (r.bank.pollenCross || r.bank.flightCross || r.bank.sproutCross)) return false;
  return (
    ['pollinations', 'landings', 'sprouts'].every((k) => r.regions[k] === r.bank[k]) &&
    ['pollenKnown', 'flightKnown', 'sproutKnown'].every((k) => r.bank[k] <= r.regions[k])
  );
}

function leg(s, row, at, from, to, all, known, cross) {
  s[all]++;
  if (!row) return;
  const a = at(row[from], row[from + 1]),
    b = at(row[to], row[to + 1]);
  if (!a || !b) return;
  s[known]++;
  if (a !== b) s[cross]++;
}

export const BY_POLLEN = 1, BY_SEED = 2, LOCAL_CHILD = 4;

// Classify the two legs identically for the historical totals and
// individual inspections. Zero denotes open water, never another bank.
export function arrivalRoute(released, contact, launched, end) {
  if (!end) return 0;
  const pollen = released && contact && released !== contact && released !== end;
  const seed = launched && launched !== end;
  return (pollen ? BY_POLLEN : 0) | (seed ? BY_SEED : 0);
}

// A grain and its resulting seed may cross out and back. Credit pollen
// only if it reached a new recipient area and its child still differs from
// the donor's release area. Credit the seed from launch to germination.
// The tiny contact-to-launch gap never qualifies on its own.
function arrival(s, row, at) {
  s.sprouts++;
  if (!row) return 0;
  const released = at(row[1], row[2]),
    contact = at(row[4], row[5]);
  const launched = at(row[6], row[7]),
    end = at(row[13], row[14]);
  if (!end || (!launched && !(released && contact))) return 0;
  s.sproutKnown++;
  const route = arrivalRoute(released, contact, launched, end);
  if (!route) return 0;
  if (route & BY_POLLEN) s.viaPollen++;
  if (route & BY_SEED) s.viaSeed++;
  if (route === (BY_POLLEN | BY_SEED)) s.both++;
  s.sproutCross++;
  return end;
}

function check(ok) {
  if (!ok) throw new Error('Invalid dispersal survey in checkpoint.');
}

export function passageSurvey(w, saved) {
  const banks = referenceBanks(w.fluid, w.checkpoint.baseLight, w.checkpoint.baseNutrients);
  const areaAt = (x, y) => w.regions.regionAt(x, y).id + 1;
  const { bankAt } = banks;
  const pending = new Map();
  const report = { start: w.tick, banks: banks.count, regions: empty(), bank: empty() };
  const { regions, bank } = report;
  if (saved !== undefined) {
    const r = saved?.report;
    check(
      validPassages(r, w.tick, w.dispersal.stats) && r.banks === banks.count && Array.isArray(saved.pending),
    );
    check(saved.pending.length <= r.regions.sproutCross + r.bank.sproutCross);
    report.start = r.start;
    for (const k of keys) {
      regions[k] = r.regions[k];
      bank[k] = r.bank[k];
    }
    let areasLeft = regions.sproutCross - regions.reproduced,
      banksLeft = bank.sproutCross - bank.reproduced;
    for (const row of saved.pending) {
      check(Array.isArray(row) && row.length === 3 && row.every(natural));
      const [id, region, habitat] = row;
      check(id < w.state.nextSoftBodyId && !pending.has(id) && (region || habitat));
      check(region <= w.regions.areas.length && habitat <= banks.count);
      if (region) check(--areasLeft >= 0);
      if (habitat) check(--banksLeft >= 0);
      pending.set(id, [region, habitat]);
    }
  }

  function pollination(row) {
    leg(regions, row, areaAt, 1, 4, 'pollinations', 'pollenKnown', 'pollenCross');
    leg(bank, row, bankAt, 1, 4, 'pollinations', 'pollenKnown', 'pollenCross');
  }
  function landing(row) {
    leg(regions, row, areaAt, 6, 9, 'landings', 'flightKnown', 'flightCross');
    leg(bank, row, bankAt, 6, 9, 'landings', 'flightKnown', 'flightCross');
  }
  function family(id, b, row) {
    const dest = pending.get(id);
    if (!dest) return;
    const p = row ? { x: row[13], y: row[14] } : b.getAveragePosition();
    if (dest[0] && areaAt(p.x, p.y) === dest[0]) {
      regions.reproduced++;
      dest[0] = 0;
    }
    if (dest[1] && bankAt(p.x, p.y) === dest[1]) {
      bank.reproduced++;
      dest[1] = 0;
    }
    if (!dest[0] && !dest[1]) pending.delete(id);
  }
  function birth(b) {
    const row = b.observation.journey;
    if (pending.size) {
      family(b.parentBodyId, b, row);
      if (b.pollenParentId != null) family(b.pollenParentId, b, row);
    }
    if (b.pollenParentId == null) return;
    const region = arrival(regions, row, areaAt),
      habitat = arrival(bank, row, bankAt);
    if (region || habitat) pending.set(b.id, [region, habitat]);
  }
  // A dead immigrant can still have a child through drifting pollen or a
  // resting seed. Keep its ID only while a birth can still arrive.
  function retire() {
    if (!pending.size || w.tick % 600) return;
    const gone = new Set();
    for (const id of pending.keys()) if (!w.living.has(id)) gone.add(id);
    if (!gone.size) return;
    for (const m of w.dispersal.motes) {
      if (m.kind === 'pollen') gone.delete(donorState(m.donor).record.id);
      else {
        const seed = seedState(m);
        gone.delete(seed.parentBodyId);
        gone.delete(seed.pollenParentId);
      }
      if (!gone.size) return;
    }
    for (const id of gone) pending.delete(id);
  }
  function snapshot() {
    return { report, pending: Array.from(pending, ([id, [region, habitat]]) => [id, region, habitat]) };
  }
  // A completed journey and the reference banks are fixed. The pending
  // destinations change after a child is admitted. Retired parents can
  // disappear without a birth, so only ask about living arrivals.
  const known = new WeakMap();
  function bankArrival(b) {
    const row = b.observation.journey;
    if (!row || row[12] <= report.start || w.living.get(b.id) !== b) return;
    let info = known.get(row);
    if (!info) {
      const sites = [1, 4, 6, 9, 13].map(i => bankAt(row[i], row[i + 1]));
      const route = arrivalRoute(sites[0], sites[1], sites[2], sites[4]);
      info = { sites, route };
      known.set(row, info);
    }
    if (info.route && !(info.route & LOCAL_CHILD) && !pending.get(b.id)?.[1] &&
        bank.reproduced > 0 && b.observation.offspring > 0) info.route |= LOCAL_CHILD;
    return info;
  }
  return { report, pollination, landing, birth, retire, snapshot, bankArrival, banks };
}
