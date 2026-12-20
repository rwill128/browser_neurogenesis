// Was an animal better off because someone else broke through? Restore only
// the film removed in one strike, after the tick ends. All prior feeding,
// repairs, sensory inputs and the time of the injury stay on the record.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { RING_RULES } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { trackSurface } from '../sim-server/public/observatory/surfaceFilm.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

export async function replayShell({ source, id, locus, breach, ticks = 1, gpu = false }) {
  assert.ok([id, breach, ticks].every(n => Number.isSafeInteger(n) && n >= 0) &&
    ticks > 0 && Number.isSafeInteger(breach + ticks) && locus);
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = await readWorld(source, undefined, settings);
  const blocks = [], runs = [];
  let initial, reference, hit;
  try {
    // A patch mean cannot recover the pre-strike material in each sector.
    // Writing a whole-cell scalar would also leave the live ring inconsistent.
    if (w.rules >= RING_RULES) throw new Error('This replay requires a uniform coating. Local wear needs the original sector thicknesses.');
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    assert.ok(w.tick < breach, 'Start from a save before the breach');
    while (w.tick < breach - 1) await advance(w, gpu);
    const b = w.living.get(id);
    assert.ok(b, 'Missing target before the strike');
    const film = trackSurface(w, b, locus);
    await advance(w, gpu);
    const sample = film.sample();
    film.stop();
    assert.ok(sample.point?.shell === 0 && sample.breaches === 1,
      'Expected a single observed breach on a surviving, still bare cell');
    hit = sample.events.find(e => e.before > 0 && e.after === 0);
    initial = await digest(w, blocks);
    for (let i = 0; i < ticks; i++) await advance(w, gpu);
    reference = await digest(w);
  } finally { w.dispose(); }

  for (const restore of [false, true]) {
    const fork = await loadFrames(ReadableStream.from(blocks), undefined, settings);
    try {
      assert.equal(await digest(fork), initial);
      const subject = fork.living.get(id);
      const film = trackSurface(fork, subject, locus);
      if (restore) subject.massPoints.find(p => !p.detached && p.policyOrigin === locus).shell = hit.before;
      for (let i = 0; i < ticks; i++) await advance(fork, gpu);
      const { events, lost, point } = film.sample();
      film.stop();
      const end = await digest(fork);
      if (!restore) assert.equal(end, reference, 'Ordinary replay diverged from the unobserved world');
      runs.push({ restored: restore ? hit.before : 0, events, lost, point, end });
    } finally { fork.dispose(); }
  }
  return { id, locus, breach, ticks, hit, initial, reference, runs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, locus: { type: 'string' },
    breach: { type: 'string' }, ticks: { type: 'string' }, 'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.breach || !v.locus) {
    console.error('node scripts/replay-shell.mjs --resume WORLD.ngz --id ID --locus LOCUS --breach TICK [--ticks 1] [--native-gpu]');
    console.error(`Supports uniform coatings in rules 104 through ${RING_RULES - 1}.`);
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayShell({ source: v.resume, id: Number(v.id), locus: v.locus,
      breach: Number(v.breach), ticks: Number(v.ticks ?? 1), gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
