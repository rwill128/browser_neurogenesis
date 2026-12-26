import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

async function exercise(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { createGpuFood } = await import('./observatory/gpuFood.mjs');
  const { particleDraws } = await import('./observatory/foodLight.mjs');
  const { freshStock } = await import('./full-sim/js/classes/plankton.mjs');
  const { device } = world.fluid.solver;
  const n = world.fluid.size, side = n*9/8, dx = world.width/n, dy = world.height/n;
  const to = new Uint32Array(n*n), flux = new Float32Array(n*n);
  const nutrientField = new Float32Array(side*side);
  // Leave one strip empty after each eight rows and columns. Freeze
  // shelf grains on land, with a separate open-water vent near a seam.
  const moved = i => i+Math.floor(i/8);
  const x = 8.5*dx, y = 8.5*dy;
  const distance = i => {
    const a=Math.abs((i%side+.5)*dx-x), b=Math.abs((Math.floor(i/side)+.5)*dy-y);
    return Math.hypot(Math.min(a,side*dx-a),Math.min(b,side*dy-b));
  };
  const land = new Float32Array(side*side);
  for (let i=0;i<land.length;i++) land[i]=Number(distance(i)>=160);
  for (let i=0; i<n*n; i++) {
    to[i] = moved(i%n) + side*moved(Math.floor(i/n));
    // Leave a dry margin for bilinear interpolation at the coast.
    flux[i] = distance(to[i])>=175 ? (i%5)/4 : 0;
    nutrientField[to[i]] = .5+(i%7)/8;
  }
  const vents = [{x,y,phase:0,period:180}];
  const position = {x:0,y:0};
  const point = {pos:position,prevPos:position,radius:1,mass:1,localReserve:5};
  const population = [{massPoints:[point],springs:[],currentMaxEnergy:10}];
  const plane = () => new Float32Array(side*side);
  // An unshifted climate would now be suppressing particle production.
  const fluid = {...world.fluid, size:side, land, depthField:plane().fill(1),
    climate:{delayAtIndex:i=>nutrientField[i] ? 12000 : 0}, Vx:plane(), Vy:plane()};
  const state = {particles:[], depthField:fluid.depthField, lightField:plane(), nutrientField};
  const tick = 19000, ticks = 64;
  const scene = createScene({...world, tick, population, state, fluid, rocks:[], spacing:{n,to,flux,vents},
    width:dx*side,height:dy*side,controls:{food:125},epochOrigin:0,regionalStart:0});
  let stage;
  try {
    stage = await createGpuFood(scene);
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    for (let t=0; t<ticks; t++) stage.encode(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
    const {food,grains} = await readScene({...scene,grains:scene.tracked.get('Particle state')},['food','grains']);
    const words=new Uint32Array(grains.buffer);
    const observed = [], expected = [];
    let ventCount = 0;
    for (let j=0; j<food.length; j+=4) {
      if (!food[j+3]) continue;
      if (words[j/4*10+8]===2) ventCount++;
      else observed.push([food[j],food[j+1],food[j+3]]);
    }
    const draws = particleDraws(world.seed);
    for (let t=1; t<=ticks; t++) {
      draws.start(tick+t);
      // 4× at 125% food makes exactly 28 shelf proposals every tick.
      for (let s=0; s<28; s++) {
        const draw = draws.next(), a = draw()*n, b = draw()*n;
        const i = Math.floor(a)+n*Math.floor(b);
        if (draw()>=flux[i]) continue;
        expected.push([moved(a)*dx,moved(b)*dy,freshStock(world.rules,true,nutrientField[to[i]])]);
      }
    }
    const byX = (a,b)=>a[0]-b[0];
    expected.sort(byX);
    observed.sort(byX);
    const error = Math.max(...observed.map((row,i)=>Math.max(...row.map((v,j)=>Math.abs(v-expected[i]?.[j])))));
    return {actual:observed.length,expected:expected.length,error,ventCount};
  } finally { stage?.destroy(); scene.destroy(); }
}

test('Wider seas retain shelf proposals, local energy and relocated vent pulses on the GPU', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const basin = await startChrome({seed:1321,scale:4,habitat:'tidelands',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:exercise});
  t.after(()=>basin.dispose());
  const {actual,expected,error,ventCount} = await basin.intervene();
  assert.equal(actual,expected);
  assert.ok(error<.001, 'maximum position or energy error '+error);
  assert.ok(ventCount>0);
});
