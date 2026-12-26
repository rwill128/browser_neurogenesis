import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { launchFeatures } from '../../sim-server/public/observatory/worldFeatures.mjs';
import { CELL_ROLES } from '../../sim-server/public/observatory/gpuPopulation.mjs';

test('GPU cell bins run from dedicated thorns through swivels',()=>{
  assert.deepEqual(CELL_ROLES,Array.from({length:16},(_,i)=>i-1));
});

async function inspectPopulation(world) {
  const { createGpuWorld, readScene } = await import('./observatory/gpuWorld.mjs');
  const { RECORD_WORDS } = await import('./observatory/gpuLifecycle.mjs');
  const { EXTENSOR_ROWS, SWIVEL_ROWS } = await import('./observatory/gpuJoints.mjs');
  const { CELL_ROLES } = await import('./observatory/gpuPopulation.mjs');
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

    const { records,live,edges,pigments,extensors,seeds } = await readScene(
      { ...scene, pigments:scene.tracked.get('Cell identity') },['records','live','edges','pigments','extensors','seeds']);
    const words = new Uint32Array(records.buffer);
    const seedWords = new Uint32Array(seeds.buffer);
    const empty = () => ({fang:0,mouth:0,leaf:0,mixed:0,none:0});
    const expected = { tick:sim.tick, population:0, cells:0, links:0, juveniles:0, evolved:0,
      reservedBodies:0,reservedCells:0,reservedLinks:0,seeds:0,
      cellCounts:Array(CELL_ROLES.length).fill(0), carrierCounts:Array(CELL_ROLES.length).fill(0),
      extensibleLinks:0,extensibleBodies:0,
      feedingPlans:empty(), reproducingPlans:empty(), blueArmor:0, blueArmorParents:0,
      violetPoison:0, violetPoisonParents:0, violetReady:0 };
    for (let k=0;k<words.length;k+=RECORD_WORDS) {
      const start = words[k], count = words[k+1];
      expected.reservedBodies+=Number(count>0);
      expected.reservedCells+=count;
      expected.reservedLinks+=words[k+3];
      if(seedWords[16*(k/RECORD_WORDS)+11]===1){
        if(!count || live.subarray(4*start,4*(start+count)).some((value,j)=>j%4===2 && value))
          throw Error('Drifting embryo needs its own dormant mesh');
        expected.seeds++;
      }
      if (!live.subarray(4*start,4*(start+count)).some((value,j)=>j%4===2 && value)) continue;
      expected.population++;
      let extensible=0;
      for(let e=words[k+2];e<words[k+2]+words[k+3];e++) {
        const a=edges[4*e],b=edges[4*e+1];
        if(a!==b && live[4*a+2] && live[4*b+2] && extensors[4*e*EXTENSOR_ROWS]>0) extensible++;
      }
      expected.extensibleBodies+=Number(extensible>0);
      expected.extensibleLinks+=extensible;
      if (words[k+13]<words[k+14]) expected.juveniles++;
      if (words[k+12]>words[k+15]) expected.evolved++;
      const organs = new Set(), living = new Set();
      let armored = false, violet = false, armed = false;
      for (let i=start;i<start+count;i++) {
        // Include unexpressed tissue. Strip growth and copy tags while
        // preserving -1, the renderer's distinct thorn code.
        const type = (pigments[4*i+3]+1)%16-1;
        if (live[4*i+2]) {
          expected.cells++;
          expected.cellCounts[type+1]++;
          living.add(type);
        }
        if (type===BLUE_ARMOR && live[4*i+2]) armored = true;
        if (type===VIOLET_POISON) {
          violet = true;
          if (live[4*i+2]) armed = true;
        }
        if (type===NodeType.PREDATOR) organs.add('fang');
        if (type===NodeType.EATER) organs.add('mouth');
        if (type===NodeType.PHOTOSYNTHETIC) organs.add('leaf');
      }
      for (const type of living) expected.carrierCounts[type+1]++;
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
    scene.device.queue.writeBuffer(events,4*poison,Uint32Array.of(7,6,11,8,15,4));
    const grown = await inspect();
    const saved = await sim.save();
    sim.submit(64,camera);
    await sim.done();
    await sim.restore(saved);
    const restored = await inspect();
    // Cover even the roles disabled in this world. One synthetic body
    // carries two of each type and a third inactive copy. Never advance it.
    const records = new Uint32Array(scene.records.size/4);
    const n=CELL_ROLES.length;
    records[1]=3*n;
    records[3]=3;
    const pattern = new Float32Array(3*n*4), live = new Float32Array(3*n*4);
    for(let i=0;i<3*n;i++) {
      pattern[4*i+2]=CELL_ROLES[i%n];
      live[4*i+2]=+(i>=n);
    }
    scene.device.queue.writeBuffer(scene.records,0,records);
    scene.device.queue.writeBuffer(scene.pattern,0,pattern);
    scene.device.queue.writeBuffer(scene.live,0,live);
    // A broken link and a dead swivel have the strongest signals. Neither
    // belongs in the index. Keep the winning extension and its own limit.
    const rods=new Float32Array(3*EXTENSOR_ROWS*4);
    for(const [i,[limit,current]] of [[1,.9],[.75,.05],[.5,.25]].entries()){
      rods[4*EXTENSOR_ROWS*i]=limit;
      rods[4*(EXTENSOR_ROWS*(i+1)-1)]=current;
    }
    scene.device.queue.writeBuffer(scene.edges,0,Float32Array.of(0,n,5,1, n,n+1,5,1, n+1,n+2,5,1));
    scene.device.queue.writeBuffer(scene.extensors,0,rods);
    const pivots=new Float32Array(3*n*SWIVEL_ROWS*4);
    for(const end of [n,2*n])pivots[4*(SWIVEL_ROWS*end-1)+1]=1;
    scene.device.queue.writeBuffer(scene.swivels,0,pivots);
    const allRoles=await sim.census();
    const jointSummary=Array.from((await readScene(scene,['jointIndex'])).jointIndex.slice(0,4));
    return { opening, grown, restored, allRoles, jointSummary, error:(await scene.device.popErrorScope())?.message };
  } finally { sim.destroy(); }
}

