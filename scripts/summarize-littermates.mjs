// node scripts/summarize-littermates.mjs tracked.json
// Read a single complete admission window from track-littermates.mjs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';

function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  }
  return groups;
}

// The tracker stops sampling on death. Keep the last living record, even
// when lastAge is zero. A brood can include several direct children or
// create a seed that never sprouts. Recorded children also include pollen
// parenthood, and only count admissions while the parent was alive.
function outcomes(rows, age) {
  const sum = f => rows.reduce((s, row) => s + f(row), 0);
  const n = rows.length;
  const survived = sum(r => r.lastAge === age);
  const withChildren = sum(r => r.children > 0);
  const withBroods = sum(r => r.broods > 0);
  const children = sum(r => r.children);
  const broods = sum(r => r.broods);
  const mean = total => n ? total / n : null;
  return {
    n, seeds: sum(r => r.seed), survived, withChildren, withBroods, children, broods,
    survival: mean(survived), childRate: mean(withChildren), broodRate: mean(withBroods),
    meanChildren: mean(children), meanBroods: mean(broods), meanLastAge: mean(sum(r => r.lastAge)),
  };
}

function describe(rows, age, areas) {
  const byFrame = records => Array.from(group(records, r => r.frame), ([frame, members]) =>
    ({ frame, ...outcomes(members, age) })).sort((a, b) => a.frame - b.frame);
  const byOrgans = records => Object.fromEntries(Array.from(group(records, r => {
    if (typeof r.mix !== 'string' || !r.mix.length) return 'unknown';
    const fang = r.mix.includes(String(NodeType.PREDATOR));
    const collector = r.mix.includes(String(NodeType.PHOTOSYNTHETIC));
    return fang ? (collector ? 'both' : 'fang') : (collector ? 'collector' : 'neither');
  }), ([key, group]) => [key, outcomes(group, age)]));
  const regions = Array.from(group(rows, r => r.region ?? null), ([region, members]) => ({
    region, name: areas[region] ?? null, ...outcomes(members, age), byFrame: byFrame(members), byOrgans: byOrgans(members),
  })).sort((a, b) => (a.region ?? Infinity) - (b.region ?? Infinity));
  return { ...outcomes(rows, age), byFrame: byFrame(rows), byOrgans: byOrgans(rows), regions };
}

// One comparison per direct birth event, irrespective of brood size.
// Siblings can land in different regions. Do not condition on where they
// landed or survived. Tied extremes each contribute one side's mean.
function compare(direct, age) {
  const events = [];
  let parents = 0, singletons = 0, multiple = 0;
  for (const [parent, offspring] of group(direct, r => r.parent)) {
    if (parent == null) continue;
    const before = events.length;
    for (const [born, siblings] of group(offspring, r => r.born)) {
      if (siblings.length === 1) { singletons++; continue; }
      multiple++;
      const sizes = group(siblings, r => r.frame);
      if (sizes.size < 2) continue;
      function side(frame) {
        const rows = sizes.get(frame);
        return { frame, ids: rows.map(r => r.id), ...outcomes(rows, age) };
      }
      events.push({ parent, born, smaller: side(Math.min(...sizes.keys())), larger: side(Math.max(...sizes.keys())) });
    }
    if (events.length > before) parents++;
  }
  const n = events.length;
  const metrics = {};
  for (const key of ['survival', 'childRate', 'broodRate', 'meanChildren', 'meanBroods', 'meanLastAge']) {
    let small = 0, large = 0, higher = 0, lower = 0;
    for (const { smaller, larger } of events) {
      small += smaller[key];
      large += larger[key];
      if (larger[key] > smaller[key]) higher++;
      if (larger[key] < smaller[key]) lower++;
    }
    metrics[key] = {
      smaller: n ? small / n : null, larger: n ? large / n : null,
      largerHigher: higher, largerLower: lower, tied: n - higher - lower,
    };
  }
  return { n, parents, singletons, multiple, metrics, events };
}

// This comparison is descriptive only. Parents and birthplaces can
// differ between groups. A missing parental genome cannot be inferred
// from the number of cells still attached to that parent at birth.
function change(row) {
  if (!count(row.parentFrame) || row.parentFrame === 0) return 'unknown';
  if (row.frame === row.parentFrame) return 'same';
  return row.frame < row.parentFrame ? 'smaller' : 'larger';
}

const count = n => Number.isSafeInteger(n) && n >= 0;
export function summarizeLittermates({ seed, scale, rules, start, end, window, age, areas = [], cohort }) {
  assert.ok(count(start) && count(window) && window > 0 && count(age) && age > 0 &&
    end === start + window + age, 'Expected a complete follow-up window');
  const seen = new Set();
  for (const r of cohort) {
    assert.ok(count(r.id) && !seen.has(r.id), 'Invalid or repeated animal ID');
    seen.add(r.id);
    assert.ok(count(r.born) && r.born > start && r.born <= start + window &&
      count(r.lastAge) && r.lastAge <= age, 'Observation outside window');
    assert.ok(count(r.frame) && r.frame > 0 && count(r.children) && count(r.broods) &&
      typeof r.seed === 'boolean' && (r.parent == null || count(r.parent)), 'Invalid littermate record');
  }
  const direct = cohort.filter(row => !row.seed);
  const byFrameChange = Object.fromEntries(Array.from(group(direct, change),
    ([key, rows]) => [key, outcomes(rows, age)]));
  return {
    seed, scale, rules, start, end, window, age,
    all: describe(cohort, age, areas),
    direct: { ...describe(direct, age, areas), byFrameChange },
    pairs: compare(direct, age),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) throw Error('Expected a JSON file from track-littermates.mjs');
  const data = JSON.parse(await readFile(process.argv[2], 'utf8'));
  console.log(JSON.stringify(summarizeLittermates(data), null, 2));
}
