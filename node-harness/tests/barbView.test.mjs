import assert from 'node:assert/strict';
import test from 'node:test';
import { BARB_RULES } from '../../sim-server/public/full-sim/js/engine/embedding.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { readEmbeddings } from '../../sim-server/public/observatory/embeddedView.mjs';
import { showTeeth } from '../../sim-server/public/observatory/toothView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function teeth(world, pos) {
  const marks = [], tips = [];
  showTeeth(world, { ...pos, w: 300, h: 300, z: 14 }, world.width ? world : null,
    makeShapeReader(), null, null,
    (p, length, head, angle, opacity, glow, fouling, wear, charge, shaft) =>
      tips.push({ x:p.x, y:p.y, length, head, angle, charge, shaft }), marks);
  return { tips, marks };
}

test('only a projected R172 fang has a shoulder and a narrower stem', () => {
  const p = { pos:{x:4,y:0}, nodeType:0, radius:2, fangStrength:.5 };
  const q = { pos:{x:0,y:0}, nodeType:2, radius:2 };
  const body = { massPoints:[p,q], springs:[{p1:p,p2:q}] };
  const w = { rules:BARB_RULES, population:[body], buffers:[] };
  const tip = () => teeth(w,p.pos).tips[0];
  const first = tip();
  assert.equal(first.head, .98);
  assert.equal(first.shaft, .4);
  w.rules--;
  assert.deepEqual(tip(), { ...first, shaft:undefined });
  w.rules++;
  p.thorn = true;
  assert.equal(tip().shaft, undefined);
  assert.equal(tip().charge, 0);
  p.thorn = false;
  p.fangExtension = 0;
  assert.equal(tip(), undefined);
});

test('the engaged chord follows a real deepening strike through worker and replay, then clears', async t => {
  const world = await createBasin({ rules:BARB_RULES, scale:4, seed:1321, habitat:'archipelago',
    controller:'adaptive', gpu:false });
  t.after(() => world.dispose());
  while (world.tick < 19) world.step();
  const p = world.living.get(112).massPoints[9];
  const { depth, shaft, head } = p.embedded;
  const packet = packView(world).packet, view = unpackDisplay(packet);
  const row = packet.embeddedTeeth.find(a => a[0] === 112);
  assert.deepEqual(row.slice(-2), [shaft,head]);
  const [mark] = teeth(world,p.pos).marks;
  assert.equal(mark.shaft, shaft);
  assert.equal(mark.chord, Math.sqrt(depth*(2*head-depth)));
  assert.ok(mark.chord > shaft && mark.chord < head);
  const [live] = teeth(view,p.pos).marks;
  const review = unpackRecording(packet);
  assert.deepEqual(teeth(review,p.pos).marks,[live]);
  assert.ok(review.population.every(b => !b.shape));
  assert.equal(live.shaft, mark.shaft);
  assert.equal(live.chord, mark.chord);
  for (const bad of [row.slice(0,6),row.with(6,0),row.with(6,Infinity),row.with(6,shaft*1.1),
    row.with(7,0),row.with(7,shaft*4),row.with(7,NaN)])
    assert.throws(() => readEmbeddings([bad],view,1), /Invalid embedded tooth/);
  assert.throws(() => readEmbeddings([row],{...view,rules:BARB_RULES-1},1), /Invalid embedded tooth/);
  world.step();
  unpackDisplay(packView(world).packet,view);
  assert.ok(teeth(view,p.pos).marks[0].chord > live.chord);
  world.step();
  unpackDisplay(packView(world).packet,view);
  assert.deepEqual(teeth(view,p.pos).marks,[]);
});
