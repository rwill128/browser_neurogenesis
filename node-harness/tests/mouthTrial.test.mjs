import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { mouthTrial } from '../../sim-server/public/observatory/mouthTrial.mjs';
import { modes, pairedTrial, runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { inspectView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, settings = { rules: 145, seed: 7319, habitat: 'basin' }) {
  const w = await createBasin({ ...settings, scale: 1, gpu: false });
  t.after(() => w.dispose());
  return w;
}

function clean(w, b) {
  assert.ok(!(TRIAL in b));
  for (const key of ['observeFood', 'blockLooseUptake', 'observeRecoil'])
    assert.ok(!(key in w.state.spatialGrid), key);
}

// Move two existing disks to controlled positions before the first scan.
// The first is a scrap, the second plankton. They carry equal stock.
function disk(w, index, a, b = a) {
  const f = w.state.particles[index];
  f.pos.x = (a.pos.x + b.pos.x) / 2;
  f.pos.y = (a.pos.y + b.pos.y) / 2;
  f.vel.x = f.vel.y = 0;
  f.size = f.radius = 2;
  if (index === 0) {
    delete f.planktonEnergy;
    f.detritusEnergy = 11;
  } else f.planktonEnergy = 11;
  return f;
}

const run = (w, mouth, mode = 'mouth', ticks = 1, capture = true) =>
  runArm(w, 9, ticks, mode, undefined, capture, { mouth });

test('recovery uses the original mouth positions and the shortest displacement across both seams', () => {
  const food = { pos: { x: 99, y: 99 }, radius: 1, planktonEnergy: 2, life: 1 };
  const w = { tick: 1, width: 100, height: 100, state: { particles: [food] } };
  const a = { nodeType: 1, pos: { ...food.pos } };
  const b = { nodeType: 1, pos: { x: 99, y: 3 } };
  const body = { id: 5, massPoints: [a, b] };
  const control = mouthTrial(w, body, 1, false, true);
  control.contact(body, a, food);
  control.bite(body, a, food, 2);
  const blocked = mouthTrial(w, body, 1, true, true, { firstPayment: control.finish() }, () => {});
  blocked.contact(body, a, food);
  assert.equal(blocked.block(body, a), true);
  blocked.sample();
  w.tick++;
  body.massPoints.shift();
  Object.assign(food.pos, { x: 2, y: 3 });
  b.pos.x = 1;
  blocked.contact(body, b, food);
  blocked.bite(body, b, food, 2);
  const [event] = blocked.sample().events;
  assert.equal(event.kind, 'recovered');
  assert.equal(event.sinceContact, 1);
  assert.equal(event.cell, 1);
  assert.deepEqual(event.displacement, { particle: 5, mouth: 2 });
  blocked.finish();
});

test('a natural encounter matches until the first payment in two copies of one save', async (t) => {
  const w = await basin(t, { rules: 138, seed: 4, habitat: 'archipelago' });
  const before = await digest(w);
  const file = await new Response(saveStream(w)).blob();
  const options = { id: 5, start: 0, ticks: 120, mode: 'mouth', mouth: 9 };
  const result = await pairedTrial(file, options, undefined, false);
  assert.equal(result.mouth, 9);
  assert.equal(await digest(w), before);
  const [ordinary, blocked] = result.arms;
  assert.deepEqual([ordinary.mode, blocked.mode], ['ordinary', 'mouth']);
  assert.equal(ordinary.firstPayment.tick, 12);
  assert.equal(blocked.first, 12);
  assert.deepEqual(ordinary.frames.slice(0, 12), blocked.frames.slice(0, 12));
  const a = ordinary.frames[12],
    b = blocked.frames[12];
  assert.equal(a.mouth.intake, a.loose);
  assert.ok(a.mouth.intake > 65 && a.mouths[0].selected);
  assert.ok(a.touch && b.touch && a.ate && !b.ate);
  assert.equal(b.mouth.blocked, 1);
  assert.equal(b.loose, 0);
  const [paid] = a.mouth.events;
  assert.equal(paid.kind, 'paid');
  assert.equal(paid.remains, false);
  assert.equal(paid.tracked, true);
  assert.equal(a.mouth.disk, undefined);
  assert.equal(b.mouth.disk.radius, paid.radius);
  assert.deepEqual(b.mouth.events, [{ ...paid, kind: 'blocked', amount: 0 }]);
  assert.ok(blocked.frames.every((f) => f.mouth.intake === 0));
  assert.ok(
    ordinary.frames.every(
      (f) => !f.mouth.blocked && !f.mouth.recovered && !f.mouth.others && !f.mouth.recaptured,
    ),
  );
});

test('observing is byte-neutral and only the same disk can be recovered by another mouth', async (t) => {
  async function prepare() {
    const w = await basin(t);
    const cells = w.living.get(9).massPoints;
    disk(w, 0, cells[1], cells[2]);
    disk(w, 1, cells[8]);
    return w;
  }
  const reference = await prepare();
  reference.step();
  const ordinary = await prepare();
  const a = (await run(ordinary, 2, 'ordinary')).frames[1];
  assert.equal(await digest(ordinary), await digest(reference));
  clean(ordinary, ordinary.living.get(9));
  assert.equal(a.mouth.intake, 11);
  assert.equal(a.mouths[0].cell, 2);
  assert.equal(a.mouths[0].selected, true);
  const w = await prepare(),
    body = w.living.get(9);
  const b = (await run(w, 2)).frames[1];
  assert.equal(body.massPoints[1].feedingContact, true);
  assert.equal(b.mouth.recaptured, 1);
  assert.equal(b.mouth.recovered, 11);
  assert.deepEqual(
    b.mouth.events.map((e) => e.kind),
    ['blocked', 'recovered'],
  );
  assert.deepEqual(b.mouths, [
    { cell: 3, remains: true, recovered: true, amount: 11 },
    { cell: 9, remains: false, amount: 11 },
  ]);
  assert.equal(b.loose, 22);
  assert.equal(a.loose, b.loose);
  assert.equal(body.energyGainedFromEating, b.loose);
  clean(w, body);
});

test('repeated partial transfers count one disk and conserve the remaining scrap in both capture modes', async (t) => {
  for (const capture of [true, false]) {
    const w = await basin(t),
      b = w.living.get(9);
    b.creatureEnergy = b.currentMaxEnergy;
    const f = disk(w, 0, b.massPoints[1], b.massPoints[2]);
    const { frames } = await run(w, 2, 'mouth', 3, capture);
    for (let i = 1; i <= 3; i++) {
      const { mouth, loose } = frames[i];
      assert.deepEqual([mouth.contacts, mouth.blocked, mouth.particles, mouth.recaptured], [i, i, 1, 1]);
      assert.equal(mouth.recovered, loose);
      assert.ok(loose > frames[i - 1].loose);
      if (capture) {
        assert.equal(mouth.events[0].radius, mouth.events[1].radius);
        assert.ok(mouth.events[0].radius > f.radius);
      } else assert.equal(mouth.events, undefined);
    }
    assert.ok(f.detritusEnergy > 0 && f.detritusEnergy < 11);
    assert.ok(Math.abs(f.detritusEnergy + frames.at(-1).loose - 11) < 1e-10);
  }
});

test('a payment before the blocked contact is not recovery, and full contacts transfer nothing', async (t) => {
  const hashes = [];
  for (const mode of ['ordinary', 'mouth']) {
    const w = await basin(t),
      b = w.living.get(9);
    b.creatureEnergy = b.currentMaxEnergy - 4;
    b.surfaceGenes.packing = 0;
    // Mouth 2 fills the reserve. Mouth 3 touches that scrap and a second disk.
    disk(w, 0, b.massPoints[1], b.massPoints[2]);
    disk(w, 1, b.massPoints[2]);
    const { frames, firstPayment } = await run(w, 3, mode);
    const { mouth, mouths } = frames[1];
    assert.equal(firstPayment, undefined);
    assert.equal(mouths.length, 1);
    assert.equal(mouths[0].cell, 2);
    assert.ok(mouths[0].amount > 4);
    assert.equal(mouth.contacts, 2);
    assert.equal(mouth.blocked, mode === 'mouth' ? 2 : 0);
    assert.equal(mouth.intake + mouth.recovered + mouth.others, 0);
    assert.ok(mouth.events.every((e) => e.kind === (mode === 'mouth' ? 'blocked' : 'touch')));
    hashes.push(await digest(w));
  }
  assert.equal(hashes[0], hashes[1]);
});

test('another animal receives its own extractable share without crediting the subject', async (t) => {
  const w = await basin(t),
    a = w.living.get(9).massPoints[1],
    peer = w.living.get(5);
  const other = peer.massPoints[7];
  const dx = a.pos.x + 4.6 - other.pos.x,
    dy = a.pos.y - other.pos.y;
  for (const q of peer.massPoints) {
    q.pos.x += dx;
    q.pos.y += dy;
    q.prevPos.copyFrom(q.pos);
  }
  const f = disk(w, 0, a, other);
  const { mouth, loose } = (await run(w, 2)).frames[1];
  assert.ok(f.isEaten);
  assert.ok(mouth.others > 0 && mouth.others < 11);
  assert.equal(mouth.others, peer.energyGainedFromEating);
  assert.equal(mouth.events[1].kind, 'other');
  assert.equal(mouth.events[1].id, peer.id);
  assert.equal(mouth.events[1].cell, 8);
  assert.equal(mouth.events[1].sinceContact, 0);
  assert.equal(mouth.events[1].offspring, false);
  assert.equal(mouth.events[1].peer.cells.length, 4 * peer.massPoints.length);
  assert.equal(mouth.events[1].amount, mouth.others);
  assert.equal(loose + mouth.intake + mouth.recovered + mouth.recaptured, 0);
});

test('a surviving mouth stays blocked across renumbering and never inherits a shed mouth’s block', async (t) => {
  async function shed(mouth) {
    const w = await basin(t),
      b = w.living.get(9);
    b.creatureEnergy = b.currentMaxEnergy;
    const [, lost, , , survivor] = b.massPoints;
    lost.maxAgeTicks = 1;
    disk(w, 0, lost);
    disk(w, 1, survivor);
    const { frames } = await run(w, mouth, 'mouth', 3);
    assert.equal(b.massPoints[1], survivor);
    return frames;
  }
  const kept = await shed(5),
    gone = await shed(2);
  assert.deepEqual(
    kept.map((f) => f.mouth.cell),
    [5, 2, 2, 2],
  );
  assert.deepEqual(
    kept.map((f) => f.mouth.blocked),
    [0, 1, 2, 3],
  );
  assert.equal(kept[1].loose, kept[3].loose);
  assert.deepEqual(
    gone.map((f) => f.mouth.cell),
    [2, 0, 0, 0],
  );
  assert.deepEqual(
    gone.map((f) => f.mouth.blocked),
    [0, 1, 1, 1],
  );
  assert.equal(gone[1].mouth.events[0].kind, 'blocked');
  assert.equal(gone[2].mouth.events, undefined);
  assert.equal(gone[2].mouths[0].cell, 2);
  assert.equal(gone[2].mouths[0].opening, 5);
  assert.ok(gone[3].loose > gone[1].loose);
});

test('incompatible food at the split and a missing encounter invalidate a comparison', async (t) => {
  const baseline = await basin(t);
  disk(baseline, 0, baseline.living.get(9).massPoints[1]);
  const referenceArm = await run(baseline, 2, 'ordinary');
  for (const missing of [false, true]) {
    const w = await basin(t),
      b = w.living.get(9);
    // Same uptake site, position and stock, different particle trajectory.
    if (!missing) disk(w, 0, b.massPoints[1]).walkKey++;
    await assert.rejects(
      runArm(w, 9, 1, 'mouth', undefined, true, { mouth: 2, referenceArm }),
      missing ? /Missing the first paid contact/ : /different food/,
    );
    clean(w, b);
  }
});

test('death ends the comparison with no mouth position or running intervention', async (t) => {
  const w = await basin(t),
    b = w.living.get(9);
  b.creatureEnergy = -50;
  const { death, frames } = await run(w, 2, 'mouth', 3);
  assert.equal(death, 1);
  assert.equal(frames.length, 2);
  assert.equal(frames[1].pose, null);
  assert.equal(frames[1].mouth.cell, 0);
  clean(w, b);
});

test('invalid or conflicting requests leave no hooks, and a failed run releases its own hooks', async (t) => {
  const w = await basin(t),
    b = w.living.get(9),
    grid = w.state.spatialGrid;
  assert.ok(modes.includes('mouth'));
  assert.ok(inspectView(w, 9).development.trialOptions.includes('mouth'));
  const without = w.population.find((p) => !p.numEaterNodes);
  assert.ok(!inspectView(w, without.id).development.trialOptions?.includes('mouth'));
  for (const mouth of [undefined, null, -1, 0, 1, 2.5, '2', b.massPoints.length + 1])
    await assert.rejects(run(w, mouth), /mouth/);
  const point = b.massPoints[1];
  point.detached = true;
  await assert.rejects(run(w, 2, 'ordinary'), /living mouth/);
  point.detached = false;
  for (const extra of [{ cue: 'touch' }, { outlet: 1 }, { supply: true }, { bearing: {} }])
    await assert.rejects(runArm(w, 9, 1, 'ordinary', undefined, true, { mouth: 2, ...extra }), /mouth/);
  for (const mode of ['learning', 'motor', 'vision', 'history', 'bearing', 'receipt']) {
    await assert.rejects(run(w, 2, mode), /mouth/);
    await assert.rejects(pairedTrial(null, { id: 9, start: 0, ticks: 120, mode, mouth: 2 }), /mouth/);
  }
  const previous = (grid.blockLooseUptake = () => false);
  await assert.rejects(run(w, 2), /separate/);
  assert.equal(grid.blockLooseUptake, previous);
  delete grid.blockLooseUptake;
  assert.equal(w.tick, 0);
  clean(w, b);
  await assert.rejects(
    runArm(
      w,
      9,
      1,
      'mouth',
      () => {
        throw new Error('interrupted');
      },
      true,
      { mouth: 2 },
    ),
    /interrupted/,
  );
  clean(w, b);
});
