#!/usr/bin/env node
// Each file has cumulative counters and only the poses observed since the
// previous file. Use the last counters, checking the entire frame sequence.
// FORK_LINE=17/253 follows seed 17, organism 253. FORK_ATLAS=out.svg
// renders examples, optionally selected via FORK_EXAMPLES=17/253,17/525,17/573.
// To compare relatives still alive at one tick pass SAVE.ngz ID ID ID.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

function survey(dir) {
  const files = readdirSync(dir).filter(f => /^\d+\.json$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b));
  assert.ok(files.length, dir);
  const poses = new Map();
  let last;
  for (const file of files) {
    const r = JSON.parse(readFileSync(dir + '/' + file, 'utf8'));
    const prior = last?.tick ?? 0;
    assert.ok(r.tick === parseInt(file) && r.tick > prior && r.tick <= prior + 600);
    assert.equal(r.founders + r.births - r.deaths, r.pop);
    if (last) for (const k of ['rules', 'scale', 'seed', 'habitat', 'controller']) assert.equal(r[k], last[k]);
    for (const frame of r.frames) {
      assert.ok(frame.tick > prior && frame.tick <= r.tick);
      assert.equal(frame.cells.filter(p => p.junction).length, frame.live);
      const group = poses.get(frame.id) ?? [];
      group.push(frame);
      poses.set(frame.id, group);
    }
    last = r;
  }
  const { carriers, seed, rules, tick, births, physics, pop, seconds, cellTicks } = last;
  const byId = new Map(carriers.map(b => [b.id, b]));
  assert.equal(byId.size, carriers.length);
  const children = [];
  for (const b of carriers) {
    assert.equal(poses.get(b.id)?.[0].tick, b.born);
    assert.ok(b.liveTicks <= (b.died ?? tick + 1) - b.born);
    assert.ok(b.loci.length && b.loci.every(l => typeof l === 'string'));
    assert.equal(b.loci.length, b.forks);
    assert.equal(b.peakDepth, Math.max(...poses.get(b.id).map(f => f.depth)));
    for (const child of b.children) {
      const row = byId.get(child.id);
      assert.equal(child.carries, !!row);
      assert.equal(child.shared, b.loci.filter(l => row?.loci.includes(l)).length);
      if (!child.pollen) children.push(child);
    }
  }
  const mutations = carriers.filter(b => b.mutation);
  const followed = mutations.filter(b => tick - b.born >= 1200);
  console.log(JSON.stringify({
    seed, rules, tick, births, pop, physics, mutations: mutations.length,
    bornToCarriers: children.length, sharedLocus: children.filter(c => c.shared).length,
    furtherMutations: children.filter(c => c.shared && byId.get(c.id).mutation).length,
    repeated: mutations.filter(b => b.mutation.copies > 1).length,
    bothSides: mutations.filter(b => b.mutation.sides === 2).length,
    newNested: mutations.filter(b => b.mutation.depth > 1).length,
    mutantParents: mutations.filter(b => b.children.length).length,
    transmitted: mutations.filter(b => b.children.some(c => !c.pollen &&
      byId.get(c.id)?.loci.some(l => l.startsWith('locus/' + b.id + '/')))).length,
    followed: followed.length, survived1200: followed.filter(b => !b.died || b.died - b.born > 1200).length,
    carriers: carriers.length, expressed: carriers.filter(b => b.liveTicks).length,
    liveNested: carriers.filter(b => b.peakDepth > 1).length,
    stillAlive: carriers.filter(b => !b.died).length, stillIntact: carriers.filter(b => !b.died && b.live).length,
    elapsed: seconds, ticksPerSecond: tick / seconds, cellsPerSecond: cellTicks / seconds,
  }));
  return carriers.map(b => ({ ...b, seed, until: tick, poses: poses.get(b.id) }));
}

// Track the complete set of new junctions, even if later children add
// their own. Skip pollen crosses. A similar-looking unrelated plan or a
// point that survives without the fork cannot keep a chain going.
function directLine(rows, start) {
  const first = rows.find(b => b.seed + '/' + b.id === start);
  assert.ok(first?.mutation, 'Start with a new mutation');
  const loci = first.loci.filter(l => l.startsWith('locus/' + first.id + '/'));
  assert.equal(loci.length, first.mutation.copies);
  const paths = new Map();
  for (const row of rows) {
    if (row.seed !== first.seed || (row !== first && (row.pollen != null || !paths.has(row.parent)))) continue;
    if (!loci.every(l => row.loci.includes(l))) continue;
    paths.set(row.id, [...(row === first ? [] : paths.get(row.parent)), row]);
  }
  const lines = [...paths.values()].sort((a,b) => b.length - a.length || b.at(-1).born - a.at(-1).born);
  const members = lines.map(path => path.at(-1));
  console.log(JSON.stringify({
    start, copies: loci.length, descendants: lines.length-1,
    survivors: members.filter(b => !b.died).map(b => b.id),
    lastDeath: members.filter(b => b.died).sort((a,b) => b.died-a.died)[0]?.died,
    longest: lines[0].map(({ id, gen, born, died, liveTicks, poses, until }) => {
      const cells = poses[0].cells;
      return { id, gen, born, died, liveTicks, age: (died ?? until + 1)-born, cells: cells.length,
        thorns: cells.filter(p => p.role === 'Thorn').length, mouths: cells.filter(p => p.role === 'Mouth').length,
        liveAtBirth: poses[0].live };
    }),
  }));
  return lines[0];
}

