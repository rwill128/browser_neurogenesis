import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import {
  setOrganLoci,
  newOrganLocus,
} from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import {
  clearGeometry,
  reshapeRepeat,
} from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { validBends } from '../../sim-server/public/full-sim/js/engine/bending.mjs';
import { createBasin, habitats } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import {
  decodeBody,
  encodeBody,
  decodeGamete,
  encodeGamete,
} from '../../sim-server/public/observatory/specimens.mjs';
import { donorForCross, restDonor } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';

const keys = (b) => b.blueprintPoints.map((p) => p.frameSite);
const rows = (b) => b.blueprintPoints.filter((p) => (Math.abs(p.frameSite) & 15) === 1);
const clear = (b) => clearGeometry(b.blueprintPoints, b.blueprintSprings);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
const link = (p, q) => Math.hypot(p.relX - q.relX, p.relY - q.relY);
const frame = (b) =>
  structuredClone({ blueprintPoints: b.blueprintPoints, blueprintSprings: b.blueprintSprings });
const born = (b, seed) => withRandomSource(mulberry32(seed), () => new SoftBody(-1, 300, 210, b));
const basin = (opts = {}) => createBasin({ gpu: false, seed: 1321, rules: 87, ...opts });

test('ordinary habitats mix repeated and irregular meshes at birth with unique independent organ channels', async () => {
  for (const habitat of Object.keys(habitats)) {
    const rules = habitat === 'tidelands' ? 177 : 87;
    const w = await basin({ habitat, rules, scale: habitat === 'archipelago' || habitat === 'tidelands' ? 2 : 1 });
    try {
      const varied = new Set();
      for (const b of w.population) {
        const k = keys(b);
        assert.ok(validFrame(b, rules) && clear(b));
        assert.equal(new Set(b.massPoints.map((p) => p.policyOrigin)).size, b.massPoints.length);
        assert.equal(b.massPoints.length, k.length);
        const types = b.massPoints.map((p) => p.nodeType);
        assert.ok(types.includes(N.NEURON) && types.includes(N.EYE));
        assert.ok(types.includes(N.SWIMMER) || types.includes(N.JET));
        assert.ok(types.some((t) => [N.PHOTOSYNTHETIC, N.EATER, N.PREDATOR].includes(t)));
        if (!k.includes(0)) {
          varied.add('irregular');
          continue;
        }
        varied.add(k.some((x) => x < 0) ? 'mirrored' : 'rotated');
        assert.ok(b.bends?.length && validBends(b, new Set(b.massPoints)));
        assert.equal(rows(b).length, new Set(k.filter(Boolean).map((s) => Math.abs(s) >> 4)).size);
        assert.ok(b.blueprintSprings.every((s) => s.restLength <= 14 && s.restLength > 0));
        for (const p of b.blueprintPoints)
          if (p.frameSite) {
            const q = b.blueprintPoints.find((t) => t.frameSite === 16 + (Math.abs(p.frameSite) & 15));
            assert.ok(q);
            assert.deepEqual([p.mass, p.radius, p.bending], [q.mass, q.radius, q.bending]);
            close(link(p, b.blueprintPoints[0]), link(q, b.blueprintPoints[0]));
          }
      }
      assert.equal(varied.size, 3, habitat);
    } finally {
      w.dispose();
    }
  }
});

