import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const gpu={skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.'};
const setup={scale:4,habitat:'archipelago',seed:1467904446,controller:'genetic',
  spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false};

// Isolate a scheduled whorl from the rest of metabolism. Only lifecycle
// passes run, so its construction cost and every birth debit are measurable.
async function balance(w) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const parent=w.population[0];
  parent.offspringSpawnRadius=120;
  const source={...w,population:[parent],rocks:[],controls:{...w.controls,mutation:0}};
  const scene=createScene(source,{dynamic:true,expansion:2});
  const {device}=scene;
  device.pushErrorScope('validation');
  setupLifecycle(scene);
  const contacts=await createGpuContacts(scene), food=await createGpuFood(scene);
  try {
    const cycle=await createLifecycle(scene,contacts);
    const [stage]=scene.bodies[0].stages;
    const read=()=>readScene(scene,['live','records','edges','positions','headers']);
    const set=(key,v)=>device.queue.writeBuffer(scene[key],0,v);
    const step=async t=>{
      set('clock',new Uint32Array([t]));
      const e=device.createCommandEncoder(),pass=e.beginComputePass();
      cycle.encode(pass,t);pass.end();device.queue.submit([e.finish()]);
      return read();
    };
    const energy=a=>a.live.reduce((s,x,i)=>s+(i%4===0?x:0),0);
    const before=await read();
    const n=scene.points.length, core=parent.massPoints.length;
    const poor=before.live.slice();
    for(let j=0;j<core;j++)poor[j*4]=.1;
    set('live',poor);
    const due=8*Math.ceil(stage.age/8);
    const hungry=await step(due);
    set('live',before.live);
    const grown=await step(due+8);
    const live=grown.live.slice();
    for(let i=0;i<core;i++)live[4*i]=live[4*i+1];
    set('live',live);
    // Freeze further growth to identify only reproductive expenditure.
    const raw=new Uint32Array(grown.records.buffer);
    raw[14]=raw[13];
    set('records',raw);
    const bed=new Float32Array(scene.clock.size/4);
    for(let i=2;i<bed.length;i+=2)bed[i]=.95;
    set('clock',bed);
    const deep=await step(3000);
    bed.fill(0);set('clock',bed);
    const sea=new Float32Array(scene.flow.size/4);
    set('flow',sea);
    const poorSite=await step(3008);
    sea.fill(1);set('flow',sea);
    const child=await step(3016);
    const ids=new Uint32Array(child.records.buffer);
    const share=w.fluid.config.OFFSPRING_INITIAL_ENERGY_SHARE;
    const grant=Math.min(core*grown.records[28],stage.end*grown.records[28]*share);
    const expected=(energy(deep)-grant-grown.records[22])*(1-w.fluid.config.REPRODUCTION_ADDITIONAL_COST_FACTOR);
    const newborn=child.live.slice(4*n);
    // The arena is full. Both funded parents must retain all their energy.
    const full=child.live.slice();
    for(let i=0;i<full.length;i+=4)full[i]=full[i+2]*full[i+1];
    const funded=energy({live:full});
    ids[46]=ids[45]; // postpone the child's own first developmental purchase
    set('records',ids);
    set('live',full);
    const blocked=await step(8000);
    const stat=await cycle.census(readScene);
    // Free the oldest slot. A grandchild must now use that same physical
    // range with new identity and the original hatch mesh, not a grown copy.
    full.fill(0,0,n*4);
    set('live',full);
    const reused=await step(8008);
    const grand=new Uint32Array(reused.records.buffer);
    return {validation:(await device.popErrorScope())?.message,core,end:stage.end,
      inactive:hungry.live[core*4+2],growth:energy(before)-energy(grown),cost:stage.cost,
      deep:energy(deep)-energy({live}),poorSite:energy(poorSite)-energy(deep),grant,expected,
      paid:energy({live:child.live.slice(0,4*n)}),received:energy({live:newborn}),
      newbornCells:newborn.filter((_,i)=>i%4===2).reduce((a,b)=>a+b,0),
      id:ids[36],parent:ids[37],mutation:ids[57],same:child.records[17]===child.records[49],
      blocked:stat.capacityBlocked,uncharged:energy(blocked)-funded,
      grand:Array.from(grand.slice(4,8)),final:await cycle.census(readScene)};
  } finally {contacts.destroy();food.destroy();scene.destroy();}
}

test('Paid growth, blocked nurseries and reuse of an ancestral slot on the GPU',gpu,async t=>{
  const host=await startChrome(setup,{intervene:balance});
  t.after(()=>host.dispose());
  const r=await host.intervene();
  const log=JSON.stringify(r);
  assert.equal(r.validation,undefined);
  assert(r.end>r.core && !r.inactive && Math.abs(r.growth-r.cost)<.001,log);
  assert.equal(r.deep,0,log);
  assert.equal(r.poorSite,0,log);
  assert(Math.abs(r.paid-r.expected)<.001 && Math.abs(r.received-r.grant)<.001,log);
  assert.equal(r.newbornCells,r.core,log);
  assert(r.parent===0 && r.id===1 && r.mutation===0 && r.same,log);
  assert(r.blocked && Math.abs(r.uncharged)<.001,log);
  assert.deepEqual(r.grand,[2,1,2,0],log);
  assert.equal(r.final.deaths,1);
  assert.equal(r.final.births,2);
});

