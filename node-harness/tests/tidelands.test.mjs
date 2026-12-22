import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { groundAt } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { createBasin, dimensions } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { location, shoreGroups } from '../../sim-server/public/observatory/shoreLife.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { TERRAIN_INTERVAL } from '../../sim-server/public/observatory/terrainEpoch.mjs';

async function world(t, habitat = 'tidelands', scale = 1, seed = 1321) {
  const w = await createBasin({ habitat, seed, scale, controller:'adaptive', gpu:false });
  t.after(() => w.dispose());
  return w;
}

test('the surf spans a periodic seam and a body can plant a foot without beaching all of its cells', () => {
  const f = { size:2, scaleX:3, scaleY:2, land:Float32Array.of(0,1,0,1) };
  assert.equal(groundAt(f,0,0), .5);
  assert.equal(groundAt(f,6,4), .5);
  assert.equal(groundAt(f,-1.5,-3), 1);
  const foot = { pos:{x:4.5,y:1}, canBeGrabber:true, isGrabbing:true };
  const fin = { pos:{x:7.5,y:1} };
  assert.deepEqual(location(f,[foot,fin]), { zone:'shore', planted:1 });
  assert.deepEqual(location(f,[foot]), { zone:'land', planted:1 });
  assert.deepEqual(location(f,[fin]), { zone:'water', planted:0 });
  assert.throws(() => dimensions(4,176,'tidelands'), /Tidelands/);
});

test('a moving seabed does not submerge the islands and a save preserves the next step',async t=>{
  const w = await world(t,'tidelands',2,13);
  const initial = w.fluid.land.slice();
  while (w.tick < TERRAIN_INTERVAL) w.step();
  assert.deepEqual(w.fluid.land, initial);
  assert.ok(initial.some(x=>x===1) && initial.some(x=>x===0));
  assert.ok(initial.every((x,i)=>x<.5 || w.state.depthField[i]===0));
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.deepEqual(copy.fluid.land, w.fluid.land);
  assert.deepEqual(copy.state.depthField, w.state.depthField);
  assert.deepEqual(copy.regions.transmission,w.regions.transmission);
  assert.deepEqual(copy.fluid.reefDrag,w.fluid.reefDrag);
  const bytes = async w=>Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
  w.step();
  copy.step();
  assert.ok((await bytes(w)).equals(await bytes(copy)));
});

test('live frames, borrowed shapes and reverse seeks agree on planted feet and shoreline positions',async t=>{
  const w=await world(t,'tidelands',4);
  const ids=view=>Object.values(shoreGroups(view)).map(list=>list.map(b=>b.id));
  const path=await mkdtemp(join(tmpdir(),'ng-shore-'));
  t.after(()=>rm(path,{recursive:true,force:true}));
  const file=join(path,'shore.ngv');
  const writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  const first=ids(w);
  assert.equal(first[3].length,0);
  await writer.capture(w);
  for(let i=0;i<10;i++) w.step();
  const second=ids(w);
  assert.ok(second.every(list=>list.length>0));
  assert.equal(second[0].length+second[1].length+second[2].length,w.population.length);
  await writer.capture(w);
  await writer.finish();
  const { packet } = packView(w);
  const live = unpackDisplay(packet);
  assert.deepEqual(ids(live),second);
  assert.throws(()=>unpackRecording({...packet, plantedSlots:[2,2]}), /planted/);
  assert.throws(()=>unpackRecording({...packet, plantedSlots:[packet.counts.points]}), /planted/);
  const film=await openReview(new Blob([await readFile(file)]));
  const { view:late }=await film.frame(1);
  const { view:early }=await film.frame(0);
  assert.equal(late.fluid.land, early.fluid.land);
  assert.deepEqual(ids(late),second);
  assert.deepEqual(ids(early),first);
  assert.ok(late.population.every(b=>!b.shape));
  const sea=await world(t,'archipelago',4);
  const ocean=packView(sea).packet;
  assert.throws(()=>unpackRecording({...ocean,plantedSlots:[1]}),/planted/);
  unpackDisplay(ocean,live);
  assert.equal(live.fluid.land,undefined);
  assert.ok(live.population.every(b=>b.massPoints.every(p=>!p.planted)));
});
