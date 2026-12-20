// Read the JSONL produced by audit-acquisition.mjs --film. Each input file
// is a separate cohort. Never join identical animal IDs across different runs.
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { dimensions } from '../sim-server/public/observatory/dimensions.mjs';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

const arms = ['acquired', 'earlier', 'acquiredScramble', 'earlierScramble',
  'acquiredBlank', 'earlierBlank', 'noRecoil', 'online'];
const contrasts = [
  ['acquired', 'earlier'], ['acquiredScramble', 'earlierScramble'], ['acquiredBlank', 'earlierBlank'],
  ['acquired', 'acquiredScramble'], ['acquired', 'acquiredBlank'],
  ['earlier', 'earlierScramble'], ['earlier', 'earlierBlank'],
  ['acquired', 'noRecoil'], ['online', 'acquired'], ['online', 'earlier'],
];

function arm({ policy, vision, noRecoil }) {
  assert.ok(['online', 'acquired', 'earlier'].includes(policy) &&
    ['accurate', 'scramble', 'blank'].includes(vision) && typeof noRecoil === 'boolean' &&
    (!noRecoil || (policy === 'acquired' && vision === 'accurate')) &&
    (policy !== 'online' || vision === 'accurate'), 'Unknown trial arm');
  if (noRecoil) return 'noRecoil';
  return policy + (vision === 'accurate' ? '' : vision === 'blank' ? 'Blank' : 'Scramble');
}

// These are end-of-tick observations, after feeding, particle drift and reef
// resolution. Even a negative edge gap does not establish a paid bite.
function mouthGap({ cells, food: [x, y, radius] }, { width, height }) {
  assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(radius) && radius > 0,
    'Invalid particle geometry');
  let gap = Infinity;
  for (const [type, mx, my, r] of cells) {
    if (type !== NodeType.EATER) continue;
    assert.ok(Number.isFinite(mx) && Number.isFinite(my) && Number.isFinite(r) && r > 0,
      'Invalid mouth geometry');
    gap = Math.min(gap, Math.hypot(wrapDelta(mx - x, width), wrapDelta(my - y, height)) - r - radius);
  }
  return gap === Infinity ? null : gap;
}

