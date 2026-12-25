// Observe actual admissions, including germination. Founders and bodies alive
// at activation are outside the sample. All boundaries are inclusive.
const span = 600,
  horizon = 1800,
  retain = 6;
const fields = ['age', 'choices', 'updates'];
const natural = (n) => Number.isSafeInteger(n) && n >= 0;
const check = (ok) => {
  if (!ok) throw new Error('Invalid life cohorts in checkpoint.');
};

export function validCohorts(r, tick) {
  if (
    !natural(tick) ||
    !natural(r?.start) ||
    r.start > tick ||
    r.span !== span ||
    r.horizon !== horizon ||
    !Array.isArray(r.groups)
  )
    return false;
  const n = Math.ceil((tick - r.start) / span);
  const skipped = Math.max(0, Math.floor((tick - r.start - horizon) / span) - retain);
  if (r.groups.length !== n - skipped) return false;
  return r.groups.every((g, i) => {
    const from = r.start + 1 + (skipped + i) * span,
      to = from + span - 1;
    if (
      g?.from !== from ||
      g.to !== to ||
      g.complete !== to + horizon <= tick ||
      Object.keys(g).length !== 10
    )
      return false;
    const { admitted, reproduced, died, withoutChild, pending, noUpdates, medians: m } = g;
    if (
      ![admitted, reproduced, died, withoutChild, pending, noUpdates].every(natural) ||
      reproduced + died + withoutChild + pending !== admitted ||
      noUpdates > reproduced ||
      (g.complete && pending) ||
      (tick < from + horizon && withoutChild)
    )
      return false;
    if (!reproduced) return m === null;
    return (
      !!m &&
      Object.keys(m).length === fields.length &&
      fields.every(
        (k) =>
          typeof m[k] === 'number' &&
          natural(m[k] * 2) &&
          m[k] <= m.age &&
          (!(reproduced % 2) || Number.isInteger(m[k])),
      ) &&
      m.age <= Math.min(tick - from, horizon) &&
      (m.updates === 0) === noUpdates > reproduced / 2 &&
      (m.updates !== 0.5 || 2 * noUpdates === reproduced)
    );
  });
}

// In the observatory the survey always starts with the world. Before a
// group rolls off, the census must account for every admission since then.
export function validBasinCohorts(r, tick, births) {
  if (r?.start !== 0 || !natural(births) || !validCohorts(r, tick)) return false;
  const total = r.groups.reduce((n, g) => n + g.admitted, 0);
  return r.groups[0]?.from > 1 ? total <= births : total === births;
}

function group(from) {
  return {
    from,
    to: from + span - 1,
    admitted: 0,
    reproduced: 0,
    died: 0,
    withoutChild: 0,
    due: new Float64Array(span),
    hist: fields.map(() => new Float64Array(horizon + 1)),
  };
}

function median(hist, count) {
  let first = -1,
    sum = 0;
  for (let i = 0; i < hist.length; i++) {
    sum += hist[i];
    if (first < 0 && sum >= count / 2) first = i;
    if (sum > count / 2) return (first + i) / 2;
  }
}

function summarize(g, complete = false) {
  const { from, to, admitted, reproduced, died, withoutChild, hist } = g;
  const medians = reproduced ? {} : null;
  if (medians)
    fields.forEach((k, i) => {
      medians[k] = median(hist[i], reproduced);
    });
  return {
    from,
    to,
    complete,
    admitted,
    reproduced,
    died,
    withoutChild,
    pending: admitted - reproduced - died - withoutChild,
    noUpdates: hist[2][0],
    medians,
  };
}

function sparse(hist) {
  const a = [];
  for (let i = 0; i < hist.length; i++) if (hist[i]) a.push(i, hist[i]);
  return a;
}

function restore(hist, a, total, max) {
  check(Array.isArray(a) && a.length <= 2 * (max + 1) && !(a.length % 2));
  for (let j = 0; j < a.length; j += 2) {
    const v = a[j],
      n = a[j + 1];
    check(natural(v) && v <= max && (!j || a[j - 2] < v) && natural(n) && n > 0 && n <= total);
    hist[v] = n;
    total -= n;
  }
  check(!total);
}

const copy = (g) => ({ ...g, medians: g.medians && { ...g.medians } });

