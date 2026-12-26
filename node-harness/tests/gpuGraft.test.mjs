import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Isolate a real birth edit from the probability of rolling it. The child
// adds two copies of a mouth and foot before the last dormant mouth. A
// grandchild then loses that same group. Run the normal GPU organ passes.
async function experiment(world) {
  const {createScene,readScene} = await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle} = await import('./observatory/gpuLifecycle.mjs');
  const {createGpuFood} = await import('./observatory/gpuFood.mjs');
  const {createGpuMotion} = await import('./observatory/gpuMotion.mjs');
  const {createGpuPursuit} = await import('./observatory/gpuPursuit.mjs');
  const {createGpuContacts} = await import('./observatory/gpuContacts.mjs');
  const {createGpuLife} = await import('./observatory/gpuLife.mjs');
  const {NodeType:N} = await import('./full-sim/js/classes/constants.js');
  const {linkTransport} = await import('./full-sim/js/engine/circulation.mjs');
  const {fluid,width} = world;
  const massPoints = [N.EATER,N.FOOT,N.PREDATOR,N.EATER].map((nodeType,i)=>{
    const pos = {x:90+10*i,y:100};
    return {pos,prevPos:pos,nodeType,mass:1,invMass:1,radius:5,localReserve:50,thorn:false,
      linkCount:i===0||i===3 ? 1 : 2,rigidLinkCount:+(i<=1),gpuBud:i===3 ? [2,1] : undefined};
  });
  const springs = massPoints.slice(1).map((p,i)=>({p1:massPoints[i],p2:p,stiffness:100,dampingFactor:10,
    restLength:10,flex:.2,girth:.6,conductivity:.3+.2*i,isRigid:i===0}));
  const motionGene = {...world.population[0].motionGene,preySense:1,foodSense:1,foodApproach:1,
    preyApproach:1,preyCross:.5,preyLead:.5,interceptGain:0,pursuitTurn:0,
    foodCross:.5,foodLead:.5,spacingSense:0,sunSense:0,waterSense:0,landSense:0};
  const body = {id:1,massPoints,springs,currentMaxEnergy:400,fluidEntrainment:0,fluidCurrentStrength:0,
    motionGene,surfaceGenes:{...world.population[0].surfaceGenes,fringe:0},
    getAveragePosition:()=>massPoints[1].pos,_computeEffectiveActuationInterval:()=>1};
  const grain = {pos:{x:width-4,y:400},vel:{x:0,y:0},radius:1,life:1,walkKey:8,walkAge:0,detritusEnergy:12};
  // Disable basal and shell costs to measure the actual transfer through
  // new joints after subtracting just the measured work of the feet.
  fluid.land.fill(1);
  fluid.config.BASE_NODE_EXISTENCE_COST = 0;
  const source = {...world,population:[body],rocks:[],controls:{food:0},state:{...world.state,particles:[grain]}};
  const scene = createScene(source,{dynamic:true,expansion:7});
  const {device,tracked} = scene;
  device.pushErrorScope('validation');
  setupLifecycle(scene);
  const contacts = await createGpuContacts(scene);
  const food = await createGpuFood(scene);
  const motion = await createGpuMotion(scene);
  const pursuit = await createGpuPursuit(scene,contacts);
  const life = await createGpuLife(scene);
  const inspect = {device, live:scene.live, food:scene.food, forces:scene.forces,cues:scene.cues,
    digestion:tracked.get('Digestion'), mouths:tracked.get('Mouths'),
    motors:tracked.get('Body frame and motor genes'), rates:tracked.get('Metabolism and vascular graph'),
    hunters:tracked.get('Pursuit inclinations and memory'), prefs:tracked.get('Preferred neighbors and habitat')};
  function run(fn) {
    const e = device.createCommandEncoder(),pass = e.beginComputePass();
    fn(pass); pass.end(); device.queue.submit([e.finish()]);
  }
  const tree = [[0,1],[1,2],[2,7],[1,3],[3,4],[1,5],[5,6]];
  const xyz = [[4,390],[4,400],[4,410],[width-6,400],[width-16,400],[14,400],[24,400],[4,420]];
  function hatch(child,dst,edge) {
    const add=child!==2, donor=child===3?1:0, y=child===3?900:400;
    const xy=add?xyz.map(([x,h])=>[x,h+y-400]):xyz.slice(0,3).concat([xyz[7]]);
    const mesh=add?tree:[[0,1],[1,2],[2,3]];
    const n=xy.length;
    const job = new Uint32Array(36);
    job[0]=1;
    job.set([add?0:1,child,add?0:4,dst,n,add?0:3,edge,n-1,0,child+1,add?1:2,0],4);
    new Float32Array(job.buffer).set([4,y,0,1],16); // quarter turn, crossing x=0
    job.set([3,add?0:4,add?4:0,donor,0,add?4:8,add?3:7,0,2,donor+1,1,2],24);
    device.queue.writeBuffer(scene.jobs,0,job);
    const put=(buffer,at,data)=>device.queue.writeBuffer(buffer,16*at,new Float32Array(data));
    put(scene.positions,dst,xy.flatMap(([x,y])=>[x,y,0,0]));
    put(scene.previousPositions,dst,xy.flatMap(([x,y])=>[x,y,0,0]));
    put(scene.traits,dst,xy.flatMap(()=>[5,1,child,0]));
    put(scene.live,dst,xy.flatMap((_,i)=>i===n-1?[0,100,0,0]:[50,100,1,0]));
    put(scene.edges,edge,mesh.flatMap(([a,b])=>[dst+a,dst+b,10,100]));
    run(pass=>{for(const hook of scene.spawnHooks) hook(pass,1);});
  }
  function spans(s,slot) {
    const words = new Uint32Array(s.digestion.buffer);
    const [a,b] = words.slice(14*slot+2,14*slot+4);
    return {mouths:Array.from({length:b-a},(_,i)=>s.mouths[4*(a+i)]),
      motors:s.motors[slot*16+1],metabolism:s.rates[slot*4+1],
      hunter:Array.from(s.hunters.slice(20*slot,20*slot+4)),
      preferences:Array.from(s.prefs.slice(24*slot,24*slot+2))};
  }
  try {
    hatch(1,4,3);
    run(pass=>{food.encode(pass); pursuit.encode(pass); motion.encode(pass);});
    const child=await readScene(inspect,Object.keys(inspect).slice(1));
    run(pass=>life.encode(pass,1));
    const {live}=await readScene(scene,['live']);
    const balance=xyz.map((_,i)=>child.live[4*(4+i)]-child.forces[4*(4+i)+2]);
    const expected=balance.slice();
    const degree=i=>tree.filter(edge=>edge.includes(i)).length;
    for(const [k,[a,b]] of tree.entries()){
      if(b===7) continue;
      const link=springs[k<3?k:(k-3)%2];
      const transfer=(balance[a]-balance[b])*linkTransport(link)/(8*Math.max(degree(a),degree(b)));
      expected[a]-=transfer;expected[b]+=transfer;
    }
    hatch(2,12,10);
    const grandchild=await readScene(inspect,['digestion','mouths','motors','rates','hunters','prefs']);
    // In the sibling, the copied pair is foot + fang. Only the new
    // right tip is within sensing range (92 units vs 112 for the core).
    hatch(3,16,13);
    const target=new Float32Array(massPoints.flatMap((_,k)=>[116+10*k,900,0,0]));
    device.queue.writeBuffer(scene.positions,0,target);
    device.queue.writeBuffer(scene.previousPositions,0,target);
    run(pass=>{contacts.buildGrid(pass);food.encode(pass);pursuit.encode(pass);motion.encode(pass);});
    const sibling=await readScene(inspect,['hunters','cues','forces']);
    const motor=(owner,i)=>owner.motors.slice(16*scene.bodyCapacity+12*i,16*scene.bodyCapacity+12*i+12);
    return {error:(await device.popErrorScope())?.message, child:spans(child,1), grand:spans(grandchild,2),
      rigid:[motor(child,5)[2],motor(child,8)[2],motor(grandchild,13)[2]], lever:Array.from(motor(child,8).slice(4,6)),
      consumed:12-child.food[3],gain:child.live[4*7]-50,work:[child.forces[4*8+2],child.forces[4*10+2]],
      command:[child.cues[4*8],child.cues[4*10]],thrust:[child.forces[4*8],child.forces[4*10]],
      prey:sibling.hunters[3*20+16],chase:sibling.cues[4*21],stride:sibling.forces[4*21],
      deviations:expected.map((v,i)=>live[4*(4+i)]-v)};
  } finally { food.destroy(); contacts.destroy(); scene.destroy(); }
}

test('GPU copied mouths and feet feed, work and circulate through the new limbs before their removal', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',
    controller:'genetic',dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:experiment});
  t.after(()=>basin.dispose());
  const r=await basin.intervene();
  assert.equal(r.error,undefined);
  assert.deepEqual(r.child,{mouths:[4,7,9,11],motors:8,metabolism:8,hunter:[4,12,4,12],preferences:[4,12]});
  assert.deepEqual(r.grand,{mouths:[12,15],motors:4,metabolism:4,hunter:[12,16,12,16],preferences:[12,16]});
  assert.deepEqual(r.rigid,[.25,0,.5]);
  assert.deepEqual(r.lever,[0,20]);
  assert.ok(r.consumed>0 && r.gain>0 && r.work.every(v=>v>0),JSON.stringify(r));
  assert.ok(r.command.every(v=>v>0) && r.thrust.every(v=>v>0),JSON.stringify(r));
  assert.ok(r.prey===1 && r.chase>.99 && r.stride>0,JSON.stringify(r));
  assert.ok(r.deviations.every(v=>Math.abs(v)<1e-5),JSON.stringify(r));
});
