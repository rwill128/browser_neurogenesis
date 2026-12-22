// node scripts/jet-trial.mjs OPEN.ngz ATTACKER SUBJECT CELL TICKS FRESH_DIR [STEPS] [both|natural|apart]
// CELL is one-based. Each condition starts from OPEN, locates its first
// paid thorn wound on that actual jet, and tests the next STEPS ticks.
// Only the natural observation is serialized for an endpoint digest.
import { createHash } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as equal } from 'node:util';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { gripThorn } from './grip-thorn.mjs';
import { startChrome } from './webgpu-world.mjs';

const norm = v => Math.hypot(v.x, v.y);
const sum = (rows, get) => rows.reduce((s, r) => s + get(r), 0);

// Recoil is total impulse before integration. Report its vector and
// summed magnitude separately from actual mass-center displacement.
function report(rows, gap) {
  const pushes = rows.filter(r => r.impulse).map(r => r.impulse);
  const x = sum(pushes, p => p.x), y = sum(pushes, p => p.y);
  const dvx = sum(pushes, p => p.dvx), dvy = sum(pushes, p => p.dvy);
  return {
    first:rows[0].tick, last:rows.at(-1).tick, decisions:rows.filter(r => r.fresh).length,
    silent:rows.filter(r => !r.command).length, pulses:pushes.length, impulse:sum(pushes, norm),
    x, y, vectorSum:Math.hypot(x, y), dvx, dvy, netSpeedContribution:Math.hypot(dvx, dvy),
    cost:sum(rows, r => r.cost), displacement:gap(rows.at(-1).closing, rows[0].opening),
  };
}

function compare(d, base, gap) {
  const m = d.motor, b = base.motor;
  if (b.arm !== 'observe' || d.mode !== base.mode || d.seed !== base.seed || d.rules !== base.rules ||
      d.from !== base.from || d.to !== base.to || d.start !== base.start || m.steps !== b.steps ||
      m.slot !== b.slot || m.hit !== b.hit || d.a.id !== base.a.id || d.b.id !== base.b.id)
    throw Error('Jet replay requires the matched observation');
  const end = m.hit - d.from;
  if (!equal(m.rows.slice(0, end), b.rows.slice(0, end)) ||
      !equal(d.wounds.filter(e => e.tick <= m.hit), base.wounds.filter(e => e.tick <= m.hit)) ||
      !equal(d.strikes.filter(e => e.tick <= m.hit), base.strikes.filter(e => e.tick <= m.hit)))
    throw Error('Motor or strike changed before treatment');
  const first = d.frames.find((frame, i) => !equal(frame, base.frames[i]));
  if (first && first.tick <= m.hit) throw Error('Pair changed before treatment');
  const delta = i => gap(m.rows[i].closing, b.rows[i].closing);
  let peak = 0, peakWindow = 0;
  for (let i = end; i < m.rows.length; i++) {
    peak = Math.max(peak, delta(i).d);
    if (i < end + m.steps) peakWindow = peak;
  }
  return {
    firstAffectedTick:first?.tick ?? null, offsetAfterWindow:delta(end + m.steps - 1),
    maxSeparationDuringWindow:peakWindow,
    offsetAfterPeriod:m.hit + m.g.period <= d.to ? delta(end + m.g.period - 1) : null,
    offsetAtEnd:delta(m.rows.length - 1), maxSeparationAfterHit:peak,
    costDelta:d.b.ledger.paid.JetNodes - base.b.ledger.paid.JetNodes,
    endEnergyDelta:d.frames.at(-1).b.energy - base.frames.at(-1).b.energy,
  };
}

