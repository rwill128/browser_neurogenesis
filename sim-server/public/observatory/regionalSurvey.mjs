// Copy counters, never proxies. Live frames reuse the same body objects.
// A recording may be scrubbed in either direction after a marker is set.
function cohort() {
  return { eligible: 0, contributors: 0, shares: [0, 0, 0] };
}

function contribute(c, light, food, prey, total) {
  c.eligible++;
  if (!(total > 0) || !Number.isFinite(total) || Math.min(light, food, prey) < 0) return;
  c.contributors++;
  c.shares[0] += light / total;
  c.shares[1] += food / total;
  c.shares[2] += prey / total;
}

export function regionalSurvey(world) {
  const rows = world.regions.areas.map((a) => ({
    id: a.id,
    population: 0,
    births: a.births,
    ...(a.introduced && {introduced:a.introduced}),
    deaths: a.deaths,
    arrivals: a.arrivals.bodies,
    departures: a.departures.bodies,
    seeds: a.arrivals.seeds,
    pollen: a.arrivals.pollen,
    all: cohort(),
    young: cohort(),
  }));
  for (const b of world.population) {
    const row = rows[b.observation.regionId];
    row.population++;
    const light = b.energyGainedFromPhotosynthesis,
      food = b.energyGainedFromEating,
      prey = b.energyGainedFromPredation;
    const total = light + food + prey;
    contribute(row.all, light, food, prey, total);
    if (b.absoluteAgeTicks >= 120 && b.absoluteAgeTicks < 600)
      contribute(row.young, light, food, prey, total);
  }
  for (const row of rows) {
    for (const c of [row.all, row.young]) {
      c.shares = c.contributors ? c.shares.map((n) => n / c.contributors) : null;
    }
  }
  return { tick: world.tick, rows };
}

const counters = ['births', 'deaths', 'arrivals', 'departures', 'pollen', 'seeds'];
export function regionalChange(mark, current, id) {
  if (!mark || current.tick === mark.tick) return null;
  const [first, last] = mark.tick < current.tick ? [mark, current] : [current, mark];
  const a = first.rows[id],
    b = last.rows[id];
  if (!a || !b || a.id !== b.id) return null;
  const delta = { start: first.tick, end: last.tick, before: a.population, after: b.population };
  for (const k of counters) {
    if (!Number.isSafeInteger(a[k]) || a[k] < 0 || !Number.isSafeInteger(b[k]) || b[k] < a[k]) return null;
    delta[k] = b[k] - a[k];
  }
  const from = a.introduced ?? 0, to = b.introduced ?? 0;
  if (!Number.isSafeInteger(from) || from < 0 || !Number.isSafeInteger(to) || to < from) return null;
  if (to > from) delta.introduced = to - from;
  delta.net = b.population - a.population;
  // Separate organism crossings from the traffic of seeds and pollen.
  // An old or incompatible recording must never imply unexplained migration.
  return delta.net === (delta.introduced ?? 0) + delta.births - delta.deaths + delta.arrivals - delta.departures ? delta : null;
}
