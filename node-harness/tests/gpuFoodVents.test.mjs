import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { foodVents } from '../../sim-server/public/observatory/foodVents.mjs';

test('Offshore vents keep their spacing and clearance across the world seam', () => {
  const size = 128, width = 1280, height = 960;
  const lightField = new Float32Array(size ** 2), depthField = lightField.slice().fill(1);
  const land = lightField.slice();
  const basin = {seed:1321, area:4, width, height, fluid:{size,land,depthField}, state:{lightField}};
  const sites = foodVents(basin);
  assert.equal(sites.length, 2);
  assert.deepEqual(foodVents(basin), sites);
  const [a,b] = sites;
  const gap = (x,y,span) => Math.min(Math.abs(x-y),span-Math.abs(x-y));
  assert.ok(Math.hypot(gap(a.x,b.x,width),gap(a.y,b.y,height)) >= 410);
  const moved = foodVents({...basin,rocks:[{...a,radius:80}]});
  assert.ok(moved.length && moved.every(p => Math.hypot(gap(a.x,p.x,width),gap(a.y,p.y,height))>=98));

  // Every row has bright water on one edge, a shallow bank on the other
  // axis and a dry strip down the middle. Test both sides of each seam.
  for (let i=0; i<size; i++) {
    lightField[i*size] = 1;
    depthField[i] = .5;
    land[i*size+size/2] = 1;
  }
  const isolated = foodVents(basin);
  assert.equal(isolated.length, 2);
  for (const p of isolated) {
    assert.ok(p.clearance >= 112);
    assert.ok(Math.min(p.x-10,width-p.x,p.y-7.5,height-p.y) >= p.clearance);
    assert.ok(Math.abs(p.x-width/2-5)-5 >= p.clearance);
  }
  lightField.fill(1);
  assert.deepEqual(foodVents(basin), []);
  lightField.fill(0);
  depthField.fill(.8);
  assert.deepEqual(foodVents(basin), []);
});

async function exercise(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { createGpuFood } = await import('./observatory/gpuFood.mjs');
  const { foodVents } = await import('./observatory/foodVents.mjs');
  const { NodeType:N } = await import('./full-sim/js/classes/constants.js');
  const { width, height, state, fluid } = world;
  const { device } = fluid.solver;
  device.pushErrorScope('validation');
  fluid.depthField.fill(1);
  state.depthField.fill(1);
  state.lightField.fill(0);
  fluid.Vx.fill(0);
  fluid.Vy.fill(0);
  const source = {...world,rocks:[],state:{...state,particles:[]}};
  const sites = foodVents(source);
  const {x,y} = sites[0];

  async function run(nodeType, food, capacity=2048) {
    const point = {pos:{x,y},prevPos:{x,y},radius:5,mass:1,nodeType,localReserve:100};
    const body = {massPoints:[point],currentMaxEnergy:1000,springs:[],provisions:{held:0},
      surfaceGenes:{optimum:1,affinity:0,breadth:.5,fringe:0,packing:1}};
    const water = Object.create(fluid);
    water.config = {...fluid.config,PARTICLE_POPULATION_CEILING:capacity};
    const scene = createScene({...source,fluid:water,controls:{...world.controls,food},population:[body]});
    let stage;
    try {
      stage = await createGpuFood(scene);
      for (let i=0; i<10; i++) {
        const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
        for (let t=0; t<32; t++) stage.encode(pass);
        pass.end();
        device.queue.submit([encoder.finish()]);
      }
      const snap = await readScene({...scene,grains:scene.tracked.get('Particle state'),
        grid:scene.tracked.get('Food bins'),stomach:scene.tracked.get('Digestion')},
        ['food','grains','grid','live','stomach']);
      const words = new Uint32Array(snap.grains.buffer);
      const free = new Uint32Array(snap.grid.buffer).at(-3);
      const gap = (a,b,span) => Math.min(Math.abs(a-b),span-Math.abs(a-b));
      let total=0, drifting=0, ordinary=0;
      for (let i=0; i<capacity; i++) {
        const [px,py,,stock] = snap.food.subarray(4*i,4*i+4);
        if (!(stock>0)) continue;
        total++;
        if (words[10*i+8]!==2) ordinary++;
        if (sites.every(s=>Math.hypot(gap(s.x,px,width),gap(s.y,py,height))>20)) drifting++;
      }
      if (total+free!==capacity) throw Error('Particle slots lost or double allocated');
      return {total,ordinary,drifting,energy:snap.live[0],stores:snap.stomach[11]};
    } finally {
      stage?.destroy();
      scene.destroy();
    }
  }
  const control = await run(N.PHOTOSYNTHETIC,100);
  const eating = await run(N.EATER,100);
  const off = await run(N.EATER,0);
  const full = await run(N.PHOTOSYNTHETIC,100,8);
  const error = await device.popErrorScope();
  if (error) throw Error(error.message);
  return {control,eating,off,full};
}

test('Deep GPU vents launch finite edible particles with no light or current', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const basin = await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:exercise});
  t.after(()=>basin.dispose());
  const {control,eating,off,full} = await basin.intervene();
  assert.equal(control.ordinary,0);
  assert.ok(control.total>100 && control.drifting>50);
  assert.equal(control.energy,100);
  assert.equal(control.stores,0);
  assert.ok(eating.energy>100 && eating.stores>0);
  assert.equal(off.total,0);
  assert.equal(off.energy,100);
  assert.equal(full.total,8);
});