function measure(row, world, kind) {
  const { start, ticks, target, plankton, detritus, motorCost, death, impulses, suppressed } = row;
  const { initialReserve, initialCapacity, finalReserve, finalCapacity } = row;
  const { frames, caught, gained, rewired } = target;
  assert.ok(Array.isArray(frames) && frames.length === ticks, 'Expected a complete --film trial');
  assert.ok(Number.isSafeInteger(impulses) && impulses >= 0 && Number.isSafeInteger(suppressed) &&
    suppressed >= 0 && (row.noRecoil ? impulses === 0 : suppressed === 0), 'Invalid recoil counts');
  for (const value of [motorCost, gained, plankton.energy, detritus.energy])
    assert.ok(Number.isFinite(value) && value >= 0, 'Invalid energy ledger');
  for (const tick of [death, caught, rewired, plankton.first, detritus.first])
    assert.ok(tick === null || (Number.isSafeInteger(tick) && tick > start && tick <= start + ticks),
      'Event outside trial window');
  for (const meal of [plankton, detritus])
    assert.ok((meal.first !== null) === (meal.energy > 0) &&
      (meal.first === null || death === null || meal.first <= death),
      'Inconsistent loose-food ledger');
  const firstLoose = Math.min(plankton.first ?? Infinity, detritus.first ?? Infinity);
  const loose = plankton.energy + detritus.energy;
  const hasSamples = 'loose' in frames[0];
  const validReserve = (reserve, capacity) =>
    Number.isFinite(reserve) && Number.isFinite(capacity) && capacity > 0;
  if (hasSamples || initialReserve !== undefined || finalReserve !== undefined)
    assert.ok(validReserve(initialReserve, initialCapacity) && (death === null
      ? validReserve(finalReserve, finalCapacity) : finalReserve === null && finalCapacity === null),
    'Invalid reserve endpoints');
  const gaps = [];
  let firstMeal = null, amount = 0, lost = null, noMouth = 0, closest = null;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    assert.equal(f.tick, start + i + 1, 'Missing or out-of-order film frame');
    assert.ok(Number.isFinite(f.meal) && f.meal >= 0, 'Invalid target payment');
    if (f.meal > 0) {
      firstMeal ??= f.tick;
      amount += f.meal;
    }
    const dead = death !== null && f.tick >= death;
    assert.equal(f.cells.length === 0, dead, 'Inconsistent death and film');
    // Older films recorded only target payments and trial-wide balances.
    // Never interpolate the other meals or reserves between endpoints.
    if (hasSamples) {
      const prev = i ? frames[i - 1].loose : 0;
      assert.ok(Number.isFinite(f.loose) && f.loose >= prev &&
        f.loose - prev + 1e-8 >= f.meal && (f.loose > 0) === (f.tick >= firstLoose) &&
        (death === null || f.tick <= death || f.loose === prev), 'Inconsistent cumulative loose intake');
      assert.ok(dead ? f.reserve === null && f.capacity === null : validReserve(f.reserve, f.capacity),
        'Invalid reserve sample');
    } else assert.ok(!('loose' in f || 'reserve' in f || 'capacity' in f), 'Incomplete film samples');
    // The witness follows one exact object. Preserve all its receipts, but
    // never use a pose at or after the first payment to explain approach.
    if (dead || firstMeal !== null || lost !== null) continue;
    if (f.food === null) {
      lost = f.tick;
      continue;
    }
    const gap = mouthGap(f, world);
    if (gap === null) { noMouth++; continue; }
    gaps[i] = gap;
    if (!closest || gap < closest.gap) closest = { tick: f.tick, gap };
  }
  if (hasSamples) {
    const last = frames.at(-1);
    assert.ok(Math.abs(last.loose - loose) <= 1e-8 * Math.max(1, loose), 'Loose intake disagrees with film');
    assert.ok(last.reserve === finalReserve && last.capacity === finalCapacity, 'Reserve disagrees with film');
  }
  assert.equal(firstMeal, caught, 'First target payment disagrees with film');
  const source = row[kind];
  assert.ok(Math.abs(amount - gained) <= 1e-8 * Math.max(1, gained) &&
    gained <= source.energy + 1e-8 &&
    (caught === null || (source.first !== null && source.first <= caught &&
      (death === null || caught <= death) && lost === null)),
    'Inconsistent target receipts');
  return { caught, gained, loose, otherLoose: Math.max(0, loose - gained),
    initialReserve, initialCapacity, finalReserve, finalCapacity, motorCost, impulses, suppressed,
    firstLoose: Number.isFinite(firstLoose) ? firstLoose : null, death, rewired, lost,
    noMouth, closest: caught === null ? closest : null, gaps };
}

const mean = (sum, n) => n ? sum / n : null;
function totals(trials, name, start) {
  let n = 0, captures = 0, looseHits = 0, loose = 0, gained = 0, motorCost = 0, impulses = 0, suppressed = 0;
  let hitTime = 0, catchTime = 0, deaths = 0, lost = 0, rewired = 0, gap = 0, measuredMisses = 0;
  for (const trial of trials) {
    const a = trial[name];
    if (!a) continue; // Online runs once per animal, at the original key.
    n++;
    if (a.caught !== null) { captures++; catchTime += a.caught - start; }
    if (a.firstLoose !== null) { looseHits++; hitTime += a.firstLoose - start; }
    if (a.closest) { measuredMisses++; gap += a.closest.gap; }
    if (a.death !== null) deaths++;
    if (a.lost !== null) lost++;
    if (a.rewired !== null) rewired++;
    loose += a.loose;
    gained += a.gained;
    motorCost += a.motorCost;
    impulses += a.impulses;
    suppressed += a.suppressed;
  }
  return { n, captures, gained, looseHits, loose, motorCost, impulses, suppressed, deaths, lost, rewired,
    meanFirstLoose: mean(hitTime, looseHits), meanFirstTarget: mean(catchTime, captures),
    measuredMisses, meanMissGap: mean(gap, measuredMisses) };
}

