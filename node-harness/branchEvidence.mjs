// Read-only audit of the observations stored in Neurogenesis/1 archives.
// Run in tick order. No engine imports, stepping, or mutable world state.
import { validFloorRecord } from '../sim-server/public/observatory/planFloor.mjs';
import { distances as gaps, profileSize } from '../sim-server/public/observatory/formProfile.mjs';
import { dimensions, populationLimit, dispersalLimit, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { ancestralRegionFrameCount } from '../sim-server/public/observatory/ancestralRegions.mjs';
import { TRACE_RULES } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { CLASP_RULES } from '../sim-server/public/full-sim/js/classes/claspGenes.mjs';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';

const MB = 1024 ** 2, VERSION = 'Neurogenesis/1';
const count = (n, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max;
function check(ok, message = 'Invalid or incomplete Neurogenesis archive') {
  if (!ok) throw new Error(message);
}

// Skip planes and opaque specimen graphs directly in the compressed stream.
// Only the header and the observational tables need to be decoded.
async function readArchive(chunks) {
  const input = chunks[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0);
  async function exact(n, skip = false) {
    const result = skip ? null : Buffer.allocUnsafe(n);
    for (let i = 0; i < n; ) {
      if (!buffer.length) {
        const next = await input.next();
        check(!next.done);
        buffer = next.value;
      }
      const size = Math.min(n - i, buffer.length);
      if (!skip) buffer.copy(result, i, 0, size);
      buffer = buffer.subarray(size);
      i += size;
    }
    return result;
  }
  async function frame(skip = false, limit = 16 * MB, required) {
    const length = (await exact(4)).readUInt32LE();
    check(length <= limit && (required === undefined || length === required));
    return exact(length, skip);
  }
  const h = JSON.parse(await frame(false, 32 * MB));
  const area = h.scale ** 2, plane = area * 96 ** 2 * 4;
  check(h.version === VERSION && ['CPU', 'WebGPU'].includes(h.backend) &&
    count(h.scale, MAX_HEADLESS_SCALE) && h.scale > 0 && count(h.bodies, populationLimit(area, h.rules ?? 1)) &&
    count(h.particles, 1200 * area) && count(h.motes, dispersalLimit(area, h.rules ?? 1)) &&
    count(h.donors, h.motes + h.bodies) && count(h.world.tick) &&
    h.state.simulationStep === h.world.tick && validFloorRecord(h.planFloor, h.rules, h.world.tick) &&
      h.bodies === dimensions(h.scale, h.rules ?? 1, h.habitat).founders + (h.planFloor?.introduced ?? 0) +
        h.world.births - h.world.deaths);
  check(h.rules >= 3 ? count(h.policyTemplates, h.motes) : h.policyTemplates === undefined);
  check(h.rules >= 58 ? count(h.dormantTemplates, h.policyTemplates) : h.dormantTemplates === undefined);
  const comparisonFrames = ancestralRegionFrameCount(h.ancestralRegions, h.bodies, h.motes, h);
  check(h.divergence.tick === h.world.tick && h.divergence.living === h.bodies,
    'Choose a checkpoint at the observation tick (every 120 ticks).');
  const planes = (h.backend === 'CPU' ? 15 : 10) + Number(h.rules >= TRACE_RULES);
  for (let i = 0; i < planes; i++) await frame(true, plane, plane);
  await frame(true, 8 * plane);
  check(h.rules >= CLASP_RULES ? count(h.clasps) : h.clasps===undefined);
  const opaque = Math.ceil(h.particles / 2048) + h.bodies + Math.ceil((h.clasps??0)/2048) + h.donors +
    2 * (h.policyTemplates ?? 0) + (h.dormantTemplates ?? 0);
  for (let i = 0; i < opaque; i++) await frame(true);
  for (let i = 0; i < h.motes; i += 2048) {
    const batch = JSON.parse(await frame());
    check(batch.length === Math.min(2048, h.motes - i));
    for (const m of batch) {
      check(m.kind === 'seed' || m.kind === 'pollen');
      if (m.kind === 'seed' || m.template !== undefined) await frame(true);
    }
  }
  let data;
  if (h.descent === undefined) {
    data = JSON.parse(await frame(false, 192 * MB));
    check(data.version === 1 && data.live.length === h.bodies && data.forms.length <= h.bodies);
  } else {
    const meta = h.descent;
    check(meta.version === 1 && meta.live === h.bodies && count(meta.forms, h.bodies) && count(meta.recent, 512));
    data = { live: [], forms: [] };
    let frames = 0;
    for (const table of ['live', 'forms', 'recent']) {
      for (let i = 0; i < meta[table]; i += 2048) {
        const rows = JSON.parse(await frame());
        check(rows.length === Math.min(2048, meta[table] - i));
        if (table !== 'recent') data[table].push(...rows);
        frames++;
      }
    }
    check(frames === meta.frames);
  }
  for (let i = 0; i < comparisonFrames; i++) await frame(true);
  check((await frame(false, 128)).toString() === VERSION && !buffer.length && (await input.next()).done);
  return { h, live: data.live, forms: data.forms };
}

// The two largest domain gaps must both reach one.
const passes = (value, threshold = 1) => value >= threshold - 1e-10;
const second = scores => scores.slice().sort((a, b) => b - a)[1];
const pairKey = (a, b) => a < b ? a + '/' + b : b + '/' + a;
function compare(a, b, history) {
  const scores = gaps(a.mean, b.mean);
  check(passes(second(scores)), 'Archived comparison fails the two-domain screen');
  // Delete each individual in turn, holding the two form assignments fixed.
  let minimum = Infinity;
  for (const [group, other] of [[a, b], [b, a]]) {
    for (const traits of group.traits) {
      const mean = group.sum.map((v, i) => (v - traits[i]) / (group.n - 1));
      minimum = Math.min(minimum, second(gaps(mean, other.mean)));
    }
  }
  const children = history.children.get(pairKey(a.id, b.id));
  return {
    forms: [a.id, b.id], root: a.root, living: [a.n, b.n], births: [a.births, b.births],
    depth: [a.depth, b.depth], gaps: scores, minimumAfterDeletion: minimum,
    sharedMaternalRoot: [...a.maternal].some(id => b.maternal.has(id)),
    pairedChildrenSeen: children?.length ?? 0, exampleChild: children?.[0] ?? null,
  };
}

function sample({ h, live, forms }, history, details) {
  const tick = h.world.tick, size = profileSize(h.rules);
  const groups = new Map();
  for (const [id, r] of forms) {
    check(count(id) && !groups.has(id) && count(r.births) && count(r.root));
    groups.set(id, { id, root: r.root, births: r.births, record: r, n: 0, depth: 0,
      traits: [], sum: Array(size).fill(0), maternal: new Set(), members: new Set() });
  }
  const paired = [];
  for (const [id, token] of live) {
    const g = groups.get(token.form);
    check(count(id) && token.id === id && g && token.root === g.root && !g.members.has(id) &&
      token.traits.length === size && token.traits.every(Number.isFinite));
    const prior = history.ids.get(id);
    check(prior === undefined || prior === g.id, 'A body changed form. Check the archive sequence.');
    if (prior === undefined && token.parents.length === 2) paired.push([id, ...token.parents]);
    history.ids.set(id, g.id);
    g.members.add(id);
    g.maternal.add(token.maternalRoot);
    g.traits.push(token.traits);
    g.depth = Math.max(g.depth, token.depth);
    for (let i = 0; i < size; i++) g.sum[i] += token.traits[i];
    g.n++;
  }
  // An observed pair of parent IDs is stronger evidence than a form's broad
  // crossings counter. Missing parents make this a lower bound.
  for (const [child, mother, father] of paired) {
    const a = history.ids.get(mother), b = history.ids.get(father);
    if (a === undefined || b === undefined || a === b) continue;
    const key = pairKey(a, b);
    if (!history.children.has(key)) history.children.set(key, []);
    history.children.get(key).push(child);
  }
  for (const g of groups.values()) {
    check(g.n && g.n === g.record.alive);
    g.mean = g.sum.map(x => x / g.n);
  }
  const labels = new Map(), pairs = new Map(), roots = new Set();
  let members = 0, reentries = 0, baselineComparisons = 0;
  for (const a of groups.values()) {
    const { evidence, window, history: changes } = a.record;
    if (evidence?.status !== 'branch') continue;
    const b = groups.get(window?.mode);
    check(b && b !== a && a.root === b.root && a.n >= 2 && b.n >= 2 && a.depth >= 2 && b.depth >= 1 &&
      window.tick < tick && a.births > window.births && b.births > window.other &&
      b.members.has(evidence.comparison.id), 'Inconsistent archived branch evidence');
    labels.set(a.id, b.id);
    members += a.n;
    roots.add(a.root);
    if (b.id === a.root) baselineComparisons++;
    if (changes.filter(x => x.status === 'branch').length > 1) reentries++;
    const key = pairKey(a.id, b.id);
    if (!pairs.has(key)) pairs.set(key, compare(a, b, history));
  }
  const rows = [...pairs.values()];
  const tally = predicate => rows.filter(predicate).length;
  const report = {
    tick, living: live.length, archivedCount: h.divergence.branches, labeledForms: labels.size,
    labeledMembers: members, referenceFamilies: roots.size, baselineComparisons, reentries,
    contrasts: pairs.size, reciprocalDuplicates: labels.size - pairs.size,
    atLeastFiveEach: tally(p => Math.min(...p.living) >= 5),
    stricterGap: tally(p => passes(second(p.gaps), 1.2)),
    stableAfterDeletion: tally(p => Math.min(...p.living) >= 3 && passes(p.minimumAfterDeletion)),
    sharedMaternalRoot: tally(p => p.sharedMaternalRoot),
    withPairedChildren: tally(p => p.pairedChildrenSeen > 0),
    pairedChildrenSeen: rows.reduce((n, p) => n + p.pairedChildrenSeen, 0),
    ...(details && { comparisons: rows }),
  };
  return { tick, labels, pairs, groups, report };
}

function persistence(before, now, details) {
  let retainedLabels = 0, livingForms = 0, members = 0, sameIndividuals = 0;
  for (const [id, old] of before.labels) {
    const g = now.groups.get(id);
    if (!g) continue;
    livingForms++;
    if (now.labels.has(id)) retainedLabels++;
    members += g.n;
    for (const i of g.members) if (old.has(i)) sameIndividuals++;
  }
  let bothLiving = 0, bothAddedBirths = 0, sameContrast = 0, retainedWithBirths = 0;
  const comparisons = [];
  for (const [key, pair] of before.pairs) {
    const [a, b] = pair.forms.map(id => now.groups.get(id));
    const alive = Boolean(a && b);
    const added = alive && a.births > pair.births[0] && b.births > pair.births[1];
    const retained = now.pairs.has(key);
    if (alive) bothLiving++;
    if (added) bothAddedBirths++;
    if (retained) sameContrast++;
    if (added && retained) retainedWithBirths++;
    if (details) comparisons.push({ forms: pair.forms, alive, added, retained });
  }
  return {
    from: before.tick, to: now.tick, initialLabels: before.labels.size, livingForms, retainedLabels,
    members, sameIndividuals, newIndividuals: members - sameIndividuals,
    initialContrasts: before.pairs.size, bothLiving, bothAddedBirths, sameContrast, retainedWithBirths,
    ...(details && { comparisons }),
  };
}

export async function branchEvidence(streams, { details = false } = {}) {
  const history = { ids: new Map(), children: new Map() };
  const past = [], samples = [], intervals = [];
  let run;
  for await (const compressed of streams) {
    const archive = await pipeline(compressed, createGunzip({ chunkSize: 256 * 1024 }), readArchive);
    const { seed, habitat, backend, scale, rules = 1, world } = archive.h;
    const identity = { seed, habitat, backend, scale, rules };
    run ??= identity;
    check(JSON.stringify(run) === JSON.stringify(identity) && world.tick > (past.at(-1)?.tick ?? -1),
      'Use checkpoints from one run in strictly increasing tick order.');
    const now = sample(archive, history, details);
    if (archive.h.planFloor) now.report.planFloor = archive.h.planFloor;
    samples.push(now.report);
    for (const before of past) intervals.push(persistence(before, now, details));
    // Keep the observed birth counters and member IDs, never earlier trait arrays.
    const labels = new Map([...now.labels.keys()].map(id => [id, now.groups.get(id).members]));
    past.push({ tick: now.tick, labels, pairs: now.pairs });
  }
  return { run, samples, intervals };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const files = args.filter(s => s !== '--details');
  check(files.length, 'Usage: node node-harness/branchEvidence.mjs [--details] earlier.ngz [later.ngz ...]');
  // Open one file at a time, including when an earlier archive is invalid.
  function* inputs() {
    for (const file of files) yield createReadStream(file, { highWaterMark: 256 * 1024 });
  }
  console.log(JSON.stringify(await branchEvidence(inputs(), { details: args.includes('--details') }), null, 2));
}