const color = p => p.role === 'Thorn' ? '#ffefcb' : p.color;
const best = b => b.poses.toSorted((p, q) => q.depth - p.depth || q.live - p.live)[0];

async function family(resume, ids) {
  const { startChrome } = await import('./webgpu-world.mjs');
  const host = await startChrome({ resume }, {
    async intervene(w, ids) {
      const { forkStats } = await import('./full-sim/js/engine/shaftForks.mjs');
      const { tissueName, pointColor } = await import('./observatory/tissues.mjs');
      const { wrapDelta } = await import('./full-sim/js/engine/topology.mjs');
      const bodies = ids.map(id => w.living.get(id));
      if (w.habitat !== 'tidelands' || bodies.some(b => !b)) throw Error('Choose three living animals in Tidelands.');
      // Rotate all three animals using the same pair of surviving loci.
      const axis = bodies[0].massPoints.map(p => p.policyOrigin)
        .filter(k => k && bodies.every(b => b.massPoints.some(p => p.policyOrigin === k))).slice(0, 2);
      if (axis.length !== 2) throw Error('Need two inherited cells in common to align these animals.');
      return bodies.map((b, i) => {
        if (i && b.parentBodyId !== ids[i-1]) throw Error('Choose a direct line of descent.');
        const { live, liveDepth, junctions } = forkStats(b, true);
        const [a, q] = axis.map(k => b.massPoints.find(p => p.policyOrigin === k));
        const { x, y } = a.pos;
        const bearing = Math.atan2(wrapDelta(q.pos.y-y, w.height), wrapDelta(q.pos.x-x, w.width));
        const cells = b.massPoints.map((p, j) => ({
          x: wrapDelta(p.pos.x-x, w.width), y: wrapDelta(p.pos.y-y, w.height),
          r: p.radius, role: tissueName(p), color: pointColor(p),
          junction: junctions.find(k => k.living === j)?.depth,
        }));
        const edges = b.springs.map(l => [b.massPoints.indexOf(l.p1), b.massPoints.indexOf(l.p2)]);
        return { id: b.id, seed: w.seed, gen: b.generation, bearing,
          poses: [{ cells, edges, tick: w.tick, live, depth: liveDepth }] };
      });
    },
  });
  try {
    return await host.intervene(ids);
  } finally {
    await host.dispose();
  }
}

function count(n, name) {
  if (n === 1) return n + ' ' + name;
  return n + ' ' + (name === 'foot' ? 'feet' : name + 's');
}

function caption(b, f, line) {
  const organs = role => count(f.cells.filter(p => p.role === role).length, role.toLowerCase());
  const forks = count(f.live, 'fork');
  if (b.bearing !== undefined) {
    const stage = ['No fork', 'One level', 'Nested fork'][Math.min(2, f.depth)];
    return [stage, forks + ' · ' + organs('Jet')];
  }
  const info = b.mutation ? (f.depth > 1 ? 'Nested fork' : 'New mutation') : 'Inherited';
  if (line) return [info, organs('Thorn') + ' · ' + organs('Mouth')];
  const tips = f.cells.filter(p => p.site?.role && (!b.mutation || b.mutation.group === p.site.group));
  const roles = new Set(tips.map(p => p.role.toLowerCase()));
  const label = roles.size === 1 ? [...roles][0] : 'tip';
  return [info, forks + ' · ' + (b.mutation ? 'Added ' : 'Kept ') + count(tips.length, label)];
}

