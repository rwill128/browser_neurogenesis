import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { foodVents, VENT_RADIUS, ventTiles } from '../../sim-server/public/observatory/foodVents.mjs';
import { wrapDelta } from '../../sim-server/public/full-sim/js/engine/topology.mjs';

test('Vent beds wrap, respect coastal clearance and leave space around rocks', () => {
  const size=128, width=1280, height=960;
  const lightField=new Float32Array(size**2), depthField=lightField.slice().fill(1), land=lightField.slice();
  const basin={width,height,fluid:{size,land,depthField},state:{lightField}};
  const site={x:5,y:3.75,clearance:260};
  const tiles=ventTiles(basin,site);
  assert.equal(new Set(tiles).size,tiles.length);
  assert.ok(tiles.includes(size**2-1) && tiles.length>700);
  const rock={x:width-40,y:height-15,radius:28};
  lightField[1]=.1; depthField[2]=.7; land[3]=1;
  const open=ventTiles({...basin,rocks:[rock]},site);
  assert.ok(open.length>500 && open.length<tiles.length);
  for (const k of [1,2,3]) assert.ok(tiles.includes(k) && !open.includes(k));
  for(const i of open){
    const x=(i%size+.5)*10, y=(Math.floor(i/size)+.5)*7.5;
    const distance=p=>Math.hypot(wrapDelta(x-p.x,width),wrapDelta(y-p.y,height));
    assert.ok(distance(site)+6.25<=VENT_RADIUS);
    assert.ok(distance(rock)>=rock.radius+2+6.25);
  }
  const narrow=ventTiles(basin,{...site,clearance:112});
  assert.ok(narrow.length>250 && narrow.length<open.length);
  assert.deepEqual(ventTiles({...basin,rocks:[rock]},site),open);
});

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
  const { philox4x32 } = await import('./full-sim/js/engine/counterRandom.mjs');
  const { freshStock } = await import('./full-sim/js/classes/plankton.mjs');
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
  // Independent accounting for the unchanged pulse clocks. No food
  // shortage, shelf output, consumption or spoilage in the control window.
  const a=new Uint32Array(4);
  let pulses=0, supply=0;
  for(let tick=1;tick<=320;tick++) sites.forEach(({period,phase},index)=>{
    philox4x32(tick,0,index,0,world.seed,0x56454e54,a);
    const crest=Math.max(0,Math.cos(phase+2*Math.PI*tick/period));
    if(a[2]/2**32 < .055+.49*crest**4){
      pulses++;
      supply+=freshStock(world.rules,fluid.land,.85+.5*a[3]/2**32);
    }
  });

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
      let total=0, near=0, far=0, stockSum=0, ordinary=0;
      for (let i=0; i<capacity; i++) {
        const [px,py,,stock] = snap.food.subarray(4*i,4*i+4);
        if (!(stock>0)) continue;
        total++;
        if (words[10*i+8]!==2) ordinary++;
        stockSum+=stock;
        const d=Math.min(...sites.map(s=>Math.hypot(gap(s.x,px,width),gap(s.y,py,height))));
        if(d<36) near++;
        if(d>96) far++;
      }
      if (total+free!==capacity) throw Error('Particle slots lost or double allocated');
      return {total,ordinary,near,far,stockSum,energy:snap.live[0],stores:snap.stomach[11]};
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
  return {control,eating,off,full,pulses,supply};
}

test('Deep GPU vents launch finite edible particles with no light or current', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const basin = await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:exercise});
  t.after(()=>basin.dispose());
  const {control,eating,off,full,pulses,supply} = await basin.intervene();
  t.diagnostic(JSON.stringify({control,pulses,supply}));
  assert.equal(control.ordinary,0);
  assert.ok(control.total>100);
  assert.equal(control.total,pulses);
  assert.ok(Math.abs(control.stockSum-supply)<supply*1e-6);
  assert.ok(control.near < .15*control.total);
  assert.ok(control.far > .4*control.total);
  assert.equal(control.energy,100);
  assert.equal(control.stores,0);
  assert.ok(eating.energy>100 && eating.stores>0);
  assert.equal(off.total,0);
  assert.equal(off.energy,100);
  assert.equal(full.total,8);
});
