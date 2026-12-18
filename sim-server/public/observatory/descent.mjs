import { profile, profileSize, distances } from './formProfile.mjs';

// An observational test of divergence, never a classification used by the
// simulation. Each organ, regulatory trait and growth program is read once,
// at birth. A lost limb, a learned weight or a meal cannot start a branch.
const DOMAINS = ['Mesh', 'Tissues', 'Development', 'Regulation'];
const ANCESTORS = 8;
const RETIRED = 512;
const BATCH = 2048;
const frameCount = ({ live, forms, recent }) =>
  Math.ceil(live / BATCH) + Math.ceil(forms / BATCH) + Math.ceil(recent / BATCH);
const valid = ok => {
  if (!ok) throw new Error('Invalid descent checkpoint.');
};

// Older archives contain a single JSON snapshot. Check the counts before
// allocating a basin or letting an offline census skip any segments.
export function descentFrameCount(meta, bodies) {
  if (meta === undefined) return 1;
  const count = n => Number.isSafeInteger(n) && n >= 0;
  valid(meta?.version === 1 && meta.live === bodies &&
    count(meta.forms) && meta.forms <= bodies &&
    count(meta.recent) && meta.recent <= RETIRED &&
    count(meta.hybridBirths) && count(meta.pairedBirths) && meta.hybridBirths <= meta.pairedBirths &&
    meta.frames === frameCount(meta));
  return meta.frames;
}

function axes(scores) {
  let mask = 0;
  for (let i = 0; i < scores.length; i++) if (scores[i] >= 1 - 1e-10) mask |= 1 << i;
  return mask;
}
const multiple = mask => (mask & (mask - 1)) !== 0;

// The retained weights are pedigree expectations, not genomic fractions.
// Never renormalize away omitted ancestors. Missing contributions propagate
// as explicit unresolved mass even after many asymmetric backcrosses.
function ancestry(id, parents) {
  if (!parents.length) return Object.freeze([id, 1]);
  if (parents.length === 1) return parents[0]?.ancestry ?? Object.freeze([]);
  const shares = new Map();
  for (const p of parents) {
    const a = p?.ancestry ?? [];
    for (let i = 0; i < a.length; i += 2) shares.set(a[i], (shares.get(a[i]) ?? 0) + a[i + 1] / parents.length);
  }
  return Object.freeze([...shares].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, ANCESTORS).flat());
}

// Follow the actual chain through either parent. At least two of the SAME
// shifts must persist on every transmission and remain closer to the original
// shifted profile than to its reference. Reversion breaks that chain.
function trace(body, traits, parents, tick) {
  let source, best = Infinity, inherited, retained;
  for (const p of parents) {
    if (!p) continue;
    const delta = distances(traits, p.baseline);
    const score = delta.reduce((s, d) => s + Math.min(d, 2), 0);
    if (score < best) { best = score; source = p; }
    if (!p.axes) continue;
    const drift = distances(traits, p.origin);
    let mask = p.axes & axes(delta);
    for (let i = 0; i < 4; i++) if (drift[i] >= delta[i]) mask &= ~(1 << i);
    if (multiple(mask) && (!inherited || p.depth > inherited.depth)) {
      inherited = p;
      retained = mask;
    }
  }
  if (inherited) return {
    root: inherited.root, baseline: inherited.baseline, origin: inherited.origin, form: inherited.form,
    firstTick: inherited.firstTick, axes: retained, depth: inherited.depth + 1,
  };
  const root = source?.root ?? body.lineageRootId ?? body.id;
  const baseline = source?.baseline ?? traits;
  const mask = axes(distances(traits, baseline));
  if (multiple(mask)) return { root, baseline, origin: traits, form: body.id, axes: mask, firstTick: tick, depth: 0 };
  const same = source && !source.axes;
  return { root, baseline, origin: baseline, form: root, axes: 0,
    firstTick: same ? source.firstTick : tick, depth: same ? source.depth + 1 : 0 };
}