// Also accepts JSON read back from disk. A hit is a settled injury from
// the nominated attacker, not the first contact or first wound anywhere.
export function summarizeJet(d, base) {
  const { motor:m, frames } = d, { rows, hit, steps, slot } = m;
  if (!['observe','gain','block'].includes(m.arm) || (m.arm !== 'observe' && !base))
    throw Error('Expected observation or a control with its reference');
  if (!Number.isSafeInteger(steps) || steps < 1 || !Number.isSafeInteger(hit) ||
      hit <= d.from || hit + steps > d.to || rows.length !== d.to - d.from ||
      frames.length !== rows.length + 1 || frames.some((f,i) => f.tick !== d.from + i) ||
      rows.some((r,i) => r.tick !== d.from + i + 1 || !(r.cost >= 0)))
    throw Error('Incomplete jet trace');
  const site = frames[0].b.cells[slot], point = d.sites[site?.k];
  const strike = d.strikes.find(s => s.from === d.a.id && s.to === d.b.id && s.j === site?.k && s.paid > 0);
  const wound = d.wounds.find(e => e.thorn && e.from === d.a.id && e.to === d.b.id && e.j === slot);
  if (!point || point.id !== d.b.id || point.slot !== slot || point.origin !== (m.origin ?? null) ||
      strike?.tick !== hit || wound?.tick !== hit || wound.target !== point.origin || strike.paid !== wound.removed)
    throw Error('Expected a matching paid thorn wound on the selected jet');
  const gap = (a,b) => {
    const x = wrapDelta(a.x - b.x, d.width), y = wrapDelta(a.y - b.y, d.height);
    return { x, y, d:Math.hypot(x, y) };
  };
  const whole = report(rows, gap), start = hit - d.from, post = rows.slice(start);
  if (!(Math.abs(whole.cost - d.b.ledger.paid.JetNodes) < 1e-8)) throw Error('Jet bill disagrees with ledger');
  return {
    id:d.b.id, site:slot + 1, arm:m.arm, mode:d.mode, hit, steps, period:m.g.period,
    diameter:2*site.r, injury:wound.removed, impulseAtStrike:rows[start-1].impulse ? norm(rows[start-1].impulse) : 0,
    openingPower:post[0].power, firstCommand:post.find(q => q.command > 0)?.tick ?? null,
    firstPulse:post.find(q => q.impulse)?.tick ?? null, restored:post.find(q => q.power === 1)?.tick ?? null,
    woundWindow:report(post.slice(0, steps), gap), whole,
    comparisonWithOrdinary:base ? compare(d, base, gap) : {},
  };
}

async function replay(resume, command) {
  const h = await startChrome({ resume }, { intervene:gripThorn });
  try {
    const d = await h.intervene(command);
    if (d.mode === 'natural' && d.motor.arm === 'observe') {
      const digest = createHash('sha256');
      for await (const chunk of h.stream(false)) digest.update(chunk);
      d.digest = digest.digest('hex');
    }
    return d;
  } finally {
    await h.dispose();
  }
}

async function main([resume, a, b, cell, count, dir, length='10', which='both', ...extra]) {
  const [x, y, site, ticks, steps] = [a,b,cell,count,length].map(Number);
  if (!resume || !dir || extra.length || !['both','natural','apart'].includes(which) ||
      ![x,y,site,ticks,steps].every(Number.isSafeInteger) || x < 0 || y < 0 || x === y ||
      site < 1 || steps < 1 || ticks <= steps)
    throw Error('Usage: OPEN.ngz ATTACKER SUBJECT CELL TICKS FRESH_DIR [STEPS=10] [both|natural|apart]');
  await access(resume);
  await mkdir(dir);
  const save = (name, data) => writeFile(join(dir, name+'.json'), JSON.stringify(data), { flag:'wx' });
  const results = {};
  for (const mode of which === 'both' ? ['natural','apart'] : [which]) {
    let base;
    results[mode] = {};
    for (const arm of ['observe','gain','block']) {
      const d = await replay(resume, { x, y, ticks, mode, jet:{ slot:site-1, arm, steps } });
      const summary = results[mode][arm] = summarizeJet(d, base);
      await save(mode+'-'+arm, d);
      if (arm === 'observe') base = d;
      const { pulses, impulse, cost } = summary.woundWindow;
      console.log(mode, arm, { hit:summary.hit, pulses, impulse, cost, digest:d.digest });
    }
  }
  await save('results', results);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv.slice(2));
