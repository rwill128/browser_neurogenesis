import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const chrome = {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
};

async function fixture(t) {
  const { chromium } = createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('http://localhost/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType:'text/html',body:'<!doctype html>' });
    if (!/^\/[\w/-]+\.m?js$/.test(path)) return route.abort();
    const body = await readFile(new URL('../../sim-server/public'+path,import.meta.url));
    return route.fulfill({ contentType:'text/javascript', body });
  });
  await page.goto('http://localhost/');
  return page;
}

test('GPU swept contacts move real disks and spring spans, including across the seam', chrome, async t => {
  const page = await fixture(t);
  const rows = await page.evaluate(async () => {
    const { createGpuContacts } = await import('/observatory/gpuContacts.mjs');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    device.pushErrorScope('validation');
    const make = values => {
      const a = new Float32Array(values.flat());
      const b = device.createBuffer({size:a.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC,
        mappedAtCreation:true});
      new Float32Array(b.getMappedRange()).set(a);
      b.unmap();
      return b;
    };
    // x,y,vx,vy,owner,fixed,dead
    const cells = [
      [21,20,1,0,0], [24,20,-1,0,1], // simple head-on
      [99,20,0,0,2], [101,20,0,0,3], // overlap
      [159,20,0,0,4], [160,20,0,0,4], // self
      [210,20,0,0,5], [211,20,0,0,6,0,1], // dead
      [21,60,0,0,7], // reef
      [101,60,52,0,8], [84,60,0,0,9,1], // tunneling through a fixed cell
      [150,50,0,0,10], [150,70,0,0,10], [151,60,-1,0,11], // middle of a strut
      [0.5,120,-1,0,12], [254.5,120,1,0,13], // wrap over a non-integral bin
      [50,120,0,0,14], [52,120,0,0,15], [48,120,0,0,16], // multiple hits in one lane
      [110,120,0,0,17], [112,120,0,0,18], [112,136,0,0,18], // torque
    ];
    const points = cells.map(()=>({radius:2,nodeType:1}));
    const bodies = Array.from({length:19}, (_,i)=>({massPoints:points.filter((_,j)=>cells[j][4]===i)}));
    const positions = make(cells.map(c=>c.slice(0,4)));
    const scene = {device,world:{rocks:[{x:15,y:60,radius:5}]},points,bodies,links:[{a:11,b:12,spring:{}}],
      width:256,height:204,capacity:cells.length,positions,
      previousPositions:make(cells.map(([x,y,vx,vy])=>[x-vx,y-vy,vx,vy])),
      traits:make(cells.map(c=>[2,1,c[4],c[5]??0])),
      live:make(cells.map(c=>[1,2,c[6]?0:1,0])), edges:make([[11,12,20,.5]])};
    const contacts = await createGpuContacts(scene);
    const tiles = Math.floor(scene.width/24)*Math.floor(scene.height/24);
    if (contacts.grid.size !== 4*(2+tiles+cells.length)) throw Error('Unexpected contact grid storage');
    const readback = device.createBuffer({size:positions.size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    contacts.encode(pass);
    pass.end();
    encoder.copyBufferToBuffer(positions,0,readback,0,positions.size);
    device.queue.submit([encoder.finish()]);
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
    await readback.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(readback.getMappedRange());
    const result = cells.map((_,i)=>Array.from(data.subarray(4*i,4*i+4)));
    readback.unmap(); contacts.destroy(); device.destroy();
    return result;
  });
  assert.ok(rows.flat().every(Number.isFinite));
  assert.ok(Math.abs(rows[0][2]+.43)<1e-4 && Math.abs(rows[1][2]-.43)<1e-4);
  assert.ok(rows[3][0]-rows[2][0]>3.99);
  assert.equal(rows[4][0],159);
  assert.equal(rows[6][0],210);
  assert.ok(rows[8][0]>21.99);
  assert.ok(rows[9][0]<80 && rows[9][2]<0);
  assert.equal(rows[10][0],84);
  assert.ok(rows[13][0]-rows[11][0]>2.63);
  assert.ok(Math.abs(rows[12][0]-rows[11][0])<1e-4);
  assert.ok(rows[14][0]>1.49 && rows[15][0]<253.51);
  assert.ok(rows[17][0]>53 && rows[18][0]<47);
  assert.ok(rows[20][0]>rows[21][0]);
  assert.ok(Math.abs(Math.hypot(rows[20][0]-rows[21][0],rows[20][1]-rows[21][1])-16)<1e-4);
});

test('GPU fang contacts ignore legacy coats and respect aperture and kin while conserving contested meals', chrome, async t => {
  const page = await fixture(t);
  const rows = await page.evaluate(async () => {
    const { createGpuContacts } = await import('/observatory/gpuContacts.mjs');
    const { DIGESTER } = await import('/observatory/gpuDigestion.mjs');
    const gut = {nodeType:DIGESTER};
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    device.pushErrorScope('validation');
    const points = [], bodies = [], links = [], pose = [], traits = [], energy = [];
    function body(cells, parentBodyId) {
      const id = bodies.length, first = points.length, massPoints = [];
      for (const [x,y,options={}] of cells) {
        const p = {nodeType:1,radius:2,predatorRadiusGene:7,...options};
        pose.push(x,y,0,0);
        energy.push(p.nodeType===0 ? 4 : 5,10,1,p.shell??0);
        traits.push(2,1,id,0);
        massPoints.push(p); points.push(p);
      }
      bodies.push({massPoints,id,parentBodyId});
      if (cells.length === 2) links.push({a:first,b:first+1,spring:{}});
      return id;
    }
    for (let i=0; i<7; i++) {
      const y = 30+50*i;
      // The second pair carries stale coating values in both live GPU
      // records. Neither bite yield nor the victim's exposure should change.
      const id = body([[44,y,gut],[50,y,{nodeType:0,shell:i===1?1:0,spareKin:i===2,fangExtension:i===3?0:1,
        fangAngle:i===4?Math.PI/2:0}]]);
      body(i===5 ? [[55,y-13],[55,y+13]] : [[56.24,y,{shell:i===1?1:0}]],i===2?id:undefined);
      if (i===6) body([[68.48,y,gut],[62.48,y,{nodeType:0}]]);
    }
    // The same fang reaches through the periodic seam. Only the second
    // pair has a small reef across its ray. A second rock shares its bin.
    for(const y of [354,380]) {
      body([[151,y,gut],[157,y,{nodeType:0}]]);
      body([[3.24,y]]);
    }
    // Only 0.02 units of overlap at rest. Both bodies survive, so this
    // pair can still demonstrate equal and opposite contact impulses.
    body([[44,12,gut],[50,12,{nodeType:0}]]);
    body([[56.38,12]]);
    const make = values => {
      const bytes = new Float32Array(values);
      const b = device.createBuffer({size:bytes.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC,
        mappedAtCreation:true});
      new Float32Array(b.getMappedRange()).set(bytes);
      b.unmap(); return b;
    };
    const live = make(energy), positions = make(pose);
    const rocks = [{x:0,y:380,radius:.7},{x:16,y:396,radius:.7}];
    const scene = {device,world:{rocks},points,bodies,links,width:160,height:400,
      capacity:points.length,positions,previousPositions:make(pose),traits:make(traits),live,
      edges:make(links.flatMap(({a,b})=>[a,b,6,.5]))};
    const contacts = await createGpuContacts(scene);
    const readback = device.createBuffer({size:live.size*2+16*bodies.length,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    contacts.buildGrid(pass);
    contacts.encode(pass);
    pass.end();
    encoder.copyBufferToBuffer(live,0,readback,0,live.size);
    encoder.copyBufferToBuffer(positions,0,readback,live.size,positions.size);
    encoder.copyBufferToBuffer(scene.fangView.digestion,56*bodies.length,readback,2*live.size,16*bodies.length);
    device.queue.submit([encoder.finish()]);
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
    await readback.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(readback.getMappedRange());
    const result = points.map((_,i)=>({energy:data[4*i],present:data[4*i+2],
      vx:data[energy.length+4*i+2],raw:data[2*energy.length+4*traits[4*i+2]]}));
    readback.unmap(); contacts.destroy(); device.destroy();
    return result;
  });
  assert.ok(rows[1].raw===5 && rows[1].energy<4 && !rows[2].present, 'a meal enters digestion while the strike costs usable energy');
  assert.ok(rows[1].vx<0,'the hunter recoils from a kill');
  assert.ok(rows[31].vx<0 && rows[32].vx===-rows[31].vx,'a glancing strike still transfers momentum');
  assert.deepEqual([rows[31].raw,rows[32].present,rows[32].energy],[0,1,5]);
  assert.deepEqual(rows.slice(3,6),rows.slice(0,3),'old coatings cannot change debits, intake or recoil');
  for (const fang of [7,10,13]) {
    assert.equal(rows[fang].energy,4);
    assert.equal(rows[fang+1].energy,5);
  }
  assert.ok(rows[16].raw===10 && rows[16].energy<4 && !rows[17].present && !rows[18].present, 'a strut bite consumes the entire prey');
  assert.equal(rows[21].present,0);
  assert.equal(rows[21].energy,0);
  assert.deepEqual([rows[20].raw,rows[23].raw].sort(),[0,5],'only one of the two simultaneous attackers wins the meal');
  const total=rows[20].energy+rows[21].energy+rows[23].energy+rows[20].raw+rows[23].raw;
  assert.ok(total<=13 && total>12.5, 'net loss including undigested prey is bounded by socket work');
  assert.ok(rows[25].raw===5 && !rows[26].present,'a tooth reaches over the seam');
  assert.ok(rows[28].energy===4 && rows[29].energy===5,'a reef over the seam blocks the bite');
});

test('GPU descendants use their own joints and teeth through growth, retirement and slot reuse', chrome, async t => {
  const page = await fixture(t);
  const result = await page.evaluate(async () => {
    const { createScene,readScene } = await import('/observatory/gpuWorld.mjs');
    const { DIGESTER } = await import('/observatory/gpuDigestion.mjs');
    const { createGpuContacts } = await import('/observatory/gpuContacts.mjs');
    const { createGpuElastic } = await import('/observatory/gpuElastic.mjs');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    device.pushErrorScope('validation');
    const cell = (x,y,extra={}) => ({nodeType:1,mass:1,invMass:1,radius:2,localReserve:5,
      pos:{x,y},prevPos:{x,y},...extra});
    const chain = [cell(20,20,{nodeType:DIGESTER}),cell(26,20),cell(32,20,{nodeType:0,predatorRadiusGene:7,gpuBud:[1,0]})];
    const springs = [0,1].map(i=>({p1:chain[i],p2:chain[i+1],restLength:6,
      dampingFactor:1,stiffness:120,isRigid:i===0}));
    const population = [
      {id:41,massPoints:chain,springs,currentMaxEnergy:30},
      {id:42,massPoints:[cell(136.24,80)],springs:[],currentMaxEnergy:10},
      {id:43,massPoints:[cell(236.24,80)],springs:[],currentMaxEnergy:10},
    ];
    const config = {PARTICLE_POPULATION_CEILING:0, RIGID_CONSTRAINT_PROJECTION_ITERATIONS:3,
      RIGID_CONSTRAINT_MAX_RELATIVE_ERROR:.01, INTRA_BODY_REPULSION_RADIUS_FACTOR:1,
      INTRA_BODY_REPULSION_STRENGTH:100, PHYSICS_MAX_ACCELERATION_MAGNITUDE:120000,
      PHYSICS_MAX_IMPLICIT_VELOCITY_PER_STEP:240, EDGE_LENGTH_HARD_CAP_FACTOR:6};
    const world = {width:320,height:200,tick:31,population,state:{particles:[],lightField:[1],
      depthField:[0],nutrientField:[1]},fluid:{solver:{device},config,size:1,Vx:[0],Vy:[0]}};
    const scene = createScene(world,{dynamic:true,expansion:4});
    // Control the placement while using the same birth and retirement
    // dispatches as the full lifecycle. Seed 56 mutates this fang's width.
    const { setupLifecycle } = await import('/observatory/gpuLifecycle.mjs');
    setupLifecycle(scene);
    const {spawnHooks:inherit,retireHooks:retire}=scene;
    const elastic = await createGpuElastic(scene);
    const contacts = await createGpuContacts(scene);
    const write = (buffer,slot,data,Type=Float32Array) =>
      device.queue.writeBuffer(buffer,16*slot,new Type(data));
    function install(body,dst,edge,x) {
      write(scene.headers,body,[dst,3,1,1],Uint32Array);
      write(scene.positions,dst,[x-12,80,0,0,x-6,80,0,0,x+39,80,0,0]);
      write(scene.live,dst,[5,10,1,0,5,10,1,0,0,10,0,0]);
      write(scene.traits,dst,Array(3).fill([2,1,body,0]).flat());
      write(scene.edges,edge,[dst,dst+1,6,120,dst+1,dst+2,6,120]);
    }
    async function step(steps=[],job=[]) {
      if (job.length) write(steps===retire?scene.lost:scene.jobs,0,[1,0,0,0,...job],Uint32Array);
      const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
      for(const stage of steps) stage(pass,1);
      contacts.buildGrid(pass);
      elastic.encode(pass);
      contacts.encode(pass);
      pass.end(); device.queue.submit([encoder.finish()]);
      const data = await readScene({...scene,...contacts,events:scene.fangView.events,
        digestion:scene.fangView.digestion},['positions','live','events','sites','digestion']);
      const marks = new Uint32Array(data.events.buffer);
      const raw = slot=>data.digestion[14*scene.bodyCapacity+4*slot];
      const fang = i=>data.sites[4*(scene.fangView.first+3*i)+2];
      return {first:data.live[12], second:data.live[16], parent:data.positions[0],
        joint:data.positions[32], tip:data.positions[36], hit:marks[4*9], hit2:marks[4*2],
        meal:raw(3), meal2:raw(0),
        child:fang(9), grandchild:fang(2)};
    }
    install(3,7,5,130);
    const dormant = await step(inherit,[0,3,0,7,3,0,5,2,0,44,41,56]);
    write(scene.positions,9,[130,80,0,0]); write(scene.live,9,[4,10,1,0]);
    const grown = await step();
    write(scene.headers,0,[0,0,0,0],Uint32Array);
    write(scene.live,0,Array(12).fill(0)); write(scene.edges,0,Array(8).fill(0));
    await step(retire,[0,0,0,0,3,0,0,2,0,0,0,0]);
    install(0,0,1,230);
    write(scene.positions,2,[230,80,0,0]); write(scene.live,2,[4,10,1,0]);
    write(scene.clock,0,[54],Uint32Array);
    const reused = await step(inherit,[3,0,7,0,3,5,1,2,0,45,44,0]);
    const error=await device.popErrorScope();
    if (error) throw new Error(error.message);
    const tracked = [contacts.sites,contacts.grid,contacts.wounds].every(
      b => scene.tracked.get(b.label)===b && (b.usage & GPUBufferUsage.COPY_SRC) && (b.usage & GPUBufferUsage.COPY_DST));
    contacts.destroy(); scene.destroy(); device.destroy();
    return {dormant,grown,reused,tracked};
  });
  const {dormant,grown,reused,tracked} = result;
  assert.ok(tracked);
  assert.equal(dormant.joint,124,'the hidden bud cannot stretch a living spring');
  assert.equal(dormant.tip,169,'the bud stays out of physics');
  assert.equal(dormant.first,5);
  assert.equal(dormant.hit,0);
  assert.deepEqual([grown.first,grown.hit,grown.meal],[0,31,5]);
  assert.ok(grown.child>.5);
  assert.equal(reused.grandchild,grown.child);
  assert.deepEqual([reused.second,reused.hit2,reused.meal2],[0,54,5]);
});

test('GPU branch insertions, rewiring and deletions rebuild force paths and tooth axes', chrome, async t => {
  const page = await fixture(t);
  const result = await page.evaluate(async () => {
    const {createScene,readScene}=await import('/observatory/gpuWorld.mjs');
    const {DIGESTER}=await import('/observatory/gpuDigestion.mjs');
    const {setupLifecycle}=await import('/observatory/gpuLifecycle.mjs');
    const {createGpuContacts}=await import('/observatory/gpuContacts.mjs');
    const {createGpuElastic}=await import('/observatory/gpuElastic.mjs');
    const device=await (await navigator.gpu.requestAdapter()).requestDevice();
    device.pushErrorScope('validation');
    const cell=(x,y,overrides={})=>({nodeType:1,mass:1,invMass:1,radius:2,localReserve:5,
      pos:{x,y},prevPos:{x,y},...overrides});
    const cells=[cell(20,20,{nodeType:DIGESTER}),cell(26,20,{nodeType:0,predatorRadiusGene:7}),cell(32,20,{gpuBud:[1,0]})];
    const springs=[0,1].map(i=>({p1:cells[i],p2:cells[i+1],restLength:6,
      dampingFactor:1,stiffness:120,isRigid:i===0}));
    const population=[
      {id:1,massPoints:cells,springs,currentMaxEnergy:30,surfaceGenes:{hardness:.5}},
      ...[120,220].map((x,i)=>({id:i+2,massPoints:[cell(x,92.24)],springs:[],currentMaxEnergy:10})),
    ];
    const config={PARTICLE_POPULATION_CEILING:0,RIGID_CONSTRAINT_PROJECTION_ITERATIONS:3,
      RIGID_CONSTRAINT_MAX_RELATIVE_ERROR:.01,INTRA_BODY_REPULSION_RADIUS_FACTOR:1,
      INTRA_BODY_REPULSION_STRENGTH:100,PHYSICS_MAX_ACCELERATION_MAGNITUDE:120000,
      PHYSICS_MAX_IMPLICIT_VELOCITY_PER_STEP:240,EDGE_LENGTH_HARD_CAP_FACTOR:6};
    const world={width:400,height:200,tick:0,population,state:{particles:[],lightField:[1],
      depthField:[0],nutrientField:[1]},fluid:{solver:{device},config,size:1,Vx:[0],Vy:[0]}};
    const scene=createScene(world,{dynamic:true,expansion:6});
    setupLifecycle(scene);
    const elastic=await createGpuElastic(scene), contacts=await createGpuContacts(scene);
    const write=(buffer,slot,values,Type=Float32Array)=>
      device.queue.writeBuffer(buffer,16*slot,new Type(values));
    async function birth(parent,slot,src,dst,edgeSrc,edgeDst,x,anchor,edit,graft,seed=0) {
      const added=anchor>=0,n=added?4:3;
      const xy=[[x,80],[x+6,80],...(added?[[x+anchor*6,86]]:[]),[x+46,81]];
      const links=[[dst,dst+1,6,120],[dst+1,dst+n-1,6,120]];
      if(added)links.push([dst+anchor,dst+2,6,72000]);
      write(scene.headers,slot,[dst,n,1,1],Uint32Array);
      write(scene.positions,dst,xy.flatMap(p=>[...p,0,0]));
      write(scene.traits,dst,xy.flatMap(()=>[2,1,slot,0]));
      write(scene.edges,edgeDst,links.flat());
      write(scene.live,dst,xy.flatMap((_,j)=>j===n-1?[0,10,0,0]:[4,10,1,0]));
      write(scene.jobs,0,[1,0,0,0,parent,slot,src,dst,n,edgeSrc,edgeDst,links.length,
        0,slot+1,parent+1,seed,...Array(8).fill(0),...edit,...graft,1,0,0,1],Uint32Array);
      const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
      for(const stage of scene.spawnHooks)stage(pass,1);
      elastic.encode(pass);
      contacts.encode(pass);
      pass.end();device.queue.submit([encoder.finish()]);
      const data=await readScene({...scene,...contacts,digestion:scene.fangView.digestion},
        ['headers','positions','live','sites','digestion']);
      const supports=xy.map((_,j)=>{
        const i=dst+j, [first,end]=data.sites.subarray(4*i,4*i+2);
        return Array.from({length:end-first},(_,r)=>[j+data.sites[4*(first+r)],data.sites[4*(first+r)+1]-edgeDst]);
      });
      const offset=4*(scene.fangView.first+3*(dst+2));
      return {supports,steps:new Uint32Array(data.headers.buffer)[4*slot+2],
        meal:data.digestion[14*scene.bodyCapacity+4*slot],spares:data.sites[offset+6],strength:data.sites[offset+2],
        hardness:data.sites[4*dst+3],prey:data.live[4*3],other:data.live[4*4]};
    }
    // Add a second copy of the jaw at right angles on the first cell.
    // The inherited, still dormant bud moves from local index 2 to 3.
    const branch=await birth(0,3,0,5,0,2,120,0,[2,0,1,1],[0,3,2,1],12849);
    const moved=await birth(3,4,5,9,2,5,214,1,[0,0,0,0],[0,4,3,0]);
    const pruned=await birth(4,5,9,13,5,8,300,-1,[2,1,0,0],[0,4,3,2]);
    // Pull the new soft branch to twelve rest lengths. The rigid donor
    // does not make it a rod, but the same six-length guard applies.
    write(scene.positions,11,[220,152,0,0]);
    write(scene.edges,7,[10,11,6,.0001]);
    const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
    elastic.encode(pass); pass.end();device.queue.submit([encoder.finish()]);
    const {positions:p}=await readScene(scene,['positions']);
    const length=Math.hypot(p[40]-p[44],p[41]-p[45]);
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
    contacts.destroy();scene.destroy();device.destroy();
    return {branch,moved,pruned,length};
  });
  const {branch,moved,pruned,length}=result;
  assert.deepEqual(branch.supports,[[[1,0],[2,2]],[[0,0],[3,1]],[[0,2]],[[1,1]]]);
  assert.deepEqual(moved.supports,[[[1,0]],[[0,0],[3,1],[2,2]],[[1,2]],[[1,1]]]);
  assert.deepEqual(pruned.supports,[[[1,0]],[[0,0],[2,1]],[[1,1]]]);
  assert.ok(branch.meal>0 && branch.prey<5 && branch.other===5);
  assert.ok(moved.meal>0 && moved.other<5);
  assert.equal(branch.spares,1);
  assert.ok(branch.hardness<.45 && moved.hardness===branch.hardness);
  assert.ok(branch.strength>0 && branch.strength===moved.strength && pruned.strength===0);
  assert.ok(branch.steps>=4 && moved.steps>=4 && pruned.steps===1);
  assert.ok(Math.abs(length-36)<.001);
});
