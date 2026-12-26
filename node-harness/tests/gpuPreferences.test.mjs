import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const chrome = {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

async function comparePreferences(world) {
  const {createScene, readScene} = await import('./observatory/gpuWorld.mjs');
  const {createGpuContacts} = await import('./observatory/gpuContacts.mjs');
  const {createGpuPursuit} = await import('./observatory/gpuPursuit.mjs');
  const {markers} = await import('./full-sim/js/engine/kinRecognition.mjs');
  const {NodeType:N} = await import('./full-sim/js/classes/constants.js');
  const {motionPhenotype, mixPreference} = await import('./full-sim/js/classes/geneticMotion.mjs');
  const {habitatCourse} = await import('./full-sim/js/classes/habitatCourse.mjs');

  const {fluid,state} = world;
  const {size:n, scaleX, scaleY} = fluid;
  const {device} = fluid.solver;
  device.pushErrorScope('validation');
  // Three independent slopes. The first and third rows are under water.
  // Later rows are flat. Compare all ring sampling to the CPU reference.
  for (let i=0; i<n*n; i++) {
    const x = ((i%n)+.5)*scaleX;
    const y = (Math.floor(i/n)+.5)*scaleY;
    const v = Math.min(1,Math.max(0,(x-450)/100));
    state.lightField[i] = y < 200 ? v : .25;
    fluid.land[i] = y >= 200 && y < 400 ? v : 0;
    state.depthField[i] = y >= 400 && y < 600 ? v : .1;
  }
  const population = [];
  function add(x,y,g={},marker=0) {
    const p = {pos:{x,y},prevPos:{x,y},mass:1,radius:2,localReserve:60,nodeType:N.JET};
    const b = {id:population.length,currentMaxEnergy:100,massPoints:[p], motionGene:{sunSense:false,...g},
      surfaceGenes:Object.fromEntries(markers.map(name=>[name,marker])), springs:[]};
    population.push(b);
    return b;
  }
  add(500,100,{sunSense:true,sunTarget:.9,sunWeight:.8});
  add(505,300,{landSense:true,landTarget:.2,landWeight:.7});
  add(500,500,{waterSense:true,waterTarget:.9,waterWeight:.9});
  add(500,700,{sunSense:true,sunTarget:1,sunWeight:1});
  const seek = {spacingSense:true, spacingWeight:.5, spacingGap:.5, spacingSimilar:true};
  add(500,900,seek);
  add(470,900,{},1); // nearer but different
  add(560,900);
  add(500,1100,{...seek,spacingSimilar:false});
  add(520,1100,{},1);
  add(440,1100);
  add(500,1300,seek); add(540,1300); // surface gap exactly 36
  add(500,1500,seek); add(610,1500); // beyond the sensing range
  const source = {...world, state:{...state,particles:[]}, population, rocks:[]};
  const scene = createScene(source);
  const contacts = await createGpuContacts(scene);
  const steering = await createGpuPursuit(scene,contacts);
  const baseline = {x:0,y:.4,keep:.6};
  const initial = new Float32Array(population.flatMap(()=>[baseline.x,baseline.y,baseline.keep,0]));
  device.queue.writeBuffer(scene.cues,0,initial);
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  steering.encode(pass);
  pass.end();
  device.queue.submit([encoder.finish()]);
  const {cues} = await readScene(scene,['cues']);
  const error = await device.popErrorScope();
  contacts.destroy(); scene.destroy();
  if (error) throw new Error(error.message);

  const sample = {size:n,scaleX,scaleY,depthField:state.depthField,lightField:state.lightField,land:fluid.land};
  const expected = population.slice(0,4).map(b=>{
    const cue = habitatCourse(b,motionPhenotype(b.motionGene),sample,fluid.config,b.massPoints[0].pos);
    const v = mixPreference(baseline,cue);
    return [v.x,v.y,v.keep];
  });
  return {expected, rows:population.map((_,i)=>Array.from(cues.slice(i*4,i*4+3)))};
}

test('GPU spacing and habitat mix ring readings and preferred surface distance with other drives', chrome, async t => {
  const basin = await startChrome({seed:1467904446,scale:4,habitat:'tidelands',
    controller:'genetic',dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},
    {intervene:comparePreferences});
  t.after(()=>basin.dispose());
  const {expected,rows} = await basin.intervene();
  function check(i, expected) {
    for (let k=0; k<3; k++) assert.ok(Math.abs(rows[i][k]-expected[k])<1e-4,
      'row '+i+' field '+k+' got '+rows[i][k]+' expected '+expected[k]);
  }
  for (const [i,v] of expected.entries()) check(i,v);
  assert.ok(rows[0][0]>.6 && rows[1][0]<-.6 && rows[2][0]>.8);
  check(3,[0,.4,.6]);
  check(4,[10/Math.hypot(20,12),.2,.3]);
  check(7,[-10/Math.hypot(20,12),.2,.3]);
  check(10,[0,.2,.3]);
  check(12,[0,.4,.6]);
});
