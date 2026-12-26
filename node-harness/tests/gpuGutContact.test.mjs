import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Exercise the physical contact pass alone so transport, ordinary maintenance
// and digestion cannot obscure which individual reserve paid for an impact.
async function contacts(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {BLUE_ARMOR}=await import('./observatory/gpuMorphology.mjs');
  const {DIGESTER}=await import('./observatory/gpuDigestion.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {device}=world.fluid.solver;
  const population=[], targets={}, rocks=[];
  const point=(x,y,nodeType=N.PHOTOSYNTHETIC,reserve=5,vx=0)=>({
    pos:{x,y},prevPos:{x:x-vx,y},nodeType,localReserve:reserve,radius:2,mass:1,invMass:1,
  });
  function body(...massPoints){
    const springs=massPoints.slice(1).map((p2,i)=>{
      const p1=massPoints[i];
      return {p1,p2,stiffness:120,dampingFactor:1,
        restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y)};
    });
    const b={id:population.length,massPoints,springs,currentMaxEnergy:10*massPoints.length};
    population.push(b);
    return b;
  }
  const gut=(name,x,y,stock,vx)=>targets[name]=point(x,y,DIGESTER,stock,vx);
  body(gut('disk',50,40));
  body(targets.leaf=point(53,40));
  body(point(53,80,BLUE_ARMOR));
  body(gut('blue',50,80));
  body(gut('rock',50,120));
  rocks.push({x:56,y:120,radius:5});
  // Both endpoints are far away. The second gut crosses the entire strut
  // from x=46 to x=54, with neither its opening nor final disk overlapping.
  body(gut('span',51,160));
  body(gut('crossing',54,200,5,8));
  for(const y of [160,200])body(point(50,y-12),point(50,y+12));
  body(gut('own',50,240),point(53,240));
  body(gut('miss',50,280));
  body(point(54.1,280));
  body(gut('crowd',50,320,2.5)).currentMaxEnergy=20;
  body(point(47,320));
  body(point(53,320));
  body(point(50,323));
  body(gut('seam',1,360));
  body(point(world.width-2,360));
  body(targets.mouth=point(50,400,N.EATER));
  body(point(53,400));

  async function run(dynamic){
    const scene=createScene({...world,population,rocks,tick:42},{dynamic,expansion:2});
    device.pushErrorScope('validation');
    if(dynamic)setupLifecycle(scene);
    const physics=await createGpuContacts(scene);
    try {
      const {positions}=await readScene(scene,['positions']);
      // The elastic solver normally stores the beginning of each sweep.
      const previousPositions=positions.slice();
      for(let i=0;i<positions.length;i+=4)previousPositions[i]-=positions[i+2];
      async function step(tick){
        // Repeat the pose, keeping the first tick's actual remaining reserves.
        device.queue.writeBuffer(scene.positions,0,positions);
        device.queue.writeBuffer(scene.previousPositions,0,previousPositions);
        device.queue.writeBuffer(scene.clock,0,Uint32Array.of(tick));
        const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
        physics.buildGrid(pass);
        physics.encode(pass);
        pass.end();
        device.queue.submit([encoder.finish()]);
        const data=await readScene({...scene,wounds:physics.wounds,events:scene.fangView.events},
          ['live','wounds','events']);
        const wounds=new Uint32Array(data.wounds.buffer), marks=new Uint32Array(data.events.buffer);
        return Object.fromEntries(Object.entries(targets).map(([name,p])=>{
          const i=scene.index.get(p);
          return [name,[data.live[4*i],data.live[4*i+2],wounds[i],marks[4*i+1]]];
        }));
      }
      const rows=[await step(42),await step(43)];
      // Pull the exposed guts out of reach. No stale contact flag may
      // debit the next tick or refresh the timestamp of the last injury.
      for(const p of Object.values(targets))if(p.nodeType===DIGESTER){
        const k=4*scene.index.get(p);
        positions[k]+=500;
        previousPositions[k]=positions[k];
        positions[k+2]=previousPositions[k+2]=0;
      }
      rows.push(await step(44));
      const error=await device.popErrorScope();
      if(error)throw Error(error.message);
      return rows;
    } finally {physics.destroy();scene.destroy();}
  }
  const unarmed=await run(false);
  // More than four units separate the centers of these radius-two cells.
  // A glancing fang and a resting thorn can each reach across that gap.
  for(const [name,y,thorn] of [['fang',440,false],['thorn',480,true]]){
    body(point(44,y,DIGESTER),{...point(50,y,N.PREDATOR),predatorRadiusGene:7,thorn});
    body(gut(name,56.38,y));
  }
  // The physics solver detects a disk and the weapon pass detects a
  // projecting thorn on the same gut. Both must share the same debit.
  body(point(44,520),{...point(50,520,N.PREDATOR),predatorRadiusGene:7,thorn:true});
  body(gut('both',55.5,520));
  body(point(55.5,523.8));
  return {unarmed,staticRows:await run(false),dynamicRows:await run(true)};
}

test('Physical contact drains each exposed gut at most once per tick, including in a world without weapons',{
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with hardware WebGPU',
},async t=>{
  const basin=await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:contacts});
  t.after(()=>basin.dispose());
  const {unarmed,staticRows,dynamicRows}=await basin.intervene();
  assert.deepEqual(dynamicRows,staticRows);
  assert.deepEqual(dynamicRows[2],dynamicRows[1]);
  assert.deepEqual(unarmed[2],unarmed[1]);
  for(const [i,rows] of dynamicRows.slice(0,2).entries()){
    const tick=42+i;
    for(const name of ['disk','blue','rock','span','crossing','seam','fang','thorn','both']){
      assert.deepEqual(rows[name],[4-i,1,tick+1,tick],name);
    }
    assert.deepEqual(rows.crowd,[i===0 ? .5 : 0,1,tick+1,tick],'three contacts share one capped local debit');
    for(const name of ['own','miss','leaf','mouth'])assert.deepEqual(rows[name],[5,1,0,0],name);
    const {fang,thorn,both,...others}=rows;
    assert.deepEqual(unarmed[i],others);
  }
});
