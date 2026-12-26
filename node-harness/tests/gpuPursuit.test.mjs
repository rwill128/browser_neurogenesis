import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const chrome = {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

async function trials(world) {
  const {createScene, readScene} = await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle} = await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts} = await import('./observatory/gpuContacts.mjs');
  const {createGpuFood} = await import('./observatory/gpuFood.mjs');
  const {createGpuPursuit} = await import('./observatory/gpuPursuit.mjs');
  const {BLUE_ARMOR} = await import('./observatory/gpuMorphology.mjs');
  const {markers} = await import('./full-sim/js/engine/kinRecognition.mjs');
  const {NodeType:N} = await import('./full-sim/js/classes/constants.js');
  const {mixMeals} = await import('./full-sim/js/classes/appetite.mjs');
  const {motionPhenotype} = await import('./full-sim/js/classes/geneticMotion.mjs');
  const {foodVector} = await import('./full-sim/js/classes/foodCourse.mjs');

  const population = [], particles = [], cases = {};
  const point = (x,y,nodeType,extras) => ({pos:{x,y},prevPos:{x,y},mass:1,radius:2,nodeType,
    localReserve:50,...extras});
  function body(massPoints, genes, extras) {
    const b = {id:population.length, massPoints, currentMaxEnergy:100*massPoints.length,
      surfaceGenes:Object.fromEntries(markers.map(m=>[m,0])), motionGene:genes, spatialGrid:{}, springs:[], ...extras};
    population.push(b);
    return b;
  }
  const prey = (x,y,extras) => body([point(x,y,N.PHOTOSYNTHETIC)],
    undefined, {surfaceGenes:Object.fromEntries(markers.map(m=>[m,1])), ...extras});
  function connect(b,i,j) {
    const p1=b.massPoints[i], p2=b.massPoints[j];
    b.springs.push({p1,p2,restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y),
      stiffness:1,dampingFactor:1});
  }
  function hunter(name,x,y,genes={},fang={}) {
    const b = body([point(x,y,N.PREDATOR,fang),point(x-10,y,N.JET)],{
      preySense:true, preyApproach:1, preyCross:.5, preyLead:.5,
      targetFidelity:0, pursuitTurn:0, interceptGain:0, ...genes});
    connect(b,0,1);
    cases[name] = b.massPoints[0];
    return b;
  }
  // A seam crossing brings the hunter's child within reach. A similar
  // stranger also lies closer than the dissimilar body on the right.
  const choose = hunter('spare',2,100,{}, {spareKin:true});
  prey(world.width-18,100,{parentBodyId:choose.id});
  prey(world.width-38,100,{surfaceGenes:choose.surfaceGenes});
  prey(72,100);
  hunter('ignore',2,300);
  prey(world.width-18,300,{pollenParentId:population.length-1});
  prey(72,300);

  hunter('loyal',350,100,{targetFidelity:1});
  const old = prey(390,100), other = prey(280,100);
  hunter('withdraw',350,300,{preyApproach:0});
  prey(420,300);
  hunter('intercept',350,500,{interceptGain:1});
  prey(390,500).massPoints[0].prevPos.y -= 1;
  hunter('turn',350,700,{pursuitTurn:1});
  const turning = population.at(-1);
  cases.outlet = turning.massPoints[1];
  prey(350,748);
  hunter('outside',350,900); prey(447,900);
  hunter('thorn',350,1100,{}, {thorn:true}); prey(390,1100);
  hunter('drained',350,1300,{}, {localReserve:1}); prey(390,1300);
  hunter('disabled',350,1500,{preySense:false}); prey(390,1500);

  hunter('retracted',850,500,{}, {fangExtension:0}); prey(890,500);
  hunter('threshold',850,700,{}, {localReserve:2}); prey(890,700);
  hunter('unsupported',850,900).springs.length = 0; prey(890,900);
  hunter('inactive',850,1100,{}, {venomLoad:1}); prey(890,1100);
  // The closer prey on the left is nearest to a folded tooth. The other
  // socket points right. Disable one opposing support, then the tooth.
  const pair = hunter('pair',1250,100);
  pair.massPoints.push(point(1260,100,N.JET),point(1310,100,N.PREDATOR),point(1300,100,N.JET));
  connect(pair,0,2); connect(pair,3,4); connect(pair,2,4);
  cases.pair = pair.massPoints[3];
  prey(1230,100); prey(1340,100);
  // More sockets than workgroup lanes. Only the very last tip can hunt.
  const long = hunter('last',1250,700,{}, {fangExtension:0});
  for (let k=2; k<64; k++) {
    long.massPoints.push(point(1250+5*k,700,N.PREDATOR,{thorn:k<63}));
    connect(long,k-1,k);
  }
  prey(1590,700);
  // A moving target tests the actual projected reach in the intercept
  // calculation, independently of the angle of its supporting spring.
  for (const [name,y,extension] of [['partial',300,.5],['whole',500,1]]) {
    hunter(name,1250,y,{interceptGain:1},{fangExtension:extension});
    prey(1260,y).massPoints[0].prevPos.y -= .025;
  }

  const stale=[];
  function contest(name,y,energy,plate=false,reserve=50) {
    const b = hunter(name,850,y,{foodSense:true,foodApproach:1,foodCross:.5,foodLead:.5,
      mealBias:.5,hungerBias:1,mealValue:.75,preyExposure:.75});
    b.massPoints[1].nodeType = N.EATER;
    b.creatureEnergy = 2*energy;
    for (const p of b.massPoints) p.localReserve = energy;
    const target = prey(890,y);
    target.massPoints[0].localReserve = reserve;
    if (plate) {
      target.massPoints[0].nodeType = BLUE_ARMOR;
      target.massPoints.push(point(910,y,N.PHOTOSYNTHETIC));
      connect(target,0,1);
    } else {
      stale.push(target.massPoints[0]);
    }
    particles.push({pos:{x:800,y},vel:{x:0,y:0}, radius:1, life:1, walkKey:24,
      walkAge:0,detritusEnergy:62});
    const g = motionPhenotype(b.motionGene);
    const food = {...foodVector(g,-40,0,2),offer:62};
    // Map the physical plate to the reference mixer's fully protected endpoint.
    const victim = {x:40/Math.hypot(40,2),y:0,keep:0,reserve0:reserve,shell0:+plate};
    return mixMeals(b,g,food,victim,1);
  }
  const reference = [contest('hungry',100,10), contest('full',300,90,true,0),
    contest('emptyLeaf',1300,90,false,0)];
  world.fluid.land.fill(1);
  const source = {...world, controls:{food:0}, rocks:[], population,
    state:{...world.state,particles}};
  async function run(dynamic) {
    const scene = createScene(source,{dynamic});
    if (dynamic) setupLifecycle(scene);
    const {device} = scene;
    device.pushErrorScope('validation');
    // Old coat data must never make a leaf appear protected.
    for (const p of stale) device.queue.writeBuffer(scene.live,16*scene.index.get(p)+12,Float32Array.of(1));
    const contacts = await createGpuContacts(scene);
    const food = await createGpuFood(scene);
    const pursuit = await createGpuPursuit(scene, contacts);
    async function sample(rebuild) {
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      if (rebuild) contacts.buildGrid(pass);
      food.encode(pass);
      pursuit.encode(pass);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const {cues} = await readScene(scene,['cues']);
      return Object.fromEntries(Object.entries(cases).map(([name,p])=>{
        const i = scene.index.get(p)*4;
        return [name,Array.from(cues.subarray(i,i+4))];
      }));
    }
    function shift(b,x) {
      device.queue.writeBuffer(scene.positions, 16*scene.index.get(b.massPoints[0]), new Float32Array([x]));
    }
    function active(p,on) {
      device.queue.writeBuffer(scene.live,16*scene.index.get(p)+8,new Float32Array([+on]));
    }
    const opening = await sample(false);
    active(pair.massPoints[2],false);
    shift(other,320);
    const retained = await sample(true);
    active(pair.massPoints[0],false);
    shift(old,470);
    const reacquired = await sample(true);
    const error = await device.popErrorScope();
    food.destroy(); contacts.destroy(); scene.destroy();
    if (error) throw new Error(error.message);
    return { opening, retained, reacquired, reference };
  }
  return [await run(false),await run(true)];
}

