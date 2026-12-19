import test from 'node:test';
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { blankTarget } from '../../scripts/replay-foraging.mjs';
import { replayParticle } from '../../scripts/replay-particle.mjs';

test('blanking a selected image removes all visual information and restores the eye even on error', () => {
  const eye = { seesTarget: true, nearestTargetDirection: 2, nearestTargetMagnitude: .4,
    eyeTransmission: .6, eyeDyeIndex: 4, eyeSeedCoat: -1 };
  const original = { ...eye };
  assert.throws(() => blankTarget([eye], () => {
    assert.deepEqual(eye, { seesTarget: false, nearestTargetDirection: 0, nearestTargetMagnitude: 0,
      eyeTransmission: 0, eyeDyeIndex: -1, eyeSeedCoat: -1 });
    throw new Error('interrupted');
  }), /interrupted/);
  assert.deepEqual(eye, original);
});

test('a real encounter shares the exact starting state and scores only the selected particle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'encounter-'));
  const source = join(dir, 'at-sight.ngz');
  try {
    const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules: 103 });
    let particle;
    try {
      const b = w.living.get(43), eye = b.massPoints.find(p => p.nodeType === 6);
      const morsel = w.state.particles[0];
      morsel.pos.x = eye.pos.x + 1;
      morsel.pos.y = eye.pos.y;
      particle = morsel.walkKey;
      await pipeline(saveStream(w), createWriteStream(source));
    } finally { w.dispose(); }
    const opts = { source, id: 43, start: 0, ticks: 5, particle };
    const recording = { dir: join(dir, 'films'), every: 3 };
    const r = await replayParticle({ ...opts, recording });
    assert.equal(r.runs.length, 6);
    assert.equal(r.reference, r.runs[0].end);
    for (const run of r.runs) {
      assert.deepEqual(run.frames[0], r.runs[0].frames[0]);
      assert.equal(run.frames.length, 6);
      const first = run.frames.find(f => f.bites.length)?.tick;
      assert.equal(run.video.samples, new Set([0, 3, 5, first ?? 0]).size);
      assert.equal(run.video.file, join(recording.dir, run.mode + '.ngv'));
      assert.equal(run.frames[1].seen.length, 1);
      assert.equal(run.frames[0].bites.length, 0);
    }
    assert.ok(r.runs.find(run => run.mode === 'noRecoil').frames.every(f => !f.kicks));
    assert.notEqual(r.runs[0].end, r.runs[1].end);
    await assert.rejects(replayParticle({ ...opts, recording }), /EEXIST/);
    await assert.rejects(replayParticle({ ...opts, particle: 0 }), /unique live/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