function tally(groups, rec, token, b) {
  let group = groups.get(token.form);
  if (!group) {
    group = { rec, example: token, n: 0, x: 0, y: 0, mean: token.traits.slice() };
    groups.set(token.form, group);
  } else {
    for (let i = 0; i < group.mean.length; i++) group.mean[i] += token.traits[i];
    if (token.depth > group.example.depth) group.example = token;
  }
  const pos = b.getAveragePosition();
  group.x += pos.x;
  group.y += pos.y;
  group.n++;
}

// Repeated samples of the same animals are not independent evidence. Require
// further births on BOTH sides since coexistence was first measured. Likewise
// require another transmission after the comparator disappears for replacement.
function evaluate(group, contrast, alone, tick) {
  const { rec, example: t, n } = group;
  const scores = distances(group.mean, t.baseline);
  const mask = axes(scores) & t.axes;
  const persistent = t.depth >= 2 && rec.births >= 2 && multiple(mask);
  const comparable = persistent && n >= 2 && contrast?.n >= 2 && contrast.example.depth >= 1;
  const mode = comparable ? contrast.example.form : persistent && alone ? 'alone' : null;
  if (mode === null) rec.window = null;
  else if (rec.window?.mode !== mode) {
    rec.window = { mode, tick, births: rec.births, other: contrast?.rec.births ?? 0 };
  }
  let status = 'candidate';
  let uncertainty = persistent ? 'No reproducing contrast yet' : 'Needs repeated inheritance';
  const w = rec.window;
  if (w && tick > w.tick && rec.births > w.births) {
    if (mode === 'alone') {
      status = 'replacement';
      uncertainty = 'Earlier form absent from living sample; dormant seeds may return';
    } else if (contrast.rec.births > w.other) {
      status = 'branch';
      uncertainty = rec.crossings ? 'Gene flow observed; isolation untested' : 'No observed crossing does not prove isolation';
    }
  }
  if (status === 'candidate' && w) uncertainty = mode === 'alone'
    ? 'Waiting for another birth without contemporaries' : 'Waiting for both forms to reproduce again';
  if (rec.partial) uncertainty += ' · Earlier records incomplete';
  const relatives = contrast?.n ?? 0;
  if (status !== rec.history.at(-1)?.status) {
    rec.history.push({ tick, status, living: n, relatives, births: rec.births, crossings: rec.crossings });
    if (rec.history.length > 6) rec.history.shift();
  }
  return {
    root: t.root, form: t.form, id: t.id, status, living: n, relatives, generations: t.depth, births: rec.births,
    crossings: rec.crossings, pairedBirths: rec.paired, lastCrossTick: rec.lastCrossTick,
    firstTick: t.firstTick, since: w?.tick ?? null, x: group.x / n, y: group.y / n,
    comparison: contrast ? { id: contrast.example.id, x: contrast.x / relatives, y: contrast.y / relatives,
      generations: contrast.example.depth, births: contrast.rec.births } : null,
    shifts: DOMAINS.filter((_, i) => mask & (1 << i)), scores, uncertainty, history: rec.history.slice(),
  };
}

const rank = { branch: 2, replacement: 1, candidate: 0 };
function compareEvidence(a, b) {
  return rank[b.status] - rank[a.status] || b.generations - a.generations || b.living - a.living || a.id - b.id;
}

/**
 * Feed births on admission (including founders), deaths on removal, and sample
 * after the pass. Copy the returned token into detached pollen/seed records as
 * .descent. No body is retained or modified. State is O(living + RETIRED);
 * a dormant token is self-contained even if its form has left the archive.
 */
