// Replay the exact same organism twice from the tick before one new cell
// emerges. The experimental copy changes only this particular joint.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { tissueColor, nodeNames } from '../sim-server/public/observatory/tissues.mjs';
import { bindBudBend } from '../sim-server/public/full-sim/js/engine/bending.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { loadFrames, checkpointFrames } from '../sim-server/public/observatory/checkpoints.mjs';

const gpu = await nativeFlowProvider();
const jobs = [
  [
    1321,
    142,
    869,
    1090,
    'The swimmer folds back',
    'At tick 1,090 the swimmer overlaps the first cell in the original arm. With more support their centers are 11.95 units apart. Both animals collected the same amount of loose food.',
  ],
  [
    8053,
    47,
    1143,
    1444,
    'A mouth at the end of a branch',
    'At tick 1,444 the changed arm spans 3.45 more units. This animal collected 87.34 more energy from loose food. Other mouths could have contributed.',
  ],
  [
    8053,
    132,
    1278,
    1370,
    'An eye folds in both copies',
    'At tick 1,370 both arms have folded to less than a third of their unloaded span. Extra stiffness made little difference to the eye’s reach here.',
  ],
  [
    8053,
    85,
    2269,
    2464,
    'A jet swings inward',
    'Both joints started with elastic support. Even the stiffer one folded by more than 130° during this recording. Neither animal collected loose food.',
  ],
];
const cases = [];
const round = (x) => +x.toFixed(4);
const loose = (b) => b.energyGainedFromEating - (b.observation.seedIntake ?? 0);
function capture(tick, track) {
  const { b, a, c, p, angle, live, start } = track;
  const center = b.getAveragePosition(),
    points = b.massPoints;
  const joint = [a, c, p].map((q) => points.indexOf(q));
  assert.ok(joint.every((i) => i >= 0));
  const delta =
    Math.atan2(p.pos.y - c.pos.y, p.pos.x - c.pos.x) -
    Math.atan2(a.pos.y - c.pos.y, a.pos.x - c.pos.x) -
    angle;
  return {
    tick,
    cells: points.map((q) => [
      round(q.pos.x - center.x),
      round(q.pos.y - center.y),
      round(q.radius),
      q.nodeType,
    ]),
    links: b.springs.map((s) => [points.indexOf(s.p1), points.indexOf(s.p2)]),
    joint,
    error: round((Math.atan2(Math.sin(delta), Math.cos(delta)) * 180) / Math.PI),
    reach: round(Math.hypot(p.pos.x - a.pos.x, p.pos.y - a.pos.y)),
    loose: round(loose(b) - start),
    mature: round(live.elapsed / live.seconds),
  };
}
function observe(w, id, emerge, change) {
  const b = w.living.get(id),
    start = loose(b);
  let track;
  const frames = [];
  Object.defineProperty(w.state.spatialGrid, 'observeBud', {
    configurable: true,
    value: (body, item, live) => {
      if (body !== b || w.tick !== emerge) return;
      const { point: p, axis: a, links, along, across } = item,
        c = links[0].p1;
      assert.ok(!track && links.length === 1);
      const source = b.springs.find((s) => (s.p1 === a && s.p2 === c) || (s.p1 === c && s.p2 === a));
      const angle = Math.atan2(across, along),
        length = live.rods[0].end;
      const span = Math.hypot(source.restLength - length * Math.cos(angle), length * Math.sin(angle));
      track = { b, a, c, p, angle, length, span, live, start };
      if (change !== undefined) {
        // Express a replacement without changing the genome. The ordinary
        // binder adjusts shared support counts for this new load.
        const temp = {
          springs: b.springs,
          bends: b.bends?.filter((j) => j.b !== p) ?? null,
          growthGenome: { growthPlan: { bending: change } },
        };
        bindBudBend(temp, item, length);
        b.bends = temp.bends;
        assert.ok(b.bends?.some((j) => j.a === a && j.c === c && j.b === p));
      }
    },
  });
  return {
    sample() {
      assert.ok(track && w.living.get(id) === b);
      frames.push(capture(w.tick, track));
      return track.live.elapsed === track.live.seconds;
    },
    close() {
      delete w.state.spatialGrid.observeBud;
      const { angle, span, length } = track;
      return { angle, span, length, material: change ?? b.growthGenome.growthPlan.bending, frames };
    },
  };
}

