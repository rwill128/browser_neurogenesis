import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const chrome = {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

// Exercise the device hooks directly to force an allocation into a
// previously retired range and make it possible to isolate silent genes.
async function family(world) {
  const {createScene,readScene} = await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle} = await import('./observatory/gpuLifecycle.mjs');
  const {createGpuFood} = await import('./observatory/gpuFood.mjs');
  const {createGpuMotion} = await import('./observatory/gpuMotion.mjs');
  const {createGpuPursuit} = await import('./observatory/gpuPursuit.mjs');
  const {createGpuContacts} = await import('./observatory/gpuContacts.mjs');
  const {NodeType:N} = await import('./full-sim/js/classes/constants.js');
  const b = world.population.find(b=>b.massPoints.length>=4);
  b.growthGenome = undefined;
  b.motionGene = {...b.motionGene, preySense:1, foodSense:1, foodApproach:1, foodCross:.5,
    preyApproach:.8, preyCross:.5, spacingSense:0,sunSense:0,waterSense:0,landSense:0};
  for (const [i,p] of b.massPoints.entries()) {
    const xy = {x:100+i*12, y:100};
    Object.assign(p,{pos:xy,prevPos:{...xy},nodeType:[N.JET,N.PREDATOR,N.EATER][i] ?? N.PHOTOSYNTHETIC,
      thorn:false, shell:0,localReserve:50});
  }
  b.currentMaxEnergy = b.massPoints.length*100;
  if (b.provisions) b.provisions.held = 6;
  const grain = {pos:{x:124,y:100},vel:{x:0,y:0},radius:1,life:1,walkKey:8,walkAge:0,detritusEnergy:12};
  world.fluid.land.fill(1);
  const source = {...world, population:[b], rocks:[], controls:{food:0}, state:{...world.state,particles:[grain]}};
  const scene = createScene(source,{dynamic:true,expansion:3});
  const {device,tracked} = scene;
  device.pushErrorScope('validation');
  setupLifecycle(scene);
  const contacts = await createGpuContacts(scene);
  const food = await createGpuFood(scene);
  const motion = await createGpuMotion(scene);
  const pursuit = await createGpuPursuit(scene,contacts);
  const n = scene.points.length, edges = scene.links.length;
  const inspect = {
    device, live:scene.live, food:scene.food, cues:scene.cues, forces:scene.forces,
    digestion:tracked.get('Digestion'), mouths:tracked.get('Mouths'),
    motors:tracked.get('Body frame and motor genes'),
    hunters:tracked.get('Pursuit inclinations and memory'),
    prefs:tracked.get('Preferred neighbors and habitat'),
  };
  const names = ['digestion','mouths','motors','hunters','prefs'];
  function run(fn) {
    const e = device.createCommandEncoder(),pass = e.beginComputePass();
    fn(pass); pass.end(); device.queue.submit([e.finish()]);
  }
  function setAlive(i,alive) {
    device.queue.writeBuffer(scene.live,i*16+8,new Float32Array([+alive]));
  }
  setAlive(0,false); setAlive(2,false);
  run(pass=>{food.encode(pass);pursuit.encode(pass);motion.encode(pass);});
  const asleep = await readScene(inspect,['food','live','forces']);
  setAlive(0,true); setAlive(2,true);
  run(pass=>{food.encode(pass);pursuit.encode(pass);motion.encode(pass);});
  const awake = await readScene(inspect,['food','live','forces']);
  function event(src,dst,seed,retire=false) {
    const words = new Uint32Array(24);
    words[0] = 1;
    words.set([src,dst,src*n,dst*n,n,src*edges,dst*edges,edges,0,dst+1,src,seed],4);
    device.queue.writeBuffer(retire ? scene.lost : scene.jobs,0,words);
    run(pass=>{
      for (const hook of retire ? scene.retireHooks : scene.spawnHooks) hook(pass,1);
    });
  }
  function profile(state,i) {
    const part = (name,length,first,last) => Array.from(state[name].slice(i*length+first,i*length+last));
    return [...part('motors',16,4,15),...part('digestion',14,4,11),state.digestion[14*i+12],
      ...part('hunters',20,4,16),...part('prefs',24,2,24)];
  }
  event(0,1,0);
  const clone = await readScene(inspect,names);
  // Probe a bounded set of real mutation keys, then propagate one
  // changed response through a second unmutated birth.
  let child, changed = false;
  const founder = profile(clone,0);
  for (let seed=1;seed<=40;seed++) {
    event(0,1,seed);
    child = profile(await readScene(inspect,names),1);
    if (child.some((v,i)=>v!==founder[i])) { changed = true; break; }
  }
  event(1,2,0);
  const grandchild = profile(await readScene(inspect,names),2);
  event(1,0,0,true);
  const retired = await readScene(inspect,names);
  event(0,1,0);
  const reused = profile(await readScene(inspect,names),1);
  const error = await device.popErrorScope();
  food.destroy(); contacts.destroy(); scene.destroy();
  if (error) throw new Error(error.message);
  return {n, asleep:[asleep.food[3],asleep.live[8],...asleep.forces.slice(0,4)],
    awake:[awake.food[3],awake.live[8]],founder, changed, child,grandchild,reused,
    clone:profile(clone,1), mouth:clone.mouths[4*n], held:clone.digestion[14+11],
    previous:clone.hunters[20+16],
    spans:[retired.motors[17],new Uint32Array(retired.digestion.buffer)[15],retired.hunters[21],retired.prefs[25]]};
}

test('GPU buds wait, offspring inherit motor and sensor mutations, and retired owners lose their ranges', chrome, async t => {
  const basin = await startChrome({seed:1467904446,scale:4,habitat:'tidelands',
    controller:'genetic',dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},
    {intervene:family});
  t.after(()=>basin.dispose());
  const r = await basin.intervene();
  assert.deepEqual(r.asleep,[12,50,0,0,0,0]);
  assert.equal(r.awake[0],0);
  assert.ok(r.awake[1]>50);
  assert.equal(r.mouth,r.n+2);
  assert.equal(r.previous,-1);
  assert.equal(r.held,0);
  assert.ok(r.founder.every(Number.isFinite));
  assert.deepEqual(r.clone,r.founder);
  assert.ok(r.changed);
  assert.deepEqual(r.grandchild,r.child);
  assert.deepEqual(r.reused,r.founder);
  assert.deepEqual(r.spans,[0,0,0,0]);
});
