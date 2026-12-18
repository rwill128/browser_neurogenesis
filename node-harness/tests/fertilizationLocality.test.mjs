import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { captureRngSnapshot } from '../../sim-server/public/full-sim/js/engine/rngState.mjs';

function conceptions(w) {
  return w.dispersal.motes
    .filter((m) => m.kind === 'seed' && m.age === 0)
    .map((m) => {
      const { embryo, ...launch } = m;
      return {
        parents: [embryo.parentBodyId, embryo.pollenParentId],
        launch,
        body: createHash('sha256').update(encodeBody(embryo)).digest('hex'),
      };
    });
}

test('blocking one natural fertilization leaves a simultaneous distant embryo and launch unchanged', async (t) => {
  const ordinary = await createBasin({ rules: 49, seed: 7319, scale: 4, gpu: false });
  t.after(() => ordinary.dispose());
  while (ordinary.tick < 202) ordinary.step();
  const file = await new Response(saveStream(ordinary)).blob();
  const edited = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => edited.dispose());
  const pollen = edited.dispersal.motes.filter(
    (m) => m.kind === 'pollen' && m.donor.record.id === 327 && edited.tick - Math.round(m.age / DT) === 148,
  );
  assert.equal(pollen.length, 1);
  // Leave the grain afloat, changing only its acceptance threshold.
  pollen[0].threshold = 1 - Number.EPSILON;
  ordinary.step();
  edited.step();
  const seeds = conceptions(ordinary);
  assert.deepEqual(
    seeds.map((s) => s.parents),
    [
      [263, 327],
      [209, 459],
    ],
  );
  const [a, b] = seeds.map((s) => s.launch);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1700);
  assert.ok(edited.dispersal.motes.includes(pollen[0]));
  assert.ok(edited.living.get(263).creatureEnergy > ordinary.living.get(263).creatureEnergy);
  assert.deepEqual(conceptions(edited), [seeds[1]]);
  assert.deepEqual(captureRngSnapshot(edited.checkpoint.rng), captureRngSnapshot(ordinary.checkpoint.rng));
});
