import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Inject a birth instruction, bypassing only its probability and placement
// search. The usual GPU hooks write the plan, mesh, tissues and renderer.
async function experiment(world) {
  const {createScene,readScene} = await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle} = await import('./observatory/gpuLifecycle.mjs');
  const {createGpuFood} = await import('./observatory/gpuFood.mjs');
  const {createGpuMotion} = await import('./observatory/gpuMotion.mjs');
  const {createGpuLife} = await import('./observatory/gpuLife.mjs');
  const {createGpuContacts} = await import('./observatory/gpuContacts.mjs');
  const {createGpuBodyView} = await import('./observatory/gpuBodyView.mjs');
  const {DIGESTER,DIGEST_RATE,GUT_STORAGE} = await import('./observatory/gpuDigestion.mjs');
  const {SWIVEL} = await import('./observatory/gpuSwivel.mjs');
  const {NodeType:N} = await import('./full-sim/js/classes/constants.js');
  const {copyLinkGenes} = await import('./full-sim/js/engine/linkGenes.mjs');

  // Sites 0 and 32 have different radii. Site 33 is still a bud. Verify
  // both mask words and keep a swimmer next to the changing tissue.
  const n=34, links=n-1;
  const roles={0:N.EATER,1:N.SWIMMER,2:N.PREDATOR,4:N.EATER,32:N.EATER,33:N.EATER};
  const massPoints=Array.from({length:n},(_,i)=>{
    const pos={x:100+16*i,y:100};
    const radius=({0:3,2:4,32:2.5,33:1.5})[i] ?? 2;
    return {pos,prevPos:pos,nodeType:roles[i] ?? N.PHOTOSYNTHETIC, radius,greenEmission:i!==5,
      mass:radius,invMass:1/radius,localReserve:50,thorn:false,spareKin:false,
      predatorRadiusGene:7,linkCount:i===0||i===n-1 ? 1 : 2,rigidLinkCount:0,
      gpuBud:i===n-1 ? [32,31] : undefined};
  });
  const springs=massPoints.slice(1).map((p,i)=>copyLinkGenes({
    p1:massPoints[i],p2:p,stiffness:100,dampingFactor:10,restLength:16,
  }));
  const body={id:1,massPoints,springs,currentMaxEnergy:100*(n-1),effectiveReproductionCooldown:900,
    reproductionEnergyThreshold:2000,offspringSpawnRadius:50,fluidEntrainment:0,fluidCurrentStrength:0,
    motionGene:world.population[0].motionGene,surfaceGenes:{...world.population[0].surfaceGenes,fringe:0},
    getAveragePosition:()=>massPoints[16].pos,_computeEffectiveActuationInterval:()=>1};
  const particles=[100,100+16*33].map((x,i)=>({pos:{x,y:900},vel:{x:0,y:0},radius:1,
    life:1,walkKey:i+1,walkAge:0,detritusEnergy:12}));
  world.fluid.land.fill(1);
  const source={...world,population:[body],rocks:[],controls:{...world.controls,food:0},
    state:{...world.state,particles}};
  const scene=createScene(source,{dynamic:true,expansion:13});
  const {device,tracked,bodyCapacity:B}=scene;
  // Supply the one scheduled visit normally compiled from a growth genome.
  scene.bodies[0].core=n-1;
  scene.bodies[0].stages=[{first:33,end:34,age:480,cost:25,threshold:.2,interval:50}];
  setupLifecycle(scene);
  device.pushErrorScope('validation');
  const contacts=await createGpuContacts(scene);
  const food=await createGpuFood(scene);
  await createGpuLife(scene);
  await createGpuMotion(scene);
  const view=await createGpuBodyView(scene,new OffscreenCanvas(192,128));
  const cycle=await createLifecycle(scene,contacts);
  function run(encode) {
    const commands=device.createCommandEncoder(), pass=commands.beginComputePass();
    encode(pass); pass.end(); device.queue.submit([commands.finish()]);
  }
  function hatch(parent,child,x,y,donor,changed=[],seed=0) {
    const words=new Uint32Array(36);
    words[0]=1;
    words.set([parent,child,parent*n,child*n,n,parent*links,child*links,links,0,child+1,parent+1,seed],4);
    new Float32Array(words.buffer).set([x+16*16,y,1,0,40,1,0,0],16);
    words.set([0,n,links,changed.length ? 6 : 0,0,0,donor ?? 0,changed.length],28);
    for(const j of changed) words[32+(j>>>5)] |= 1<<(j&31);
    device.queue.writeBuffer(scene.jobs,0,words);
    run(pass=>{for(const hook of scene.spawnHooks) hook(pass,1);});
  }
  try {
    hatch(0,1,100,300,2,[0,32,33]);
    hatch(1,2,1400,400); // unmutated descendant
    hatch(2,3,100,900,4,[0,2,32,33]);
    hatch(3,4,1400,1000,3,[0,2,4,32,33]);
    // Edit 6 with donor marker 64 differentiates a fang in place.
    // Only the organ passes to a clone, never the parent's raw meal.
    const raw=b=>14*B+4*b;
    const digestion=tracked.get('Digestion');
    hatch(2,5,100,200,64,[32]);
    device.queue.writeBuffer(digestion,4*raw(5),new Float32Array([10]));
    // The clone inherits both the left fang and a working gut. Place that
    // fang within reach of the original parent's right end.
    hatch(5,6,619,100);
    hatch(6,7,100,500,2,[32]); // restore a fang from a sibling tooth
    hatch(7,8,100,600,64,[33]); // differentiate a still dormant bud
    device.queue.writeBuffer(digestion,4*raw(8),new Float32Array([10]));
    // A swivel on a former fang, mouth or leaf must lose all of that
    // tissue's powers. A future visit keeps its age and position.
    const pivots=[2,3,4,5,32,33];
    hatch(0,9,100,1240,65,pivots);
    hatch(9,10,1080,1240);
    hatch(10,11,100,1460,0,pivots); // replace with a mouth
    hatch(10,12,1350,1460,6,pivots); // replace with an emitting leaf
    const tables={device,positions:scene.positions,traits:scene.traits,edges:scene.edges,
      live:scene.live,pattern:scene.pattern,plan:scene.plan,stats:scene.stats,sites:contacts.sites,
      pigments:tracked.get('Cell identity'),motors:tracked.get('Body frame and motor genes'),
      rates:tracked.get('Metabolism and vascular graph'),digestion,
      mouths:tracked.get('Mouths'),events:scene.fangView.events};
    const s=await readScene(tables,Object.keys(tables).slice(1));
    const stats=new Uint32Array(s.stats.buffer);
    const digest=new Uint32Array(s.digestion.buffer);
    const thornRisk=new Uint32Array(s.events.buffer,4*scene.fangView.targets);
    const errors=[];
    function check(ok,message) { if (!ok && errors.length<12) errors.push(message); }
    for(let b=0;b<B;b++) {
      let mouth=digest[14*b+2];
      for(let j=0;j<n;j++) {
        const i=b*n+j, p=4*i;
        const original=massPoints[j];
        let kind=original.nodeType;
        if ([0,2,32,33].includes(j) && b && b<9) kind=b===3 || b===4 ? N.EATER : N.PREDATOR;
        if (b===4 && kind===N.EATER) kind=N.PHOTOSYNTHETIC;
        if (((b===5 || b===6) && j===32) || (b===8 && j===33)) kind=DIGESTER;
        if(b>=9 && pivots.includes(j))kind=b===12 ? N.PHOTOSYNTHETIC : b===11 ? N.EATER : SWIVEL;
        const tag='body '+b+' site '+j;
        const motor=16*B+12*i, rate=4*B+12*i, socket=4*(scene.fangView.first+3*i);
        check(s.pattern[p+2]===kind && s.motors[motor+3]===kind &&
          s.pigments[p+3]===kind+(j===33 ? 16 : 0),tag+' identity');
        check(thornRisk[i]===(kind===DIGESTER ? 4 : kind===N.PREDATOR ? 2 : kind===N.EATER ? 1 : 0),
          tag+' contact role');
        check(s.traits[p]===original.radius && s.traits[p+1]===original.mass &&
          s.traits[p+2]===b && s.motors[motor]===original.mass,tag+' geometry');
        check(s.positions[p]-s.positions[4*b*n]===16*j && s.positions[p+1]===s.positions[4*b*n+1],
          tag+' pose');
        check(s.plan.subarray(12*i,12*i+12).every((v,k)=>v===s.plan[12*j+k]) &&
          s.live[p+2]===+(j<33),tag+' growth plan');
        const cost=kind===DIGESTER || kind===SWIVEL ? Math.fround(world.fluid.config.BASE_NODE_EXISTENCE_COST) :
          s.rates[4*B+(kind===N.PREDATOR ? 24 : 0)+2];
        check(s.rates[rate]===original.radius && s.rates[rate+11]===Number(kind===N.PREDATOR) &&
          s.rates[rate+1]===Math.fround(kind===N.PHOTOSYNTHETIC ? original.radius/5 : 0) &&
          s.rates[rate+2]===cost,tag+' metabolism');
        const emits=kind===N.PHOTOSYNTHETIC && (j!==5 || b===12);
        check(s.rates[rate+4]===(emits ? -1 : 0),tag+' green switch');
        check(kind===N.PREDATOR ? s.sites[socket]===i && s.sites[socket+3]>0 &&
          s.sites[socket+2]===.5 : s.sites.subarray(socket,socket+12).every(v=>v===0),tag+' socket');
        if(kind===N.EATER) {
          check(s.mouths[4*mouth]===i && s.mouths[4*mouth+1]===original.radius &&
            s.mouths[4*mouth+2]===original.radius,tag+' feeding radius');
          mouth++;
        }
        if(j<links) {
          const k=4*(b*links+j);
          check(s.edges[k]===i && s.edges[k+1]===i+1 &&
            s.edges[k+2]===16 && s.edges[k+3]===s.edges[4*j+3],tag+' spring');
        }
      }
      check(mouth===digest[14*b+3],'body '+b+' mouth count');
    }
    check(s.digestion[raw(5)]===10 && s.digestion[raw(6)]===0,'raw meal inherited');
    check(s.digestion[raw(8)]===10,'missing test meal for the dormant gut');
    run(pass=>{food.encode(pass);contacts.encode(pass);});
    const after=await readScene({...scene,digestion},['food','live','digestion']);
    check(Math.abs(after.digestion[raw(5)]-(10-DIGEST_RATE))<1e-5,'active gut conversion');
    check(after.digestion[raw(8)]===0 && after.digestion[raw(8)+1]===0 &&
      after.digestion[raw(8)+2]===0,'a dormant gut cannot store or convert prey');
    check(after.digestion[raw(6)]===GUT_STORAGE,'the clone must fill its single living gut');
    // Advance the growth clock to the inherited visit, without aging the
    // two grains. The second mouth only gains access once this cell grows.
    device.queue.writeBuffer(scene.clock,0,new Uint32Array([world.tick+480]));
    run(pass=>{cycle.encode(pass,480);food.encode(pass);});
    const grown=await readScene(scene,['food','live','metabolism']);
    const bud=4*n+33;
    check(grown.live[4*bud+2]===1 && grown.metabolism[4*B+12*bud+4]===-1,
      'the new chloroplast bud lost its donor switch on growth');
    // A freshly wounded, drained terminal retracts for 50 ticks. Its
    // emission flag must still be present when the paid repair finishes.
    device.queue.writeBuffer(scene.live,16*bud,Float32Array.of(0));
    device.queue.writeBuffer(contacts.wounds,4*bud,Uint32Array.of(world.tick+489));
    for(const tick of [488,544]) {
      device.queue.writeBuffer(scene.clock,0,Uint32Array.of(world.tick+tick));
      run(pass=>cycle.encode(pass,tick));
      const tip=await readScene(scene,['live','metabolism']);
      check(tip.live[4*bud+2]===Number(tick===544) && tip.metabolism[4*B+12*bud+4]===-1,
        'green tip repair at '+tick);
    }
    // Reuse two rows for a variant and its clone. This seed flips only
    // sites 5 and 6, in opposite directions, among the 34 positions.
    hatch(2,5,100,200,0,[],104);
    hatch(5,6,100,300);
    const variant=await readScene(scene,['metabolism']);
    for(const b of [5,6])for(let j=0;j<n;j++){
      const leaf=s.pattern[4*(2*n+j)+2]===N.PHOTOSYNTHETIC;
      const flag=variant.metabolism[4*B+12*(b*n+j)+4];
      check(flag===(leaf && j!==6 ? -1 : 0),'green mutation or clone at '+b+' site '+j);
    }
    const result={errors,roleBirths:stats[22],changed:stats[23],meshBirths:stats[13],
      raw:after.digestion[raw(6)],
      bite:after.live[4*6*n]-s.live[4*6*n],lost:s.live[4*32]-after.live[4*32],
      mouth:after.live[4*3*n]-s.live[4*3*n],budFood:after.food[7],
      active:grown.live[4*(3*n+33)+2],remaining:grown.food[7],
      validation:(await device.popErrorScope())?.message};
    return result;
  } finally {
    view.destroy();food.destroy();contacts.destroy();scene.destroy();
  }
}

test('GPU feeding roles, digestive cells and swivels mutate across both mask words, clone and preserve dormant visits', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',
    controller:'genetic',dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:experiment});
  t.after(()=>basin.dispose());
  const result=await basin.intervene();
  assert.equal(result.validation,undefined);
  assert.deepEqual(result.errors,[]);
  assert.deepEqual([result.roleBirths,result.changed,result.meshBirths],[9,33,0]);
  assert.ok(result.raw>0 && result.bite<=0 && result.lost>0 && result.mouth>0,JSON.stringify(result));
  assert.equal(result.budFood,12);
  assert.equal(result.active,1,JSON.stringify(result));
  assert.ok(result.remaining<result.budFood);
});