// A shorter follow-up gives fewer chances to approach. Compare two misses
// only over frames in which both forks have the target AND a living mouth.
function sharedGap(a, b) {
  let x = Infinity, y = Infinity;
  for (let i = 0; i < Math.min(a.gaps.length, b.gaps.length); i++) {
    if (a.gaps[i] === undefined || b.gaps[i] === undefined) continue;
    x = Math.min(x, a.gaps[i]);
    y = Math.min(y, b.gaps[i]);
  }
  return x === Infinity ? null : x - y;
}

function paired(trials, left, right) {
  let n = 0, leftOnly = 0, rightOnly = 0, both = 0, hitBoth = 0;
  let loose = 0, motorCost = 0, gained = 0, firstLoose = 0, firstTarget = 0;
  let missPairs = 0, gap = 0, leftCloser = 0, rightCloser = 0;
  for (const trial of trials) {
    const a = trial[left], b = trial[right];
    if (!a || !b) continue;
    n++;
    loose += a.loose - b.loose;
    motorCost += a.motorCost - b.motorCost;
    gained += a.gained - b.gained;
    if (a.firstLoose !== null && b.firstLoose !== null) {
      hitBoth++;
      firstLoose += a.firstLoose - b.firstLoose;
    }
    if (a.caught !== null && b.caught !== null) {
      both++;
      firstTarget += a.caught - b.caught;
    } else if (a.caught !== null) leftOnly++;
    else if (b.caught !== null) rightOnly++;
    else {
      const d = sharedGap(a, b);
      if (d === null) continue;
      missPairs++;
      gap += d;
      if (d < 0) leftCloser++;
      if (d > 0) rightCloser++;
    }
  }
  return { n, leftOnly, rightOnly, both, neither: n - leftOnly - rightOnly - both,
    meanLoose: mean(loose, n), meanGained: mean(gained, n), meanMotorCost: mean(motorCost, n),
    hitBoth, meanFirstLoose: mean(firstLoose, hitBoth), meanFirstTarget: mean(firstTarget, both),
    missPairs, meanMissGap: mean(gap, missPairs), leftCloser, rightCloser };
}

function summarize(trials, start) {
  return {
    arms: Object.fromEntries(arms.map(name => [name, totals(trials, name, start)])),
    paired: Object.fromEntries(contrasts.map(([a, b]) => [a + '-' + b, paired(trials, a, b)])),
  };
}

// Consume one large film row at a time. Retain only the measured gap per
// observable tick until both the per-animal and seed comparisons are done.
export async function summarizeAcquisition(records, { only, replay = false } = {}) {
  assert.ok(!replay || Number.isSafeInteger(only), 'Choose one animal for replay');
  let header, world;
  const subjects = new Map();
  for await (const row of records) {
    if (!header) {
      header = row;
      const { cohort, repeats, ticks, start, seed, scale, rules, initial, end } = row;
      assert.ok(!row.screen && Array.isArray(cohort) && Number.isSafeInteger(repeats) && repeats > 0 &&
        Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(start) && start >= 0 &&
        Number.isSafeInteger(seed) && rules >= 111 && initial && end, 'Expected an acquisition film header');
      world = dimensions(scale, rules);
      for (const item of cohort) {
        assert.ok(Number.isSafeInteger(item.id) && item.first?.tick === start + 1 &&
          ['plankton', 'detritus'].includes(item.first.kind) && !subjects.has(item.id),
          'Invalid or duplicate enrollment');
        subjects.set(item.id, { ...item, runs: new Map() });
      }
      if (only !== undefined) {
        assert.ok(subjects.has(only), 'Requested animal outside cohort');
        for (const id of subjects.keys()) if (id !== only) subjects.delete(id);
      }
      continue;
    }
    const { id } = row, name = arm(row);
    if (only !== undefined && id !== only && header.cohort.some(item => item.id === id)) continue;
    // Online records the full seed. Trial zero uses its 32-bit motor key.
    const key = name === 'online' ? row.key >>> 0 : row.key;
    assert.ok(subjects.has(id) && row.initial === header.initial && row.ticks === header.ticks &&
      row.start === header.start && Number.isSafeInteger(key), 'Foreign trial or inconsistent checkpoint');
    const { runs, first } = subjects.get(id);
    if (!runs.has(key)) runs.set(key, { key });
    const trial = runs.get(key);
    assert.ok(!trial[name], 'Duplicate ' + name + ' arm for #' + id + ' key ' + key);
    if (name === 'online') assert.ok(row.key === header.seed && row.endHash === header.end, 'Online sham mismatch');
    trial[name] = measure(row, world, first.kind);
    if (replay) trial[name].frames = row.target.frames;
  }
  assert.ok(header, 'Empty acquisition film');
  const { cohort, ...metadata } = header;
  const animals = [];
  for (const { runs, ...item } of subjects.values()) {
    const trials = [];
    for (let i = 0; i < header.repeats; i++) {
      const key = (header.seed + Math.imul(i, 0x9e3779b9)) >>> 0;
      const trial = runs.get(key);
      for (const name of arms) {
        if (name === 'online' && i) continue;
        assert.ok(trial?.[name], 'Missing ' + name + ' arm for #' + item.id + ' key ' + key);
      }
      trials.push(trial);
    }
    assert.equal(runs.size, trials.length, 'Unexpected exploration key for #' + item.id);
    animals.push({ ...item, ...summarize(trials, header.start), trials });
  }
  const all = animals.flatMap(a => a.trials);
  const report = summarize(all, header.start);
  for (const trial of all) for (const name of arms) if (trial[name]) delete trial[name].gaps;
  return { ...metadata, enrolled: cohort.length, analyzed: animals.length, ...report, animals };
}

