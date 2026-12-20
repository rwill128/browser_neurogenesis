// Turn one audit-strokes --film JSONL into an offline, synchronized replay.
// Keep full-precision poses. Mesh layouts are shared and the unchanged
// pre-intervention prefix of each trajectory is stored only once.
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { BODY_MAP_RULES } from '../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { dimensions } from '../sim-server/public/observatory/dimensions.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

const nat = n => Number.isSafeInteger(n) && n >= 0;
const amount = n => Number.isFinite(n) && n >= 0;
const at = (mode, p) => p ? mode + ':' + p.tick + ':' + p.cell : mode;
const draw = p => JSON.stringify([p.locus, p.jet, p.draw]);

function header(h) {
  assert.ok(h?.film && nat(h.start) && nat(h.ticks) && h.ticks > 0 && nat(h.start + h.ticks) &&
    nat(h.id) && Number.isSafeInteger(h.seed) && h.rules >= 111 && h.initial && h.end &&
    h.first?.tick === h.start + 1 && ['plankton', 'detritus'].includes(h.first.kind),
    'Expected an audit-strokes --film header');
  const { width, height } = dimensions(h.scale, h.rules);
  assert.ok(h.width === width && h.height === height, 'Inconsistent world dimensions');
}

// An end pose can show overlap without payment. Only use these distances
// to locate the closest recorded moment in trials without a receipt.
function pack(h, r, meshes, live) {
  const { mode, stats:s, pulse:p, omitted, target:t } = r;
  const inFilm = n => nat(n) && n > h.start && n <= h.start + h.ticks;
  assert.ok(s?.start === h.start && s.ticks === h.ticks && s.initial === h.initial && s.id === h.id &&
    s.key === h.seed && s.policy === 'online' && s.withheld === 0 && s.noRecoil === (mode === 'drift') &&
    s.vision === (mode === 'hidden' ? 'blank' : 'accurate'), 'Foreign trial or mismatched intervention');
  assert.ok(t?.frames?.length === h.ticks && (s.death === null || inFilm(s.death)) &&
    r.seen?.[0]?.tick === h.first.tick && r.seen[0].eyes.includes(h.first.cell), 'Incomplete film or wrong sighting');
  assert.ok(nat(s.impulses) && s.impulses === r.pushes.length && nat(s.suppressed) &&
    (mode === 'drift' ? !s.impulses && omitted.length === 0 : omitted.length === s.suppressed),
    'Inconsistent motor counts');
  if (p) {
    assert.ok(omitted[0] === p.tick && (mode === 'command' || omitted.length === 1) &&
      omitted.every((n,i) => inFilm(n) && (!i || n > omitted[i-1])) &&
      !r.pushes.some(x => x.tick === p.tick && x.cell === p.cell), 'Wrong omitted stroke');
  } else assert.equal(omitted.length, 0, 'Unexpected omission');

  let caught = null, gained = 0, closest = null, lost = null;
  const prefix = p ? p.tick - h.start - 1 : 0;
  const frames = [];
  for (const [i, f] of t.frames.entries()) {
    const { tick, cells, links, food, meal } = f;
    assert.equal(tick, h.start + i + 1, 'Missing or out-of-order frame');
    assert.ok(Array.isArray(cells) && cells.every(c => c.length === 4 && c.every(Number.isFinite) && c[3] > 0) &&
      Array.isArray(links) && links.every(e => e.length === 2 && e.every(j => nat(j) && j < cells.length)) &&
      (food === null || food.length === 3 && food.every(Number.isFinite) && food[2] > 0) &&
      (cells.length === 0) === (s.death !== null && tick >= s.death), 'Invalid recorded geometry');
    assert.ok(amount(meal) && (!meal || food) && !(lost && food), 'Invalid particle history');
    if (!food) lost ??= tick;
    if (meal) { caught ??= tick; gained += meal; }
    if (food && !caught) for (const [type,x,y,radius] of cells) if (type === N.EATER) {
      const gap = Math.hypot(wrapDelta(x - food[0], h.width), wrapDelta(y - food[1], h.height)) - radius - food[2];
      if (!closest || gap < closest.gap) closest = { tick, gap };
    }
    if (i < prefix) {
      assert.deepEqual(f, live[i], 'Trajectory differs before the omitted push');
      continue;
    }
    const layout = JSON.stringify([cells.map(c => [c[0],c[3]]), links]);
    if (!meshes.has(layout)) meshes.set(layout, meshes.size);
    frames.push([meshes.get(layout), cells.flatMap(c => [c[1], c[2]]), food, meal]);
  }
  assert.ok(caught === t.caught && amount(t.gained) && Math.abs(gained - t.gained) <= 1e-8 * Math.max(1, gained) &&
    gained <= s[h.first.kind].energy + 1e-8 &&
    (!caught || (nat(r.mouth) && r.mouth > 0 && (!s.death || caught <= s.death))), 'Inconsistent target payment');
  return { mode, caught, gained, death:s.death, lost, closest:caught ? null : closest,
    mouth:r.mouth, prefix, frames, ...(p && { omitted, pulse:{ tick:p.tick, cell:p.cell,
      jet:p.jet, draw:p.draw, x:p.x, y:p.y, turn:p.turn } }) };
}