export function lifeCohorts(world, saved) {
  const start = saved === undefined ? world.tick : saved?.report?.start;
  const closed = [],
    open = [];

  function current() {
    const last = open.at(-1);
    if (last && last.to >= world.tick) return last;
    const row = group(world.tick);
    open.push(row);
    return row;
  }

  // The birthday on the existing observation identifies both its cohort and
  // the exact due bucket. No per-animal list, extra fields or removal pass.
  function pending(b) {
    // A later introduction has an observation tick but no birth cohort.
    if (b.birthOrigin === 'floor_spawn') return;
    const tick = b.observation.tick;
    if (!natural(tick) || tick <= start || world.tick - tick > horizon) return;
    return open[Math.floor((tick - open[0].from) / span)];
  }

  // Called just after recordChild for both parents. The first receipt ID
  // prevents a litter or another sprout on this tick from counting twice.
  function parent(id, child) {
    const b = world.living.get(id),
      first = b?.observation.experience?.first;
    if (first?.id !== child) return;
    const g = pending(b);
    if (!g) return;
    g.due[b.observation.tick - g.from]--;
    g.reproduced++;
    for (let i = 0; i < fields.length; i++) g.hist[i][first[fields[i]]]++;
  }

  function admit(b) {
    if (world.tick <= start) return;
    const g = current();
    g.admitted++;
    g.due[world.tick - g.from]++;
    parent(b.parentBodyId, b.id);
    if (b.pollenParentId != null) parent(b.pollenParentId, b.id);
  }

  function death(b) {
    if (b.observation.experience.first) return;
    const g = pending(b);
    if (!g) return;
    g.due[b.observation.tick - g.from]--;
    g.died++;
  }

  // Resolve today's birthdays after every first child and death on this tick.
  function endTick() {
    if (world.tick <= start) return;
    current(); // Keep empty birth blocks visible too.
    const g = open[0],
      i = world.tick - horizon - g.from;
    if (i < 0) return;
    g.withoutChild += g.due[i];
    if (i === span - 1) {
      closed.push(summarize(open.shift(), true));
      if (closed.length > retain) closed.shift();
    }
  }

  function report() {
    return { start, span, horizon, groups: closed.map(copy).concat(open.map((g) => summarize(g))) };
  }
  function snapshot() {
    return { report: report(), counts: open.map((g) => g.hist.map(sparse)) };
  }

  if (saved !== undefined) {
    check(validCohorts(saved?.report, world.tick) && Array.isArray(saved.counts));
    let born = 0,
      deaths = 0;
    for (const row of saved.report.groups) {
      born += row.admitted;
      deaths += row.died;
      if (row.complete) {
        closed.push(copy(row));
        continue;
      }
      const a = saved.counts[open.length],
        g = group(row.from);
      check(Array.isArray(a) && a.length === fields.length);
      for (const k of ['admitted', 'reproduced', 'died', 'withoutChild']) g[k] = row[k];
      g.hist.forEach((hist, i) =>
        restore(hist, a[i], g.reproduced, Math.min(horizon, world.tick - row.from)),
      );
      // A child cannot have more decision or update ticks than its age.
      // Enforce this at every rank. An impossible tail can pass the current
      // median check and invalidate the next save after another birth.
      for (const values of g.hist.slice(1)) {
        let margin = 0;
        for (let i = 0; i <= horizon; i++) {
          margin += values[i] - g.hist[0][i];
          check(margin >= 0);
        }
      }
      const summary = summarize(g);
      check(
        row.noUpdates === summary.noUpdates && fields.every((k) => row.medians?.[k] === summary.medians?.[k]),
      );
      open.push(g);
    }
    check(saved.counts.length === open.length && born <= world.births && deaths <= world.deaths);
    // Rebuild only on restore, after all living bodies have been validated.
    for (const b of world.population) {
      const o = b.observation;
      if (b.birthOrigin === 'floor_spawn' || o.experience.first || o.tick <= start || world.tick - o.tick >= horizon) continue;
      check(natural(o.tick) && o.tick <= world.tick);
      const g = pending(b);
      g.due[o.tick - g.from]++;
    }
    for (const g of open) check(g.due.reduce((a, n) => a + n, 0) === summarize(g).pending);
  }
  return { admit, death, endTick, report, snapshot };
}
