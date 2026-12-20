#!/usr/bin/env node
// One complete checkpoint at a time. The normal review reader validates
// the archive, removes the step function and disposes the world after capture.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { leadingSource } from '../sim-server/public/observatory/abundance.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { buildReproductionIndex } from '../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';

const usage = `Usage: node scripts/audit-banks.mjs [--native-gpu] WORLD.ngz [WORLD.ngz ...]
One JSON line per Archipelago snapshot. Match seed, scale, tick, controls,
backend and map hash before comparing rules. IDs are local to a run.

Banks use the passage survey's initial, undepleted four-neighbor patches
(nutrient >= .58, nutrient × light >= .13614, area >= 40,000). Smaller
islands are separate from gaps. Gaps can support life. The patch hash
covers the ranked patch labels. Distance is the shortest wrapped gap
between closed grid cells. Routes and barriers may differ.

One vote per living body center. Neighbors include other centers within
45 world units, even across bank edges. This cannot measure suppressed
births. Diet is the viewer's leading lifetime gross source
(food includes seeds). No-intake animals are excluded from diet diversity.

Forms are inherited trait groups, including candidates. Branches are the
subset with branch evidence at the last descent survey. Neither is a species.
Effective counts = 1 / sum of squared shares. Pair overlap = sum of the
smaller share of each group (0 disjoint, 1 identical). Empty denominators
give null. Means weight eligible bank pairs equally. The passages field
reports actual pollen, landing and sprout events since its own start tick.`;

const divide = (a, b) => b ? a / b : null;

function effective(counts) {
  let total = 0, square = 0;
  for (const n of counts) { total += n; square += n * n; }
  return divide(total * total, square);
}

function overlap(a, b, na, nb) {
  if (!na || !nb) return null;
  let share = 0;
  for (const [id, n] of a) share += Math.min(n / na, (b.get(id) ?? 0) / nb);
  return Math.min(1, share);
}

// A horizontal run is a closed rectangle [left,right] × [row,row+1].
// Compare whole runs, including opposite edges. Diagonal contact has
// distance zero even though it does not join four-neighbor components.
function gap(a, b, { size: n, scaleX, scaleY, periodic }) {
  let best = Infinity;
  for (const u of a) for (const v of b) {
    let dy = Math.abs(u.row - v.row);
    if (periodic) dy = Math.min(dy, n - dy);
    dy = Math.max(0, dy - 1) * scaleY;
    if (dy * dy >= best) continue;
    let dx = Math.max(0, u.left - v.right, v.left - u.right);
    if (periodic) dx = Math.min(dx, n + u.left - v.right, n + v.left - u.right);
    best = Math.min(best, (dx * scaleX) ** 2 + dy * dy);
    if (!best) return 0;
  }
  return Math.sqrt(best);
}

function group() {
  return { cells: 0, living: 0, forms: new Map(), branches: new Map(), branchResidents: 0,
    diet: new Map(), neighbors: 0, sevenOrMore: 0 };
}

function geography(w, major, islands, gaps, banks) {
  const { size: n, scaleX, scaleY } = w.fluid;
  const row = Buffer.alloc(4 * n), hash = createHash('sha256');
  const runs = banks.map(() => []);
  for (let y = 0; y < n; y++) {
    let last = 0;
    for (let x = 0; x < n; x++) {
      const id = w.referenceBanks.patchAt((x + 0.5) * scaleX, (y + 0.5) * scaleY);
      row.writeInt32LE(id, x * 4);
      if (id > 0) {
        major.cells++;
        banks[id - 1].cells++;
        const list = runs[id - 1];
        if (id === last) list.at(-1).right++;
        else list.push({ row: y, left: x, right: x + 1 });
      } else (id ? islands : gaps).cells++;
      last = id;
    }
    hash.update(row);
  }
  return { runs, patchHash: hash.digest('hex') };
}

function add(g, form, branch, source, neighbors) {
  g.living++;
  g.neighbors += neighbors;
  if (neighbors >= 7) g.sevenOrMore++;
  g.forms.set(form, (g.forms.get(form) ?? 0) + 1);
  if (branch) {
    g.branchResidents++;
    g.branches.set(form, (g.branches.get(form) ?? 0) + 1);
  }
  if (source) g.diet.set(source, (g.diet.get(source) ?? 0) + 1);
}

function summarize(g, cellArea) {
  const area = g.cells * cellArea;
  const light = g.diet.get(1) ?? 0, food = g.diet.get(2) ?? 0, prey = g.diet.get(3) ?? 0;
  return {
    area, living: g.living, per40000: divide(g.living * 40000, area),
    meanNeighbors45: divide(g.neighbors, g.living), sevenOrMore: g.sevenOrMore,
    forms: g.forms.size, effectiveForms: effective(g.forms.values()),
    branches: g.branches.size, branchResidents: g.branchResidents, effectiveBranches: effective(g.branches.values()),
    diet: { light, food, prey, none: g.living - light - food - prey }, effectiveDiets: effective(g.diet.values()),
  };
}

