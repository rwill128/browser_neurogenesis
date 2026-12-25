import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { identity } from '../../sim-server/public/observatory/reviewFile.mjs';
import { parseOptions } from '../../scripts/run-world.mjs';

const settings = { seed:1321, scale:4, habitat:'tidelands', controller:'adaptive', gpu:false };
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a+' differs from '+b);
const length = (a,b) => Math.hypot(a.pos.x-b.pos.x, a.pos.y-b.pos.y);

test('halving founder meshes keeps the same terrain, food, anatomy and axial spring parameters', async t => {
  const full = await createBasin(settings);
  t.after(() => full.dispose());
  const half = await createBasin({ ...settings, bodyScale:.5 });
  t.after(() => half.dispose());
  assert.equal(full.bodyScale,1);
  assert.equal(half.bodyScale,.5);
  const environment = w => [w.width,w.height,w.fluid.size,w.rocks.length,w.state.depthField,
    w.state.particles.map(p => [p.pos.x,p.pos.y,p.radius,p.size])];
  assert.deepEqual(environment(half),environment(full));
  assert.equal(half.population.length,full.population.length);
  let bends = 0;
  for (const b of full.population) {
    const h = half.living.get(b.id);
    near(h.blueprintRadius,b.blueprintRadius/2);
    assert.equal(h.massPoints.length,b.massPoints.length);
    // Smaller footprints can clear an obstacle on an earlier placement attempt.
    for (const [i,p] of b.massPoints.entries()) {
      const q = h.massPoints[i];
      assert.equal(q.nodeType,p.nodeType);
      near(q.radius,p.radius/2);
      near(q.mass,p.mass);
      near(length(q,h.massPoints[0]),length(p,b.massPoints[0])/2);
      near(h.blueprintPoints[i].radius,b.blueprintPoints[i].radius);
    }
    assert.equal(h.springs.length,b.springs.length);
    for (const [i,s] of b.springs.entries()) {
      const r = h.springs[i];
      near(r.restLength,s.restLength/2);
      near(r.stiffness,s.stiffness);
      near(r.dampingFactor,s.dampingFactor);
    }
    assert.equal(h.bends?.length,b.bends?.length);
    for (const [i,j] of (b.bends ?? []).entries()) {
      near(h.bends[i].k,j.k/4);
      bends++;
    }
  }
  assert.ok(bends>0);
});

test('save, resume and reused displays retain creature size separately from basin size', async t => {
  const half = await createBasin({...settings,bodyScale:.5});
  t.after(() => half.dispose());
  half.step();
  const copy = await loadFrames(checkpointFrames(half),undefined,{gpu:false});
  t.after(() => copy.dispose());
  assert.equal(copy.bodyScale,.5);
  assert.equal(copy.fluid.config.BODY_LENGTH_SCALE,.5);
  copy.step();
  assert.equal(copy.tick,2);
  const packet = packView(copy).packet;
  const view = unpackView(packet);
  assert.equal(view.bodyScale,.5);
  assert.notDeepEqual(identity(packet.meta,copy.fluid),identity({...packet.meta,bodyScale:1},copy.fluid));
  const old = await createBasin({...settings,rules:208});
  t.after(() => old.dispose());
  const legacy = packView(old).packet;
  assert.equal(legacy.meta.bodyScale,undefined);
  assert.equal(unpackView(legacy,view).bodyScale,1);
  assert.throws(() => unpackView({...legacy,meta:{...legacy.meta,bodyScale:.5}}));
  assert.throws(() => unpackView({...packet,meta:{...packet.meta,bodyScale:0}}));
});

test('only supported new-world sizes can be set explicitly', async () => {
  for (const bodyScale of [0,.75,2,null,NaN,'0.5'])
    await assert.rejects(createBasin({...settings,bodyScale}),/creature size/);
  await assert.rejects(createBasin({...settings,rules:208,bodyScale:.5}),/creature size/);
  const args = ['--out','unused','--ticks','1','--body-scale'];
  assert.equal(parseOptions([...args,'0.5']).bodyScale,.5);
  assert.throws(() => parseOptions([...args,'0.25']),/body-scale/);
  assert.throws(() => parseOptions([...args,'0.5','--resume','old.ngz']),/resume/);
});