function portrait(b, x, y, line) {
  // For a direct line, rotate each recorded birth so the first fork
  // faces up. Preserve all relative positions, angles, and radii.
  const f = line ? b.poses[0] : best(b);
  const pivot = line && f.cells.find(p => p.site?.group === line[0].mutation.group &&
    Math.abs(p.site.copy) === 1 && p.junction);
  const angle = b.bearing !== undefined ? Math.PI - b.bearing :
    pivot ? -Math.PI / 2 - Math.atan2(pivot.y, pivot.x) : 0;
  const cells = f.cells.map(p => ({ ...p, x: p.x*Math.cos(angle) - p.y*Math.sin(angle),
    y: p.x*Math.sin(angle) + p.y*Math.cos(angle) }));
  const bounds = key => [Math.min(...cells.map(p => p[key] - p.r)), Math.max(...cells.map(p => p[key] + p.r))];
  const [l, r] = bounds('x'), [t, d] = bounds('y'), scale = Math.min(304 / (r-l), 212 / (d-t));
  const points = cells.map(p => ({ ...p, x: 180 + (p.x - (l+r)/2)*scale, y: 165 + (p.y - (t+d)/2)*scale,
    r: p.r*scale }));
  const [info, summary] = caption(b, f, line);
  const parts = [
    `<g transform="translate(${x} ${y})"><rect width="360" height="344" rx="16" fill="#0e2132"/>`,
    `<text x="19" y="31" font-size="19" font-weight="600" fill="#ebf7fe">#${b.id} · Gen ${b.gen}</text>`,
    `<text x="341" y="31" text-anchor="end" fill="#9deccc">${info}</text>`,
    `<text x="19" y="302">Seed ${b.seed} · Tick ${f.tick.toLocaleString('en-US')}</text>`,
    `<text x="19" y="326">${cells.length} cells · ${summary}</text>`,
  ];
  for (const [i, j] of f.edges) {
    const a = points[i], b = points[j];
    parts.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#638aa0" stroke-width="${Math.max(2, .55*Math.min(a.r,b.r))}"/>`);
  }
  for (const p of points) {
    parts.push(`<g transform="translate(${p.x} ${p.y})" fill="${color(p)}"><title>${p.role}</title>`,
      `<circle r="${p.r}" fill-opacity=".33" stroke="${color(p)}" stroke-width="1.5"/><circle r="${p.r * .62}"/>`);
    if (p.junction) parts.push(`<circle r="${p.r + 4}" fill="none" stroke="#80ffe1" stroke-width="2.5"/>`);
    parts.push('</g>');
  }
  return parts.join('') + '</g>';
}

function atlas(rows, line) {
  const cols = Math.min(3, rows.length), width = 20 + cols * 376, height = 120 + 360 * Math.ceil(rows.length/cols);
  const legend = new Map();
  const snapshot = rows[0].bearing !== undefined;
  const title = snapshot ? 'Three generations in Tidelands' :
    line ? 'Descendants of #' + line[0].id + ' in Tidelands' : 'Shaft forks in Tidelands';
  const note = snapshot ? 'All three animals at the same tick, rotated and scaled for comparison.' :
    line ? 'Selected generations at birth, rotated and scaled for comparison.' : 'Each view is scaled to the living body.';
  for (const row of rows) for (const p of (line ? row.poses[0] : best(row)).cells) legend.set(p.role, color(p));
  const lines = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="Helvetica,Arial,sans-serif" font-size="15" fill="#b6d0e0">`,
    `<rect width="100%" height="100%" fill="#071522"/><text x="22" y="41" font-size="27" font-weight="600" fill="#f3fafc">${title}</text>`,
    `<text x="22" y="71">Mint rings mark intact junctions. ${note}</text>`];
  let x = 29;
  for (const [role, color] of legend) {
    lines.push(`<circle cx="${x}" cy="96" r="5" fill="${color}"/><text x="${x+11}" y="101" font-size="13">${role}</text>`);
    x += 30 + role.length * 7;
  }
  rows.forEach((b,i) => lines.push(portrait(b, 18 + (i % cols) * 376, 120 + Math.floor(i / cols)*360, line)));
  return lines.join('\n') + '</svg>\n';
}

const dirs = process.argv.slice(2);
if (!dirs.length) throw Error('Usage: node scripts/report-shaft-forks.mjs SURVEY_DIR [...]');
if (dirs[0].endsWith('.ngz')) {
  const [resume, ...ids] = dirs;
  if (!process.env.FORK_ATLAS || ids.length !== 3 || ids.some(n => !Number.isSafeInteger(+n)))
    throw Error('Usage: FORK_ATLAS=out.svg node scripts/report-shaft-forks.mjs SAVE.ngz GRANDPARENT PARENT CHILD');
  writeFileSync(process.env.FORK_ATLAS, atlas(await family(resume, ids.map(Number))));
} else {
  const all = dirs.flatMap(survey);
  const line = process.env.FORK_LINE && directLine(all, process.env.FORK_LINE);
  if (process.env.FORK_ATLAS) {
    const examples = process.env.FORK_EXAMPLES?.split(',').map(key => (line ?? all).find(b => b.seed + '/' + b.id === key))
      ?? line ?? all.filter(b => b.mutation && b.peak).sort((a, b) => b.peakDepth-a.peakDepth || b.peak-a.peak ||
        b.children.length-a.children.length || b.plan-a.plan).slice(0,6);
    if (examples.length < 3 || examples.some(b => !b?.peak)) throw Error('Choose at least three animals with live forks.');
    writeFileSync(process.env.FORK_ATLAS, atlas(examples, line));
  }
}
