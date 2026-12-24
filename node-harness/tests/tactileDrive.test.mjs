import test from 'node:test';
import assert from 'node:assert/strict';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { gripSignal, touchSignal } from '../../sim-server/public/full-sim/js/engine/touch.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const settings = { WORLD_WIDTH: 100, WORLD_HEIGHT: 100, GRID_CELL_SIZE: 24, EVOLUTION_RULES: 200 };
function cell(x, y = 50) {
  return { pos: {x,y}, prevPos: {x,y}, mass: 1, invMass: 1, radius: 1, localReserve: 8,
    adhesion: 0, permeability: 0, selectivity: 0, preference: 0, signature: 0 };
}
function body(id, ...massPoints) {
  return { id, massPoints, springs: [], currentMaxEnergy: 10, creatureEnergy: 8 };
}

test('only the struck spring and the contacting cell feel a midspan collision', () => {
  const p = cell(49), q = cell(50,47), r = cell(50,59), far = cell(60,47);
  const a = body(0,p), b = body(1,q,r,far);
  b.springs.push({p1:q,p2:r}, {p1:q,p2:far});
  p.prevPos.x = 48.5;
  const pass = new CollisionPass();
  const points = [p,q,r,far].map(pointRef => ({pointRef, x0:pointRef.prevPos.x, y0:pointRef.prevPos.y}));
  pass.begin([a,b], { points, starts:[0,1,4] });
  pass.boxes.set([47.5,50,49,51, 49,61,46,60]);
  pass.finish([a,b], settings);
  assert.equal(pass.hits, 1);
  assert.ok(touchSignal(p) > .25);
  assert.ok(touchSignal(q) > touchSignal(r) && touchSignal(r) > .25);
  assert.equal(touchSignal(far), 0);
  assert.equal(gripSignal(q), 0);
});

test('a grip is felt by both cells across the seam even without an impulse, until release', () => {
  const p = cell(99), q = cell(1), a = body(0,p), b = body(1,q);
  Object.assign(p, { adhesion:1, canBeGrabber:true, isGrabbing:true });
  const pass = new ClaspPass();
  const step = () => pass.finish({spatialGrid:{}}, settings, 1/60);
  pass.consider(a,p,b,q);
  assert.equal(touchSignal(p), 0, 'a pending offer gives no advance signal');
  step();
  assert.equal(pass.rows[0].tension, 0);
  assert.equal(touchSignal(p), .5);
  assert.equal(touchSignal(q), .5);
  const bud = cell(96);
  a.massPoints.unshift(bud);
  q.pos.x = q.prevPos.x = 1.4;
  step();
  assert.equal(touchSignal(bud), 0);
  assert.ok(gripSignal(p) > .5 && gripSignal(p) < 1);
  assert.equal(gripSignal(p), gripSignal(q));
  p.isGrabbing = false;
  step();
  assert.equal(gripSignal(p), 0);
  assert.equal(gripSignal(q), 0);
});

test('a rock supplies pressure or a slack grip, while a meal or a motor command alone does neither', () => {
  const p = { feedingContact:true, isGrabbing:true };
  assert.equal(touchSignal(p), 0);
  p.reefContact = { gripped:false, pressure:0 };
  assert.equal(touchSignal(p), .25);
  p.reefContact.gripped = true;
  assert.equal(touchSignal(p), .5);
  p.reefContact.pressure = .5;
  assert.equal(touchSignal(p), .75);
  p.impactLoad = 100;
  assert.equal(touchSignal(p), 1);
  p.reefContact = null;
  p.impactLoad = 0;
  assert.equal(touchSignal(p), .25);
});

test('resuming with a live grip restores both readings before the first motor update', async t => {
  const w = await createBasin({ seed:1321, habitat:'basin', scale:1, gpu:false, controller:'adaptive', rules:200 });
  t.after(() => w.dispose());
  while (!w.clasps.length && w.tick < 600) w.step();
  assert.ok(w.clasps.length);
  const resumed = await loadFrames(checkpointFrames(w), undefined, {gpu:false});
  t.after(() => resumed.dispose());
  const samples = world => world.state.claspPass.links.map(({p,q}) =>
    [gripSignal(p), gripSignal(q), touchSignal(p), touchSignal(q)]);
  for (const [p,q] of samples(w)) assert.ok(p >= .5 && p === q);
  assert.deepEqual(samples(resumed), samples(w));
  for (let i=0; i<8; i++) {
    w.step();
    resumed.step();
    assert.deepEqual(samples(resumed), samples(w));
  }
  assert.equal(await digest(resumed), await digest(w));
});