for (const seed of new Set(jobs.map((j) => j[0]))) {
  const args = { scale: 4, seed, habitat: 'archipelago', gpu };
  const ref = await createBasin({ ...args, rules: 143 });
  try {
    const fresh = await createBasin({ ...args, rules: 144 });
    const genes = new Map(fresh.population.map((b) => [b.id, b.growthGenome.growthPlan.bending]));
    fresh.dispose();
    const expected = new Map();
    async function runTo(t) {
      while (ref.tick < t) {
        await advance(ref, true);
        if (expected.has(ref.tick)) {
          assert.equal(
            await digest(ref),
            expected.get(ref.tick),
            'Control diverged from uninterrupted ocean',
          );
          expected.delete(ref.tick);
        }
      }
    }
    for (const [, id, tick, shown, title, note] of jobs
      .filter((j) => j[0] === seed)
      .sort((a, b) => a[2] - b[2])) {
      assert.ok(tick > ref.tick);
      await runTo(tick - 1);
      const original = await digest(ref);
      const bytes = await new Response(checkpointFrames(ref)).blob();
      const pair = [];
      for (const change of [undefined, genes.get(id)]) {
        const w = await loadFrames(bytes.stream(), undefined, { gpu });
        try {
          assert.equal(original, await digest(w));
          const obs = observe(w, id, tick, change);
          let mature = 0;
          while (mature < 240) {
            await advance(w, true);
            if (obs.sample()) mature++;
          }
          const r = obs.close();
          assert.ok(r.frames.at(-240).mature === 1);
          r.end = await digest(w);
          pair.push(r);
        } finally {
          w.dispose();
        }
      }
      const [base, trial] = pair;
      assert.equal(base.material, Math.max(0, 2 * trial.material - 1));
      assert.deepEqual(base.frames[0], trial.frames[0]);
      for (const k of ['length', 'span', 'angle']) assert.equal(base[k], trial[k]);
      expected.set(base.frames.at(-1).tick, base.end);
      let peak = 0,
        focus;
      for (const [i, f] of base.frames.entries()) {
        if (f.mature < 1) continue;
        const diff = trial.frames[i].reach - f.reach;
        if (diff > peak) {
          peak = diff;
          focus = f.tick;
        }
      }
      focus ??= base.frames.at(-1).tick;
      assert.equal(focus, shown, 'A different pose would invalidate the caption');
      const description = {
        seed,
        scale: 4,
        id,
        focus,
        title,
        note,
        angle: base.angle,
        length: base.length,
        span: base.span,
        base,
        trial,
      };
      const stats = (r) => [
        r.material,
        r.frames.at(-1).loose,
        Math.min(...r.frames.slice(-240).map((f) => f.reach)),
        Math.max(...r.frames.slice(-240).map((f) => Math.abs(f.error))),
        r.frames.find((f) => f.tick === focus).reach,
      ];
      console.log(
        JSON.stringify({
          id,
          seed,
          tick,
          stop: base.frames.at(-1).tick,
          focus,
          span: base.span,
          peak,
          base: stats(base),
          trial: stats(trial),
        }),
      );
      const at = (r) => r.frames.find((f) => f.tick === focus);
      const intake = (r) => r.frames.at(-1).loose;
      if (id === 142) {
        const f = at(base),
          [axis, , tip] = f.joint;
        assert.ok(f.reach < f.cells[axis][2] + f.cells[tip][2]);
        assert.equal(at(trial).reach.toFixed(2), '11.95');
        assert.equal(intake(base), intake(trial));
      }
      if (id === 47)
        assert.deepEqual(
          [peak, intake(trial) - intake(base)].map((n) => n.toFixed(2)),
          ['3.45', '87.34'],
        );
      if (id === 132) assert.ok([base, trial].every((r) => at(r).reach < r.span / 3));
      if (id === 85) assert.ok([base, trial].every((r) => intake(r) === 0 && stats(r)[3] > 130));
      // Preserve the measured peak, full extension and both endpoints between
      // regular samples. Match the tick lists without interpolating the poses.
      const keep = new Set([focus, base.frames.at(-1).tick]);
      for (const r of pair) {
        keep.add(r.frames.at(-240).tick);
        keep.add(r.frames.slice(-240).reduce((a, b) => (Math.abs(a.error) > Math.abs(b.error) ? a : b)).tick);
      }
      for (const r of pair) r.frames = r.frames.filter((f, i) => i % 3 === 0 || keep.has(f.tick));
      assert.deepEqual(
        base.frames.map((f) => f.tick),
        trial.frames.map((f) => f.tick),
      );
      cases.push(description);
    }
    await runTo(Math.max(...expected.keys()));
    assert.equal(expected.size, 0);
  } finally {
    ref.dispose();
  }
}
const json = JSON.stringify({
  colors: nodeNames.map((_, i) => tissueColor(i)),
  names: nodeNames,
  cases,
}).replaceAll('<', '\\u003c');
const template = await readFile(new URL('grown-joints.html', import.meta.url), 'utf8');
assert.equal(template.split('__RECORDING__').length, 2);
await writeFile(
  process.argv[2] ?? 'docs/grown-joints.html',
  template.replace('__RECORDING__', () => json),
);