// No injected food, forced growth, test-only births or population floor.
// Check ownership of all three arenas, including the holes after deaths.
async function natural(w) {
  const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
  const {RECORD_WORDS:R}=await import('./observatory/gpuLifecycle.mjs');
  const sim=await createGpuWorld(w), s=sim.scene;
  s.device.pushErrorScope('validation');
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const inspect=async()=>{
    const snap=await readScene(s,['headers','records','traits','live','positions','edges','arena']);
    const stats=await sim.census();
    const h=new Uint32Array(snap.headers.buffer), a=new Uint32Array(snap.records.buffer);
    const heap=new Uint32Array(snap.arena.buffer), N=s.capacity, L=s.edgeCapacity, B=s.bodyCapacity;
    const point=new Uint8Array(N),edge=new Uint8Array(L),slots=new Set(), ids=new Set();
    let tissue=0,mutantChildren=0;
    for(let j=0;j<heap[0];j++)slots.add(heap[j+3]);
    check(slots.size===heap[0],'duplicate free slot');
    for(let i=0;i<B;i++){
      const k=R*i,[u,n,e,l]=a.subarray(k,k+4);
      check(h[4*i+1]===n && slots.has(i)===!n,'range mismatch');
      if(!n)continue;
      check(h[4*i]===u && u+n<=N && e+l<=L,'out of arena');
      check(!ids.has(a[k+4]),'lifetime id reused');
      ids.add(a[k+4]);
      if(a[k+6]>0){
        check(a[k+5]<a[k+4],'parent identity');
        if(a[k+26]>0 && !a[k+25])mutantChildren++;
      }
      const core=a[k+12],end=a[k+13],limit=a[k+14];
      check(core>0 && core<=end && end<=limit && limit<=n,'invalid developmental state');
      for(let j=u;j<u+n;j++){
        const p=j*4;
        check(!point[j]++ && s.bodies[a[k+7]].massPoints.length===n,'overlapping cell plans');
        check(snap.traits[p+2]===i,'wrong ownership');
        const [x,y]=snap.positions.subarray(p,p+2);
        const [reserve,cap,on]=snap.live.subarray(p,p+3);
        check(on===+(j-u<end && j-u+1!==a[k+27]),'incorrect stage activation');
        check(reserve>=0 && reserve<=cap+.001 && (on||!reserve),'invalid reserve');
        check(x>=0 && x<s.width && y>=0 && y<s.height,'invalid position');
        tissue+=on;
      }
      for(let j=e;j<e+l;j++){
        const [x,y,rest]=snap.edges.subarray(4*j,4*j+3);
        check(!edge[j]++ && x!==y && rest>0 && x>=u && y>=u && x<u+n && y<u+n,'invalid spring');
      }
    }
    const maps=3+B;
    for(const [base,mask] of [[maps,point],[maps+Math.ceil(N/32),edge]]){
      for(let i=0;i<mask.length;i++)check(mask[i]===((heap[base+(i>>5)]>>>(i&31))&1),'bitmap mismatch');
    }
    for(let i=0;i<L;i++)if(!edge[i])check(snap.edges[4*i]===snap.edges[4*i+1],'ghost edge');
    check(ids.size===stats.population && ids.size+heap[0]===B,'body count');
    check(stats.population===s.bodies.length+stats.births-stats.deaths,'turnover');
    check(tissue===stats.cells && snap.positions.every(Number.isFinite),'geometry');
    return {...stats,mutantChildren};
  };
  try {
    const rows=[await inspect()];
    const opening=await sim.save();
    for(let j=0;j<64;j++){
      sim.submit(64);await sim.done();
      if((j+1)%16===0)rows.push(await inspect());
    }
    const later=await sim.save();
    await sim.restore(opening);
    check(sim.tick===0,'opening tick');
    sim.submit(8);await sim.done();
    check((await inspect()).tick===8,'restart from empty collision grid');
    await sim.restore(later);
    check(JSON.stringify(await inspect())===JSON.stringify(rows.at(-1)),'persistent mesh and identity after restore');
    sim.submit(8);await sim.done();
    check((await inspect()).tick===4104,'restored allocator');
    return {rows,validation:(await s.device.popErrorScope())?.message};
  }finally{sim.destroy();}
}

test('Live Archipelago births grow, inherit and retire without stale mesh references',gpu,async t=>{
  const host=await startChrome(setup,{intervene:natural});
  t.after(()=>host.dispose());
  const r=await host.intervene(), end=r.rows.at(-1);
  assert.equal(r.validation,undefined);
  assert(end.births>0 && end.deaths>0 && end.maxGeneration>=2,JSON.stringify(r));
  assert(end.descendantGrowth>0 && end.mutations>0,JSON.stringify(r));
  t.diagnostic(JSON.stringify(end));
});