function pairwise(banks, runs, fluid) {
  const pairs = [];
  for (let i = 0; i < banks.length; i++) for (let j = i + 1; j < banks.length; j++) {
    const a = banks[i], b = banks[j];
    const shared = map => {
      let n = 0;
      for (const id of a[map].keys()) if (b[map].has(id)) n++;
      return n;
    };
    const fed = g => (g.diet.get(1) ?? 0) + (g.diet.get(2) ?? 0) + (g.diet.get(3) ?? 0);
    pairs.push({
      a: i + 1, b: j + 1, gap: gap(runs[i], runs[j], fluid),
      sharedForms: shared('forms'), formOverlap: overlap(a.forms, b.forms, a.living, b.living),
      sharedBranches: shared('branches'),
      branchOverlap: overlap(a.branches, b.branches, a.branchResidents, b.branchResidents),
      dietOverlap: overlap(a.diet, b.diet, fed(a), fed(b)),
    });
  }
  return pairs;
}

function meanOverlap(pairs, key) {
  let sum = 0, eligible = 0, shared = 0;
  for (const p of pairs) if (p[key] !== null) {
    if (p[key] > 0) shared++;
    eligible++;
    sum += p[key];
  }
  return { eligible, shared, mean: divide(sum, eligible) };
}

export function auditBanks(w) {
  if (w.habitat !== 'archipelago' || !w.passages || !w.referenceBanks)
    throw new Error('An Archipelago save with a reference-bank passage survey is required.');
  const all = group(), major = group(), islands = group(), gaps = group();
  const banks = Array.from({ length: w.referenceBanks.count }, group);
  const { runs, patchHash } = geography(w, major, islands, gaps, banks);
  all.cells = w.fluid.size ** 2;
  // Use a private scratch key, never the live simulation's index.
  const population = w.population.slice();
  const index = buildReproductionIndex(population, population, {
    WORLD_WIDTH: w.width, WORLD_HEIGHT: w.height, GRID_CELL_SIZE: 45, EVOLUTION_RULES: w.rules,
  });
  const confirmed = new Map(), occupiedIslands = new Set();
  for (const body of population) {
    const center = body.getAveragePosition(), form = body.observation?.descent?.form;
    if (!Number.isFinite(center.x) || !Number.isFinite(center.y) || !Number.isSafeInteger(form))
      throw new Error('Missing live center or descent form for #' + body.id);
    const id = w.referenceBanks.patchAt(center.x, center.y);
    // Check the full archive, not the twelve example forms on the dashboard.
    if (!confirmed.has(form)) confirmed.set(form, w.descent.inspect(body.id)?.evidence?.status === 'branch');
    const branch = confirmed.get(form), source = leadingSource(body), near = index.countNearby(body, center, 45);
    add(all, form, branch, source, near);
    add(id > 0 ? major : id < 0 ? islands : gaps, form, branch, source, near);
    if (id > 0) add(banks[id - 1], form, branch, source, near);
    if (id < 0) occupiedIslands.add(id);
  }
  const area = w.fluid.scaleX * w.fluid.scaleY;
  const pairs = pairwise(banks, runs, w.fluid);
  const counts = banks.map(b => b.living);
  return {
    seed: w.seed, scale: w.scale, rules: w.rules, tick: w.tick, backend: w.fluid.backend, controls: { ...w.controls },
    patchHash, branchSurveyTick: w.divergence?.tick ?? null,
    all: summarize(all, area),
    major: {
      ...summarize(major, area), count: banks.length, occupied: counts.filter(Boolean).length,
      shareOfLiving: divide(major.living, all.living), largestShareOfMajor: divide(Math.max(0, ...counts), major.living),
      effectiveBanks: effective(counts), effectiveBanksByArea: effective(banks.map(b => b.cells)),
    },
    islands: { ...summarize(islands, area), count: w.referenceBanks.small, occupied: occupiedIslands.size },
    gaps: summarize(gaps, area),
    overlap: {
      forms: meanOverlap(pairs, 'formOverlap'), branches: meanOverlap(pairs, 'branchOverlap'),
      diets: meanOverlap(pairs, 'dietOverlap'),
    },
    passages: { start: w.passages.start, ...w.passages.bank },
    banks: banks.map((bank, i) => ({ id: i + 1, ...summarize(bank, area) })),
    pairs,
  };
}

export async function runBankAudit(args, report = console.log) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return report(usage);
  if (!positionals.length) throw new Error(usage);
  const options = {
    maxScale: MAX_HEADLESS_SCALE, gpu: values['native-gpu'] ? await nativeFlowProvider() : false,
    captureReview: auditBanks,
  };
  for (const path of positionals) {
    const data = await readWorld(path, undefined, options);
    report(JSON.stringify({ path, ...data }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runBankAudit(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