export function createDescent({ rules = 1 } = {}) {
  const size = profileSize(rules);
  const checkProfile = token => valid(token?.traits?.length === size &&
    token?.baseline?.length === size && token?.origin?.length === size);
  let live = new Map(), forms = new Map(), recent = new Map();
  let hybridBirths = 0, pairedBirths = 0;

  function birth(body, tick) {
    const records = body.seedParents ?? [body.parentBodyId, body.pollenParentId]
      .filter(id => id != null).map(id => ({ id }));
    const parents = records.map(p => p.descent ?? p.observation?.descent ?? live.get(p.id));
    const traits = profile(body, rules);
    const token = Object.freeze({
      id: body.id, maternalRoot: body.lineageRootId ?? parents[0]?.maternalRoot ?? body.id,
      parents: Object.freeze(records.map(p => p.id)), traits,
      ancestry: ancestry(body.id, parents), ...trace(body, traits, parents, tick),
    });
    live.set(body.id, token);
    const key = token.form;
    let rec = forms.get(key) ?? recent.get(key);
    if (!rec) {
      rec = { alive: 0, root: token.root, births: Math.max(0, token.depth - 1), paired: 0, crossings: 0,
        lastCrossTick: null, window: null, history: [], partial: token.depth > 0, evidence: null };
    }
    if (!rec.alive) {
      recent.delete(key);
      forms.set(key, rec);
    }
    rec.alive++;
    if (token.depth > 0) rec.births++;
    if (parents.length === 2) {
      pairedBirths++;
      const [a, b] = parents;
      if (a && b && a.maternalRoot !== b.maternalRoot) hybridBirths++;
      for (const k of new Set(parents.map(p => p?.form))) {
        const r = forms.get(k) ?? recent.get(k);
        if (!r) continue;
        r.paired++;
        if (a && b && a.form !== b.form) { r.crossings++; r.lastCrossTick = tick; }
      }
    }
    return token;
  }

  function death(id) {
    const token = live.get(id);
    if (!token) return;
    live.delete(id);
    const rec = forms.get(token.form);
    if (--rec.alive === 0) {
      forms.delete(token.form);
      rec.window = rec.evidence = null;
      recent.set(token.form, rec);
      if (recent.size > RETIRED) recent.delete(recent.keys().next().value);
    }
  }

  function sample(population, tick) {
    const families = new Map(), shares = new Map();
    for (const [key, rec] of forms) {
      if (key !== rec.root && !families.has(rec.root)) families.set(rec.root, new Map());
    }
    let living = 0, mixed = 0, assigned = 0;
    for (const b of population) {
      const token = live.get(b.id);
      if (!token) continue;
      living++;
      const a = token.ancestry;
      if (a.length > 2) mixed++;
      for (let i = 0; i < a.length; i += 2) {
        shares.set(a[i], (shares.get(a[i]) ?? 0) + a[i + 1]);
        assigned += a[i + 1];
      }
      const groups = families.get(token.root);
      if (groups) tally(groups, forms.get(token.form), token, b);
    }
    let sumSq = 0, peak = 0;
    for (const v of shares.values()) { sumSq += v * v; peak = Math.max(peak, v); }
    const report = {
      tick, living, mixed, pairedBirths, hybridBirths, founders: shares.size,
      effectiveFounders: sumSq ? assigned * assigned / sumSq : 0, topFounderShare: living ? peak / living : 0,
      unresolvedShare: living ? Math.max(0, 1 - assigned / living) : 0,
      branches: 0, replacements: 0, candidates: 0, evidence: [],
    };
    for (const groups of families.values()) {
      // Compare with the largest contemporary reproductive cohorts. Limit
      // comparisons even if a single founder produces thousands of variants.
      const cohorts = [...groups.values()];
      for (const g of cohorts) for (let i = 0; i < g.mean.length; i++) g.mean[i] /= g.n;
      cohorts.sort((a, b) => Number(b.example.depth > 0) - Number(a.example.depth > 0) ||
        b.n - a.n || a.example.form - b.example.form);
      const largest = cohorts.slice(0, 4);
      for (const g of cohorts) {
        if (!g.example.axes) continue;
        const other = largest.find(h => h !== g && multiple(axes(distances(g.mean, h.mean))));
        const result = evaluate(g, other, cohorts.length === 1, tick);
        g.rec.evidence = result;
        if (result.status === 'branch') report.branches++;
        else if (result.status === 'replacement') report.replacements++;
        else report.candidates++;
        report.evidence.push(result);
      }
    }
    report.evidence.sort(compareEvidence);
    report.evidence.length = Math.min(12, report.evidence.length);
    return report;
  }

  // A and B can both be shifted forms. If they are each other's best
  // comparison, keep both histories but display the pair only once.
  // Use the complete records, since the example list is capped at twelve.
  function branchPairs() {
    const pairs = new Map();
    for (const { evidence: e, window } of forms.values()) {
      if (e?.status !== 'branch') continue;
      const a = e.form, b = window.mode;
      const key = a < b ? a + '/' + b : b + '/' + a;
      const previous = pairs.get(key);
      if (!previous || compareEvidence(e, previous) < 0) pairs.set(key, e);
    }
    return pairs;
  }

  // The example animals can die while both forms keep reproducing. Expose
  // the two form IDs from the comparison window, independent of any example.
  function rangePairs() {
    const out = [];
    for (const e of branchPairs().values()) {
      const other = forms.get(e.form).window.mode;
      out.push([Math.min(e.form, other), Math.max(e.form, other)]);
    }
    return out;
  }

  function survey(report, tick) {
    if (!report || report.contrasts !== undefined || report.tick !== tick) return report;
    if (!report.branches) return { ...report, contrasts: 0 };
    const pairs = branchPairs();
    const evidence = [...pairs.values()].sort(compareEvidence).slice(0, 12);
    for (const e of report.evidence) {
      if (evidence.length === 12) break;
      if (e.status !== 'branch') evidence.push(e);
    }
    return { ...report, contrasts: pairs.size, evidence };
  }

  function inspect(id) {
    const t = live.get(id);
    if (!t) return null;
    const ancestry = [];
    let assigned = 0;
    for (let i = 0; i < t.ancestry.length; i += 2) {
      const share = t.ancestry[i + 1];
      ancestry.push({ root: t.ancestry[i], share });
      assigned += share;
    }
    return { id, root: t.root, parents: t.parents.slice(), ancestry,
      unresolvedShare: Math.max(0, 1 - assigned), generations: t.depth, evidence: forms.get(t.form).evidence };
  }

  function snapshot() {
    return structuredClone({ version: 1, live: [...live], forms: [...forms], recent: [...recent], hybridBirths, pairedBirths });
  }
  function restore(data) {
    if (data?.version !== 1) throw new Error('Unsupported descent snapshot');
    const saved = structuredClone(data);
    for (const [, token] of saved.live) checkProfile(token);
    live = new Map(saved.live);
    forms = new Map(saved.forms);
    recent = new Map(saved.recent);
    hybridBirths = saved.hybridBirths;
    pairedBirths = saved.pairedBirths;
  }
  // Only used while paused. Preserve Map iteration order without cloning
  // the entire pedigree or constructing a single population-sized string.
  function archive() {
    const meta = { version: 1, live: live.size, forms: forms.size, recent: recent.size, hybridBirths, pairedBirths };
    meta.frames = frameCount(meta);
    function* batches() {
      for (const table of [live, forms, recent]) {
        let entries = [];
        for (const entry of table) {
          entries.push(entry);
          if (entries.length === BATCH) {
            yield entries;
            entries = [];
          }
        }
        if (entries.length) yield entries;
      }
    }
    return { meta, batches };
  }
  async function restoreArchive(meta, read, living) {
    descentFrameCount(meta, living.size);
    async function table(size) {
      const result = new Map();
      while (result.size < size) {
        const entries = await read();
        valid(Array.isArray(entries) && entries.length === Math.min(BATCH, size - result.size));
        for (const entry of entries) {
          valid(Array.isArray(entry) && entry.length === 2);
          const [id, value] = entry;
          valid(Number.isSafeInteger(id) && id >= 0 && !result.has(id) && value && typeof value === 'object');
          result.set(id, value);
        }
      }
      return result;
    }
    const nextLive = await table(meta.live);
    const nextForms = await table(meta.forms);
    const nextRecent = await table(meta.recent);
    for (const [id, token] of nextLive) {
      checkProfile(token);
      valid(living.has(id) && token.id === id && nextForms.has(token.form));
    }
    for (const id of nextRecent.keys()) valid(!nextForms.has(id));
    live = nextLive;
    forms = nextForms;
    recent = nextRecent;
    hybridBirths = meta.hybridBirths;
    pairedBirths = meta.pairedBirths;
  }
  return { birth, death, sample, survey, rangePairs, inspect, snapshot, restore, archive, restoreArchive };
}