test('GPU pursuit uses live prey, remembered targets, kin, socket orientation and competing meal offers', chrome, async t => {
  const basin = await startChrome({seed:1467904446, scale:4, habitat:'tidelands',
    controller:'genetic', dyes:false, fieldOrgans:false, spawnEyes:false, planFloorEnabled:false},
    {intervene:trials});
  t.after(() => basin.dispose());
  for (const {opening:r, retained, reacquired, reference} of await basin.intervene()) {
    assert.ok(r.spare[0]>.99 && r.ignore[0]<-.99);
    assert.ok(r.loyal[0]>.99 && retained.loyal[0]>.99 && reacquired.loyal[0]<-.99);
    assert.ok(r.withdraw[0]<-.99 && r.intercept[1]>.6);
    assert.ok(r.turn[1]>.9 && r.outlet[1]<-.6);
    for (const name of ['outside','thorn','drained','disabled','retracted','threshold','unsupported','inactive'])
      assert.deepEqual(r[name],[0,0,1,0],name);
    assert.ok(r.pair[0]>.99 && retained.pair[0]<-.99 && reacquired.pair[0]>.99,
      'support cancellation, unblocking and dormancy each change which fang wins');
    assert.ok(r.last[0]>.99);
    assert.ok(Math.abs(r.partial[1]/r.partial[0]-.068)<1e-5);
    assert.ok(Math.abs(r.whole[1]/r.whole[0]-.056)<1e-5);
    for (const [i, cue] of [r.hungry,r.full,r.emptyLeaf].entries()) {
      assert.ok(Math.abs(cue[0]-reference[i].x)<1e-4);
      assert.ok(Math.abs(cue[2]-reference[i].keep)<1e-4);
      assert.equal(cue[3],62);
    }
    assert.ok(r.hungry[0]>.6 && r.full[0]<-.6);
    assert.ok(r.emptyLeaf[0]>r.full[0],'at equal prey reserves only a blue plate reduces exposure');
  }
});
