import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const chrome = {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

async function exercise(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { createGpuFood } = await import('./observatory/gpuFood.mjs');
  const { foodVector } = await import('./full-sim/js/classes/foodCourse.mjs');
  const { Particle } = await import('./full-sim/js/classes/Particle.js');
  const { NodeType:N } = await import('./full-sim/js/classes/constants.js');
  const { width, fluid, state } = world;
  const { device } = fluid.solver;
  device.pushErrorScope('validation');

  async function run(source, ticks, initialize) {
    const scene = createScene(source);
    let stage;
    try {
      initialize?.(scene);
      stage = await createGpuFood(scene);
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
      for (let t=0; t<ticks; t++) stage.encode(pass);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const out = await readScene(scene, ['food','cues','live']);
      if (Object.values(out).some(a => !a.every(Number.isFinite))) throw new Error('Non-finite output.');
      return out;
    } finally {
      stage?.destroy();
      scene.destroy();
    }
  }

  // Compare actual wet and dry particles against Particle.update, with
  // their exact opening flow, walk keys, decay and unsigned age counters.
  const particles = state.particles;
  const batch = await run(world, 8);
  const active = batch.food.filter((v,i) => (i%4===3) && v>0).length;
  const advancing = batch.cues.some((v,i) => i % 4 < 2 && v !== 0);
  let driftError = 0, samples = 0, dry = 0;
  for (const [i,p] of particles.entries()) {
    if (!batch.food[4*i+3] || batch.food[4*i+2] !== Math.fround(p.radius)) continue;
    const {x,y} = p.pos;
    for (let j=0; j<8; j++) p.update(1/60);
    if (p.pos.x === x && p.pos.y === y) dry++;
    driftError = Math.max(driftError, Math.hypot(batch.food[4*i]-p.pos.x,batch.food[4*i+1]-p.pos.y));
    samples++;
  }

  // Two real mouths claim the same scrap from opposite edges. The winner
  // has only four units of room, so six must remain available on tick two.
  fluid.depthField.fill(0); fluid.land.fill(0);
  fluid.Vx.fill(0); fluid.Vy.fill(0);
  const point = (x, energy, nodeType=N.EATER) => ({pos:{x,y:80}, prevPos:{x,y:80}, nodeType,
    radius:2, mass:1, localReserve:energy});
  const body = (...massPoints) => ({massPoints, currentMaxEnergy:100*massPoints.length,
    motionGene:{...world.population[0].motionGene, foodSense:true, foodApproach:1, foodCross:.75, foodLead:.6},
    surfaceGenes:{fringe:0,breadth:.1,affinity:0}, springs:[]});
  const grain = (x,energy=10) => Object.assign(Particle.forRestore(), {
    pos:{x,y:80}, vel:{x:0,y:.1}, walkKey:123456123, walkAge:1, life:1,
    radius:1, detritusEnergy:energy, fluidField:fluid,
  });
  const population = [
    body(point(1,50),point(5,50,N.JET)),
    body(point(width-2,96)),
    body(point(150,10,N.PHOTOSYNTHETIC)),
    body(point(300,10)),
    body(point(450,1)),
    body(point(600,50)),
    body(point(750,50)),
    body(point(900,50)),
    body(point(1050,50)),
  ];
  population[5].motionGene.foodSense = false;
  population[6].surfaceGenes.fringe = 1;
  population[7].provisions = {held:0};
  population[7].surfaceGenes.packing = 1;
  population[8].massPoints[0].shell = .5;
  const stock = [grain(width-1), grain(150), grain(300), grain(450), grain(600),
    grain(756), grain(900), grain(1050), {...grain(1200),life:.00001}];
  const setup = {...world, controls:{food:0}, state:{...state,particles:stock}, population};
  const disable = scene => device.queue.writeBuffer(scene.live,4*16+8,new Float32Array([0]));
  const first = await run(setup, 1, scene=>{
    disable(scene);
    // Simulate a mouth loaded with a stale positive coat value.
    device.queue.writeBuffer(scene.live,16*scene.index.get(population[8].massPoints[0])+12,Float32Array.of(.5));
  });
  const second = await run(setup, 2, disable);
  const expected = foodVector({foodApproach:1,foodCross:.5},-2,1,2);
  const error = await device.popErrorScope();
  if (error) throw new Error(error.message);
  return { driftError, samples, dry, initial:particles.length, active, advancing, expected,
    opening:Array.from(first.live.filter((v,i)=>i%4===0)),
    after:Array.from(second.live.filter((v,i)=>i%4===0)),
    cues:Array.from(first.cues.slice(0,40)),
    scrap:Array.from(first.food.slice(0,4)), remainder:second.food[3],
    spoiled:first.food[4*8+3] };
}

test('GPU mouths share one opening grid, consume finite stock and follow moving food', chrome, async t => {
  const basin = await startChrome({seed:1467904446, scale:4, habitat:'tidelands',
    controller:'genetic', dyes:false, fieldOrgans:false, spawnEyes:false, planFloorEnabled:false},
    {intervene:exercise});
  t.after(() => basin.dispose());
  const r = await basin.intervene();
  const close = (a,b) => assert.ok(Math.abs(a-b)<1e-4, a+' != '+b);
  assert.ok(r.samples>100 && r.dry>0 && r.samples>r.dry);
  assert.ok(r.driftError<.02, 'drift error '+r.driftError);
  assert.ok(r.advancing);
  assert.ok(r.active>r.initial, 'ambient supply must emit new stock under this seed');
  assert.deepEqual(r.opening, [50,50,100,10,10,1,60,60,57.5,60]);
  assert.deepEqual(r.after, [56,50,100,10,10,1,60,60,57.5,60]);
  close(r.scrap[2], Math.sqrt(.6));
  close(r.scrap[3], 6);
  assert.equal(r.remainder, 0);
  assert.equal(r.spoiled, 0);
  close(r.cues[0],r.expected.x);
  close(r.cues[1],r.expected.y);
  close(r.cues[2],0);
  close(r.cues[3],10);
  assert.deepEqual(r.cues.slice(0,4),r.cues.slice(4,8));
  assert.deepEqual(r.cues.slice(12,28),Array(4).fill([0,0,1,0]).flat());
});