test('GPU cell, carrier and inherited plan counts match full snapshots through save and restore', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const host = await startChrome({
    ...launchFeatures(), scale:4, habitat:'archipelago', seed:1467904446,
    controller:'genetic', spawnEyes:false, planFloorEnabled:false,
  },{intervene:inspectPopulation});
  t.after(()=>host.dispose());
  const { opening,grown,restored,allRoles,jointSummary,error } = await host.intervene();
  assert.equal(error,undefined);
  assert.deepEqual(allRoles.cellCounts,Array(CELL_ROLES.length).fill(2));
  assert.deepEqual(allRoles.carrierCounts,Array(CELL_ROLES.length).fill(1));
  assert.deepEqual([allRoles.extensibleLinks,allRoles.extensibleBodies],[2,1]);
  assert.deepEqual(jointSummary,[1,2,.25,.5]);
  for (const { census,expected,sizes } of [opening,grown,restored]) {
    // One read for 30 counters, two role histograms, clock, life and seed totals.
    assert.deepEqual(sizes,[4*(30+2*CELL_ROLES.length+1+24+4)]);
    assert.equal(census.population,opening.census.population+census.births-census.deaths);
    assert.equal(census.seedsReleased,census.seeds+census.seedsSprouted+census.seedsEaten);
    assert.ok(census.seedsDispersed<=census.seedsSprouted);
    assert.equal(census.cellCounts.reduce((a,b)=>a+b,0),census.cells);
    for (const key of Object.keys(expected)) assert.deepEqual(census[key],expected[key],key+' at tick '+expected.tick);
  }
  assert.equal(opening.census.births,0);
  assert.ok(opening.census.juveniles>0);
  assert.ok(grown.census.births>0 && grown.census.grown>0);
  assert.ok(Object.values(grown.census.reproducingPlans).some(n=>n>0));
  const { violetTipHits,violetStemHits,poisonDeaths } = grown.census;
  assert.deepEqual([violetTipHits,violetStemHits,poisonDeaths],[7,6,11]);
  assert.deepEqual([grown.census.preyEaten,grown.census.cellsEaten,grown.census.linkKills],[8,15,4]);
  assert.deepEqual(restored.census,{...grown.census,violetTipHits:0,violetStemHits:0,poisonDeaths:0,
    preyEaten:0,cellsEaten:0,linkKills:0});
});