export async function strokeStudy(records, { command, single, control = 'drift' } = {}) {
  assert.ok(command === undefined || single === undefined, 'Select either --command or --single');
  let h, live, controls, wanted;
  const runs = new Map(), meshes = new Map();
  for await (const row of records) {
    if (!h) {
      header(row);
      h = row;
      controls = ['drift', 'hidden', 'reversed'];
      if (h.rules >= BODY_MAP_RULES) controls.push('pose');
      assert.ok(controls.includes(control), 'Unavailable control');
      wanted = new Map(['live', ...controls].map(mode => [mode, undefined]));
      continue;
    }
    const { mode, pulse } = row, key = at(mode, pulse);
    assert.ok(!runs.has(key), 'Duplicate trial ' + key);
    if (!live) {
      assert.ok(mode === 'live' && row.stats?.endHash === h.end, 'Expected the verified natural replay first');
      live = row.target.frames;
      const groups = new Map();
      for (const p of row.pushes) {
        assert.ok(nat(p.cell) && p.cell > 0 && nat(p.tick) && p.tick > h.start && p.tick <= h.start + h.ticks &&
          typeof p.jet === 'boolean' && typeof p.locus === 'string' &&
          (p.draw === null || (nat(p.draw) && p.draw > h.start && p.draw <= p.tick)) &&
          [p.x,p.y,p.turn].every(Number.isFinite), 'Invalid natural stroke');
        if (h.controlsOnly || (row.target.caught && p.tick > row.target.caught)) continue;
        assert.ok(!wanted.has(at('single',p)), 'Duplicate natural stroke');
        wanted.set(at('single',p), p);
        const group = draw(p);
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(p);
      }
      for (const g of groups.values()) if (g.length > 1) wanted.set(at('command',g[0]),g[0]);
    }
    assert.ok(wanted.has(key), 'Unexpected intervention ' + key);
    assert.deepEqual(pulse, wanted.get(key), 'Stroke does not match the natural replay');
    runs.set(key, pack(h, row, meshes, live));
  }
  assert.ok(h, 'Empty stroke study');
  for (const key of wanted.keys()) assert.ok(runs.has(key), 'Missing trial ' + key);
  const choices = [...wanted.keys()].filter(k => k.includes(':')).sort((a,b) => {
    const x = runs.get(a).pulse, y = runs.get(b).pulse;
    return a.split(':')[0].localeCompare(b.split(':')[0]) || x.tick-y.tick || x.cell-y.cell;
  });
  const selected = command !== undefined ? 'command:' + command : single !== undefined ? 'single:' + single :
    choices[0] ?? controls.find(k => k !== control && k !== 'drift');
  assert.ok(runs.has(selected), 'No such omission. Use the first omitted tick and cell, e.g. 2658:9');
  const { seed, rules, scale, start, ticks, width, height, id, first } = h;
  return { seed, rules, scale, start, ticks, width, height, id, kind:first.kind, initial:h.initial,
    end:h.end, controls, choices, selected, control, runs:Object.fromEntries(runs),
    meshes:Array.from(meshes.keys(), key => JSON.parse(key)),
    mouth:N.EATER, eye:N.EYE, jet:N.JET, swimmer:N.SWIMMER };
}

export async function strokePage(records, options) {
  const data = await strokeStudy(records, options);
  // The browser expands just the three displayed tracks. All recorded
  // coordinates survive the round trip, including across periodic seams.
  for (const row of Object.values(data.runs)) row.frames = gzipSync(JSON.stringify(row.frames)).toString('base64');
  const page = await readFile(new URL('./compare-strokes.html', import.meta.url), 'utf8');
  return page.replace('<!--study-->', () => JSON.stringify(data).replaceAll('<', '\\u003c'));
}

async function* lines(file) {
  for await (const line of createInterface({ input:createReadStream(file), crlfDelay:Infinity }))
    if (line.trim()) yield JSON.parse(line);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals:true, options:{
    help:{type:'boolean'}, command:{type:'string'}, single:{type:'string'}, control:{type:'string'},
  }});
  if (values.help || positionals.length !== 1) {
    console.error('node scripts/compare-strokes.mjs [--command TICK:CELL | --single TICK:CELL] [--control drift|hidden|reversed|pose] FILM.jsonl > strokes.html\nUse audit-strokes.mjs --film. Cells start at 1. The initial selection can be changed offline.');
    if (!values.help) process.exitCode = 1;
  } else process.stdout.write(await strokePage(lines(positionals[0]), values));
}