test('one change bends opposite hands in opposite directions and rotates complete distal pieces', async (t) => {
  const w = await basin({ habitat: 'archipelago', scale: 4 });
  t.after(() => w.dispose());
  for (const id of [1, 8, 12]) {
    const b = w.living.get(id),
      shape = frame(b);
    const original = shape.blueprintPoints.map((p) => [p.mass, p.radius, p.policyLocus]);
    const copies = reshapeRepeat(shape, 2, 1.025, 0.048, 14);
    assert.equal(copies, rows(b).length);
    assert.ok(copies >= 2 && clear(shape));
    assert.deepEqual(
      shape.blueprintPoints.map((p) => [p.mass, p.radius, p.policyLocus]),
      original,
    );
    const point = (p, k) => p.blueprintPoints.find((q) => q.frameSite === k);
    for (const a of rows(b)) {
      const k = a.frameSite,
        d = Math.sign(k);
      const angle = (body) => {
        const x = point(body, k),
          y = point(body, k + d);
        return Math.atan2(y.relY - x.relY, y.relX - x.relX);
      };
      close(Math.sin(angle(shape) - angle(b)), d * Math.sin(0.048));
      close(link(point(shape, k), point(shape, k + d)), 1.025 * link(a, point(b, k + d)));
      const distal = point(b, k + 2 * d);
      if (distal) {
        close(link(point(shape, k + d), point(shape, k + 2 * d)), link(point(b, k + d), distal));
      } else {
        // A fork at the same level is attached to the pivot independently.
        const fork = k + 9 * d;
        close(link(point(shape, k), point(shape, fork)), link(a, point(b, fork)));
        close(link(point(shape, 0), point(shape, fork)), link(point(b, 0), point(b, fork)));
      }
    }
    const previous = structuredClone(shape);
    assert.equal(reshapeRepeat(shape, 2, 50, 0.1, 14), 0);
    assert.deepEqual(shape, previous);
    assert.equal(reshapeRepeat(shape, 2, 1, 0, 14), 0);
    assert.equal(reshapeRepeat(shape, 6, 1.05, 0.02, 14), 0);
    assert.deepEqual(shape, previous);
  }
});

test('a frame passes through direct birth, pollen and a cold seed without sharing the donor’s addresses', async (t) => {
  const w = await basin();
  t.after(() => w.dispose());
  const body = w.population.find((b) => keys(b).some((x) => x < 0));
  const initial = keys(body);
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const child = born(body, 403);
  assert.deepEqual(keys(child), initial);
  assert.deepEqual(
    child.blueprintPoints.map((p) => p.policyLocus),
    body.blueprintPoints.map((p) => p.policyLocus),
  );
  const gamete = { genome: body.exportBlueprint(), record: { id: body.id }, genes: {} };
  const donor = donorForCross(restDonor(gamete));
  assert.deepEqual(keys(donor.genome), initial);
  const other = structuredClone(donor.genome);
  for (const p of other.blueprintPoints) delete p.frameSite;
  const tract = copyTract(donor.genome, other, () => 0);
  assert.ok(tract.loci.length);
  assert.deepEqual(keys(tract), initial);
  const zygote = born(donor.genome, 17);
  const cold = restSeed({}, zygote, 87);
  assert.ok(Object.getOwnPropertyDescriptor(cold, 'embryo').get);
  const awake = decodeBody(seedFrame(cold, encodeBody), {}, 87);
  awake.id = 366;
  setOrganLoci(awake, true);
  assert.deepEqual(keys(awake), initial);
  assert.deepEqual(keys(cold.embryo), initial);
  const p = awake.blueprintPoints.find((q) => q.frameSite);
  const duplicate = newOrganLocus(structuredClone(p));
  assert.equal(duplicate.policyLocus, undefined);
  assert.equal(duplicate.frameSite, undefined);
  assert.ok(p.frameSite);
  const prior = encodeBody(awake);
  assert.throws(() => decodeBody(prior, {}, 86));
  p.frameSite = 0;
  assert.throws(() => decodeBody(encodeBody(awake), {}, 87));
  donor.genome.blueprintPoints[0].frameSite = 391;
  assert.throws(() => decodeGamete(encodeGamete(donor), 87));
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const part of checkpointFrames(w)) h.update(part);
  return h.digest('hex');
}

test('moving inherited frames resume exactly and earlier worlds retain their own initial generator', async (t) => {
  const legacy = await basin({ rules: 86 });
  t.after(() => legacy.dispose());
  assert.ok(legacy.population.every((b) => keys(b).every((k) => k === undefined)));
  const w = await basin();
  t.after(() => w.dispose());
  for (let i = 0; i < 24; i++) w.step();
  const copy = await loadStream(saveStream(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  for (let i = 0; i < 13; i++) {
    copy.step();
    w.step();
  }
  assert.equal(await digest(copy), await digest(w));
});