export async function comparisonPage(records, only) {
  const { seed, rules, scale, start, ticks, history, animals } =
    await summarizeAcquisition(records, { only, replay:true });
  const { id, first, trials } = animals[0];
  const { width, height } = dimensions(scale, rules);
  for (const trial of trials) for (const name of arms) {
    if (!trial[name]) continue;
    for (const { cells, links, food } of trial[name].frames) {
      assert.ok(cells.every(p => p.length === 4 && p.every(Number.isFinite) && p[3] > 0) &&
        links.every(pair => pair.length === 2 && pair.every(i => Number.isInteger(i) && i >= 0 && i < cells.length)) &&
        (food === null || food.length === 3 && food.every(Number.isFinite) && food[2] > 0),
        'Invalid recorded geometry');
    }
  }
  const data = JSON.stringify({ seed, rules, scale, start, ticks, history, width, height,
    mouth:NodeType.EATER, eye:NodeType.EYE, motors:[NodeType.JET,NodeType.SWIMMER],
    id, kind:first.kind, trials }).replaceAll('<', '\\u003c');
  const page = await readFile(new URL('./compare-acquisition.html', import.meta.url), 'utf8');
  return page.replace('<!--recording-->', () => data);
}

async function* readFilm(file) {
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of lines) if (line.trim()) yield JSON.parse(line);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { help: { type: 'boolean' }, only: { type: 'string' }, html: { type:'boolean' } } });
  if (values.help || !positionals.length) {
    console.error(`node scripts/summarize-acquisition.mjs [--only ID] FILM.jsonl [...]
One JSON report per audit-acquisition --film file. Use --only for a film recorded with --only.
Use --only ID --html with one film to write a standalone comparison to stdout.
Each animal has one online sham and seven arms per key. Arms sum gross energy.
Paired means are left minus right for matched keys. Online uses the original key only.
Capture = first payment from the enrolled object. Gained = all payments from it.
Loose = all plankton + detritus. Motor cost covers jets and swimmers.
First times average ticks from start among hits. Per-trial event times are absolute ticks.
Miss gap = smallest signed mouth-to-food rim gap in observed end poses, in world units.
Paired gaps require both misses and jointly visible geometry. Lost = disappeared before capture or death.
Death and disappearance remain in capture denominators. Replicates share animals and ecology.`);
    if (!values.help) process.exitCode = 1;
  } else if (values.html) {
    assert.equal(positionals.length, 1, 'Use one film per comparison');
    process.stdout.write(await comparisonPage(readFilm(positionals[0]), Number(values.only)));
  } else {
    for (const file of positionals) {
      const only = values.only === undefined ? undefined : Number(values.only);
      const report = await summarizeAcquisition(readFilm(file), { only });
      console.log(JSON.stringify(report));
    }
  }
}
