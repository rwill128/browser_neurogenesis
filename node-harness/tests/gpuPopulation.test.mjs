import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { launchFeatures } from '../../sim-server/public/observatory/worldFeatures.mjs';

async function inspectPopulation(world) {
  const { createGpuWorld, readScene } = await import('./observatory/gpuWorld.mjs');
  const { RECORD_WORDS } = await import('./observatory/gpuLifecycle.mjs');
  const { BLUE_ARMOR, VIOLET_POISON } = await import('./observatory/gpuMorphology.mjs');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  const canvas = document.createElement('canvas');
  const camera = { x:world.width/2, y:world.height/2, zoom:0.1 };
  const sim = await createGpuWorld(world,canvas);
  const scene = sim.scene;
  scene.device.pushErrorScope('validation');

  async function inspect() {
    // Measure only the production census. The independent reference below
    // deliberately downloads the complete geometry and render identities.
    const map = GPUBuffer.prototype.mapAsync;
    const sizes = [];
    GPUBuffer.prototype.mapAsync = function(mode,offset=0,size=this.size-offset) {
      sizes.push(size);
      return map.call(this,mode,offset,size);
    };
    let census;
    try { census = await sim.census(); }
    finally { GPUBuffer.prototype.mapAsync = map; }

    const { records,live,edges,pigments } = await readScene(
      { ...scene, pigments:scene.tracked.get('Cell identity') },['records','live','edges','pigments']);
    const words = new Uint32Array(records.buffer);
    const empty = () => ({fang:0,mouth:0,leaf:0,mixed:0,none:0});
    const expected = { tick:sim.tick, population:0, cells:0, links:0, juveniles:0, evolved:0,
      feedingPlans:empty(), reproducingPlans:empty(), blueArmor:0, blueArmorParents:0,
      violetPoison:0, violetPoisonParents:0, violetReady:0 };
    for (let k=0;k<words.length;k+=RECORD_WORDS) {
      const start = words[k], count = words[k+1];
      if (!count || !live[4*start+2]) continue;
      expected.population++;
      if (words[k+13]<words[k+14]) expected.juveniles++;
      if (words[k+12]>words[k+15]) expected.evolved++;
      const organs = new Set();
      let armored = false, violet = false, armed = false;
      for (let i=start;i<start+count;i++) {
        if (live[4*i+2]) expected.cells++;
        // Include unexpressed tissue. Strip growth and copy tags while
        // preserving -1, the renderer's distinct thorn code.
        const type = (pigments[4*i+3]+1)%16-1;
        if (type===BLUE_ARMOR && live[4*i+2]) armored = true;
        if (type===VIOLET_POISON) {
          violet = true;
          if (live[4*i+2]) armed = true;
        }
        if (type===NodeType.PREDATOR) organs.add('fang');
        if (type===NodeType.EATER) organs.add('mouth');
        if (type===NodeType.PHOTOSYNTHETIC) organs.add('leaf');
      }
      const diet = organs.size>1 ? 'mixed' : organs.values().next().value ?? 'none';
      if (armored) {
        expected.blueArmor++;
        if (words[k+24]>0) expected.blueArmorParents++;
      }
      if (violet) {
        expected.violetPoison++;
        if (words[k+24]>0) expected.violetPoisonParents++;
        if (armed) expected.violetReady++;
      }
      expected.feedingPlans[diet]++;
      if (words[k+24]>0) expected.reproducingPlans[diet]++;
    }
    for (let i=0;i<edges.length;i+=4) {
      const a=edges[i], b=edges[i+1];
      if (a!==b && live[4*a+2] && live[4*b+2]) expected.links++;
    }
    return { census, expected, sizes };
  }
  try {
    const opening = await inspect();
    for (let i=0;i<24;i++) sim.submit(64,camera);
    sim.submit(3,camera); // Between lifecycle visits, before dead slots are reclaimed.
    // Session counts are transient, like the flashes that mark the hits.
    const { events,poison } = scene.fangView;
    scene.device.queue.writeBuffer(events,4*poison,Uint32Array.of(7,6,11));
    const grown = await inspect();
    const saved = await sim.save();
    sim.submit(64,camera);
    await sim.done();
    await sim.restore(saved);
    const restored = await inspect();
    return { opening, grown, restored, error:(await scene.device.popErrorScope())?.message };
  } finally { sim.destroy(); }
}

test('GPU population and parent counts match the full inherited feeding plans through save and restore', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const host = await startChrome({
    ...launchFeatures(), scale:4, habitat:'archipelago', seed:1467904446,
    controller:'genetic', spawnEyes:false, planFloorEnabled:false,
  },{intervene:inspectPopulation});
  t.after(()=>host.dispose());
  const { opening,grown,restored,error } = await host.intervene();
  assert.equal(error,undefined);
  for (const { census,expected,sizes } of [opening,grown,restored]) {
    assert.equal(sizes.length,1);
    assert.ok(sizes[0]>0 && sizes[0]<=256,'Census mapped '+sizes[0]+' bytes');
    for (const key of Object.keys(expected)) assert.deepEqual(census[key],expected[key],key+' at tick '+expected.tick);
  }
  assert.equal(opening.census.births,0);
  assert.ok(opening.census.juveniles>0);
  assert.ok(grown.census.births>0 && grown.census.grown>0);
  assert.ok(Object.values(grown.census.reproducingPlans).some(n=>n>0));
  const { violetTipHits,violetStemHits,poisonDeaths } = grown.census;
  assert.deepEqual([violetTipHits,violetStemHits,poisonDeaths],[7,6,11]);
  assert.deepEqual(restored.census,{...grown.census,violetTipHits:0,violetStemHits:0,poisonDeaths:0});
});
