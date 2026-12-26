import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const gpu={skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.'};
const setup={scale:4,habitat:'archipelago',seed:1467904446,controller:'genetic',
  spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false};

// Isolate a scheduled whorl from the rest of metabolism. Only lifecycle
// passes run, so its construction cost and every birth debit are measurable.
async function balance(w,loseRoot=false) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuLife}=await import('./observatory/gpuLife.mjs');
  const {NodeType}=await import('./full-sim/js/classes/constants.js');
  const parent=w.population[0];
  parent.offspringSpawnRadius=120;
  const source={...w,population:[parent],rocks:[],controls:{...w.controls,mutation:0}};
  const scene=createScene(source,{dynamic:true,expansion:2});
  // A fang-only core grows a nonfeeding whorl. Clones hatch without the
  // whorl, even when a grandchild reuses the original adult's slot.
  for(const p of scene.points){
    p.nodeType=p.gpuBud ? NodeType.SWIMMER : NodeType.PREDATOR;
    p.thorn=false;
  }
  const {device}=scene;
  device.pushErrorScope('validation');
  setupLifecycle(scene);
  const contacts=await createGpuContacts(scene), food=await createGpuFood(scene);
  try {
    await createGpuLife(scene);
    const cycle=await createLifecycle(scene,contacts);
    const [stage]=scene.bodies[0].stages;
    const read=()=>readScene(scene,['live','records','edges','positions','headers','metabolism']);
    const price=(snapshot,i)=>snapshot.metabolism[4*scene.bodyCapacity+12*i+11];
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
    if(loseRoot){
      // Feed the lifecycle the same empty slot produced by a bite.
      // Its inherited capacity and geometry are still present.
      live[0]=live[2]=0;
      device.queue.writeBuffer(contacts.wounds,0,Uint32Array.of(3001));
    }
    set('live',live);
    // Freeze further growth to identify only reproductive expenditure.
    const raw=new Uint32Array(grown.records.buffer);
    raw[14]=raw[13];
    set('records',raw);
    const sea=new Float32Array(scene.flow.size/4);
    set('flow',sea);
    const poorSite=await step(3008);
    sea.fill(1);set('flow',sea);
    const child=await step(3016);
    const ids=new Uint32Array(child.records.buffer);
    const share=w.fluid.config.OFFSPRING_INITIAL_ENERGY_SHARE;
    const grant=Math.min(core*grown.records[28],(stage.end-Number(loseRoot))*grown.records[28]*share);
    const expected=(energy({live})-grant-grown.records[22])*(1-w.fluid.config.REPRODUCTION_ADDITIONAL_COST_FACTOR);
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
      prices:[price(before,0),price(grown,0),price(child,n),price(reused,0)],
      parentRoot:child.live[2],childRoot:newborn[2],
      inactive:hungry.live[core*4+2],growth:energy(before)-energy(grown),cost:stage.cost,
      poorSite:energy(poorSite)-energy({live}),grant,expected,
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
  const [initial,adult,hatch,reuse]=r.prices;
  assert.deepEqual([initial,hatch,reuse],[3,3,3]);
  assert.ok(adult<3 && Math.abs(adult-(1+2*Math.max(0,3*r.core/r.end-2)**2))<1e-6,log);
  assert.equal(r.poorSite,0,log);
  assert(Math.abs(r.paid-r.expected)<.001 && Math.abs(r.received-r.grant)<.001,log);
  assert.equal(r.newbornCells,r.core,log);
  assert(r.parent===0 && r.id===1 && r.mutation===0 && r.same,log);
  assert(r.blocked && Math.abs(r.uncharged)<.001,log);
  assert.deepEqual(r.grand,[2,1,2,0],log);
  assert.equal(r.final.deaths,1);
  assert.equal(r.final.births,2);
});

test('A parent with a missing first cell can fund a child with the entire inherited core',gpu,async t=>{
  const host=await startChrome(setup,{intervene:balance});
  t.after(()=>host.dispose());
  const r=await host.intervene(true);
  assert.equal(r.validation,undefined);
  assert.equal(r.parentRoot,0);
  assert.equal(r.childRoot,1);
  assert.equal(r.newbornCells,r.core);
  assert.equal(r.parent,0);
  assert(Math.abs(r.paid-r.expected)<.001 && Math.abs(r.received-r.grant)<.001,JSON.stringify(r));
});

// No injected food, forced growth, test-only births or population floor.
// Check ownership of all three arenas, including the holes after deaths.
async function natural(w) {
  const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
  const {RECORD_WORDS:R}=await import('./observatory/gpuLifecycle.mjs');
  const {fangUpkeepFactor}=await import('./observatory/gpuFangUpkeep.mjs');
  const {DIGESTER,gutCapacity}=await import('./observatory/gpuDigestion.mjs');
  // Start with little headroom so growth also migrates holes left by deaths.
  const sim=await createGpuWorld(w,null,{expansion:1.25});
  let s=sim.scene;
  s.device.pushErrorScope('validation');
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const inspect=async()=>{
    if(sim.growthError)throw sim.growthError;
    s=sim.scene;
    const snap=await readScene({...s,wounds:s.tracked.get('contacts last penetrating strike')},['wounds','headers','records','traits','live','positions','edges','arena','plan','pattern','metabolism','seeds']);
    const bank=new Uint32Array(snap.seeds.buffer);
    const wounds=new Uint32Array(snap.wounds.buffer);
    const stats=await sim.census();
    const h=new Uint32Array(snap.headers.buffer), a=new Uint32Array(snap.records.buffer);
    const heap=new Uint32Array(snap.arena.buffer), N=s.capacity, L=s.edgeCapacity, B=s.bodyCapacity;
    const point=new Uint8Array(N),edge=new Uint8Array(L),slots=new Set(), ids=new Set();
    let tissue=0,mutantChildren=0,leaves=0,emitters=0,dormant=0;
    for(let j=0;j<heap[0];j++)slots.add(heap[j+3]);
    check(slots.size===heap[0],'duplicate free slot');
    for(let i=0;i<B;i++){
      const k=R*i,[u,n,e,l]=a.subarray(k,k+4);
      const seed=bank[16*i+11]===1;
      check(h[4*i+1]===(seed?0:n) && slots.has(i)===!n,'range mismatch');
      if(seed){
        dormant++;
        check(n && snap.seeds[16*i+12]>0 && a[k+13]===0,'missing folded embryo');
      }
      if(!n)continue;
      check(h[4*i]===u && u+n<=N && e+l<=L,'out of arena');
      check(!ids.has(a[k+4]),'lifetime id reused');
      ids.add(a[k+4]);
      if(a[k+6]>0){
        check(a[k+5]<a[k+4],'parent identity');
        if(a[k+26]>0 && !a[k+25])mutantChildren++;
      }
      const core=a[k+12],end=a[k+13],limit=a[k+14];
      const founder=s.bodies[a[k+7]], delta=core-founder.core;
      check(a[k+11]===u && a[k+15]===founder.core,'genome alias');
      check(n<=64 && delta>=0 && founder.massPoints.length+delta===n,'inconsistent mesh size');
      check(core>0 && (seed?core<=limit:core<=end) && end<=limit && limit<=n,'invalid developmental state');
      let active=0, fangs=0, bitten=false;
      for(let j=u;j<u+n;j++){
        const p=j*4;
        if(!snap.live[p+2] && snap.live[p+1] && j-u<end && j-u+1!==a[k+27] && wounds[j])bitten=true;
        if(snap.live[p+2] && snap.live[p+1]){
          active++;
          if(snap.pattern[p+2]===0)fangs++;
        }
      }
      const factor=fangUpkeepFactor(fangs,active);
      for(let j=u;j<u+n;j++){
        const p=j*4;
        const rate=snap.metabolism[4*B+12*j+11];
        check((rate>0)===(snap.pattern[p+2]===0),'wrong fang identity');
        if(rate && snap.live[p+2])check(Math.abs(rate-factor)<1e-6,'stale fang upkeep');
        check(!point[j]++,'overlapping cell plans');
        const off=12*j;
        if(j-u>=core){
          check(snap.plan[off+2]<j-u && snap.plan[off+3]<j-u,'bud needs an earlier socket');
          check(snap.plan[off+10]>j-u && snap.plan[off+10]<=n,'bud group outside plan');
        }else if(j-u>=founder.core){
          const start=snap.pattern[p+3];
          check(start>=founder.core && start<=j-u,'invalid insertion group');
        }
        check(snap.traits[p+2]===i,'wrong ownership');
        const [x,y]=snap.positions.subarray(p,p+2);
        const [reserve,cap,on]=snap.live.subarray(p,p+3);
        check(snap.live[p+3]<=0,'ordinary cell retained a coat');
        const gene=4*B+12*j;
        const leaf=snap.pattern[p+2]===2, green=snap.metabolism[gene+4];
        if(leaf)leaves++;
        if(green===-1)emitters++;
        check((green===0 || (leaf && green===-1)) && !snap.metabolism[gene+5] && !snap.metabolism[gene+10],
          'inherited old coating genes');
        const violet=snap.pattern[p+2]===12;
        check((snap.pattern[p+2]===11 || violet)===(cap===0),'defense storage mismatch');
        check(violet===(snap.live[p+3]<0),'poison marker mismatch');
        const expected=j-u<end && j-u+1!==a[k+27] && snap.live[p+3]>=-1;
        check(on===+expected || (bitten && expected && !on),'incorrect stage activation');
        check(reserve>=0 && reserve<=cap+.001 && (on||!reserve),'invalid reserve');
        check(x>=0 && x<s.width && y>=0 && y<s.height,'invalid position');
        tissue+=on;
      }
      let nextBranch=u+founder.core;
      for(let j=e;j<e+l;j++){
        const [x,y,rest]=snap.edges.subarray(4*j,4*j+3);
        if(j-e>=founder.springs.length){
          const src=snap.pattern[4*x+2], dst=snap.pattern[4*y+2];
          if(snap.pattern[4*(N+j)+3]<-1){
            check(src===11 && dst===11 && Math.max(x,y)<nextBranch,'brace missing plate');
          }else{
            check(y===nextBranch++ && x<u+core,'detached branch');
            if(dst===12){
              // A plate inserted under a gland can postdate its tip.
              check(src===2 || src===11,'invalid poison support');
              check(snap.plan[12*y+2]===x-u && snap.plan[12*y+3]===j-e,'wrong poison repair site');
              if(x>y)check(src===11,'later poison support must be a plate');
            }else{
              check(x<y && src!==12,'branch needs an earlier permanent anchor');
              check(src!==11 || dst===11,'nondefensive branch on armor');
            }
          }
          const length=Math.hypot(snap.plan[x*12]-snap.plan[y*12],snap.plan[x*12+1]-snap.plan[y*12+1]);
          check(Math.abs(length-rest)<.01,'branch rest pose');
        }
        check(!edge[j]++ && x!==y && rest>0 && x>=u && y>=u && x<u+n && y<u+n,'invalid spring');
      }
      check(nextBranch===u+core,'missing branch');
    }
    const maps=3+B;
    for(const [base,mask] of [[maps,point],[maps+Math.ceil(N/32),edge]]){
      for(let i=0;i<mask.length;i++)check(mask[i]===((heap[base+(i>>5)]>>>(i&31))&1),'bitmap mismatch');
    }
    for(let i=0;i<L;i++)if(!edge[i])check(snap.edges[4*i]===snap.edges[4*i+1],'ghost edge');
    check(dormant===stats.seeds && dormant+stats.seedsEaten+stats.seedsSprouted===stats.seedsReleased,'seed count');
    check(ids.size===stats.population+dormant && ids.size+heap[0]===B,'body count');
    check(stats.population===s.bodies.length+stats.births-stats.deaths,'turnover');
    check(stats.preyEaten<=stats.deaths && stats.cellsEaten>=stats.preyEaten &&
      stats.linkKills<=stats.preyEaten,'a retired slot cannot count as fresh prey');
    check(tissue===stats.cells && snap.positions.every(Number.isFinite),'geometry');
    if(!stats.tick)check(emitters>0 && emitters<leaves,'expected both green switches in the starting population');
    return {...stats,mutantChildren};
  };
  try {
    const rows=[await inspect()];
    const opening=await sim.save();
    for(let j=0;j<64;j++){
      sim.submit(64);await sim.done();
      if((j+1)%16===0)rows.push(await inspect());
    }
    check(sim.expansions>=1 && rows[0].bodyCapacity<rows.at(-1).bodyCapacity &&
      rows[0].cellCapacity<rows.at(-1).cellCapacity && rows[0].edgeCapacity<rows.at(-1).edgeCapacity,
      'The population did not expand all three pools '+JSON.stringify(rows.map(r=>[r.tick,r.population,r.peakPopulation,r.bodyCapacity])));
    check(!rows.at(-1).capacityBlocked,'Births blocked during growth');
    // Older version 2 files have a zero in each vascular index's spare
    // word. Loading must restore both live factors and latent fang identity.
    const {metabolism,live,recycling,records}=await readScene(s,['metabolism','live','recycling','records']);
    for(let i=0;i<s.capacity;i++)metabolism[4*s.bodyCapacity+12*i+11]=0;
    // Import a fully coated ordinary cell with a pending repair in an
    // otherwise current archive. Opening must strip it even while paused.
    const cell=(live.findIndex((v,i)=>i%4===1 && v>0 && live[i+1]===1)-1)/4;
    check(cell>=0,'need a living cell to exercise archive migration');
    const site=4*s.bodyCapacity+12*cell;
    metabolism[site+4]=1;metabolism[site+5]=7;metabolism[site+10]=.75;
    live[4*cell+3]=1;
    recycling.set([1,4095],4*cell+1);
    s.device.queue.writeBuffer(s.live,0,live);
    s.device.queue.writeBuffer(s.recycling,0,recycling);
    s.device.queue.writeBuffer(s.metabolism,0,metabolism);
    // Choose by living anatomy. Slot zero can be retired or lack a gut.
    // Save both a legal meal and excess stock from the old uncapped rules.
    const digestion=s.tracked.get('Digestion');
    const conserved=['digestion','pattern','green','greenResponse','seeds','seedStats'];
    const snapshot=()=>readScene({...s,digestion:s.tracked.get('Digestion')},conserved);
    const saved=await snapshot();
    const spans=new Uint32Array(records.buffer),withGut=[],withoutGut=[];
    for(let i=0;i<s.bodyCapacity;i++){
      const first=spans[i*R],n=spans[i*R+1];
      if(!n)continue;
      let guts=0;
      for(let j=first;j<first+n;j++)if(live[4*j+2] && saved.pattern[4*j+2]===DIGESTER)guts++;
      (guts?withGut:withoutGut).push({bank:14*s.bodyCapacity+4*i,capacity:gutCapacity(guts)});
    }
    const [legal,excess]=withGut,[empty]=withoutGut;
    check(legal && excess && empty,'need two living gut carriers and a body without a gut');
    for(const [body,stock] of [[legal,87.5],[excess,excess.capacity+1087.5],[empty,12]]){
      s.device.queue.writeBuffer(digestion,4*body.bank,Float32Array.of(stock));
      saved.digestion[body.bank]=Math.min(stock,body.capacity);
    }
    check(saved.green.some(v=>v>0) && saved.green.every(v=>v>=0 && v<=3),'missing or invalid plume');
    const later=await sim.save();
    await sim.restore(opening);
    check(sim.tick===0,'opening tick');
    sim.submit(8);await sim.done();
    check((await inspect()).tick===8,'restart from empty collision grid');
    await sim.restore(later);
    s=sim.scene;
    const {recycling:loadedStores,metabolism:loadedRates}=await readScene(s,['recycling','metabolism']);
    for(let i=0;i<s.capacity;i++){
      const flag=4*s.bodyCapacity+12*i+4;
      check(loadedRates[flag]===(i===cell ? 0 : metabolism[flag]),'emission changed on restore');
    }
    check(!loadedStores[4*cell+1] && !loadedStores[4*cell+2],'repair history survived import');
    check(loadedStores[4*cell]===recycling[4*cell],'lost nutrient stock on import');
    const restored=await snapshot();
    check(restored.digestion[legal.bank]===87.5,'lost legal prey stock');
    check(restored.digestion[excess.bank]===excess.capacity && restored.digestion[empty.bank]===0,
      'legacy raw stock must fit the living guts before the first resumed tick');
    for(const key of conserved){
      const original=new Uint32Array(saved[key].buffer);
      check(new Uint32Array(restored[key].buffer).every((v,i)=>v===original[i]),'restore changed '+key);
    }
    // The damage and repair clock are persistent. Only the counters
    // explicitly labeled "since opening" restart when an archive opens.
    const expected={...rows.at(-1),violetTipHits:0,violetStemHits:0,poisonDeaths:0,
      preyEaten:0,cellsEaten:0,linkKills:0};
    const loaded=await inspect();
    for(const key of Object.keys(expected)){
      check(JSON.stringify(loaded[key])===JSON.stringify(expected[key]),'restore mismatch for '+key);
    }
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
  assert(end.structuralBirths>0 && end.addedCells>0 && end.evolved>0,JSON.stringify(r));
  t.diagnostic(JSON.stringify(end));
});

// Drive only the nursery here. Refill reserves, postpone growth and keep
// just the chosen parent between attempts to exercise both inverse edits.
// The separate live test keeps all ordinary simulation rules and selection.
async function subdivision(w) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const reach=b=>Math.max(...b.springs.filter(e=>!e.isRigid).map(e=>e.restLength-e.p1.radius-e.p2.radius));
  const parent=w.population.reduce((a,b)=>reach(a)>reach(b)?a:b);
  parent.offspringSpawnRadius=110;
  const s=createScene({...w,population:[parent],rocks:[],controls:{...w.controls,mutation:100}},
    {dynamic:true,expansion:6});
  const {device}=s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  const contacts=await createGpuContacts(s), food=await createGpuFood(s);
  try{
    const cycle=await createLifecycle(s,contacts);
    const read=()=>readScene(s,['records','pattern','edges','plan','live','jobs']);
    const put=(key,data)=>device.queue.writeBuffer(s[key],0,data);
    put('clock',new Float32Array(s.clock.size/4));
    const opening=await read();
    const initial=new Uint32Array(opening.records.buffer);
    const base=initial[12], price=opening.records[22];
    let snap=opening, owner=0, split;
    for(let t=8;t<=1600;t+=8){
      const rec=new Uint32Array(snap.records.buffer.slice(0));
      const off=32*owner;
      rec[off+9]=0;
      rec[off+14]=rec[off+12];
      const pay=new Float32Array(snap.live.length);
      for(let i=rec[off];i<rec[off]+rec[off+1];i++){
        const k=4*i;
        pay.set(snap.live.subarray(k,k+4),k);
        pay[k]=pay[k+1]*pay[k+2];
      }
      put('records',rec);put('live',pay);
      put('flow',new Float32Array(s.flow.size/4).fill(1));
      put('clock',new Uint32Array([t]));
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      cycle.encode(pass,t);pass.end();device.queue.submit([encoder.finish()]);
      snap=await read();
      const job=new Uint32Array(snap.jobs.buffer);
      if(job[0]!==1)continue;
      const kind=job[4+27], child=job[4+1];
      const row=child*32, a=new Uint32Array(snap.records.buffer);
      const first=a[row], start=a[row+2];
      if(!split && kind===4 && job[4+28]===2){
        split={extra:a[row+12]-base,copies:job[4+31],cost:snap.records[row+22]-price};
        for(let j=0;j<split.extra;j+=2){
          const k=start+initial[3]+j;
          const original=snap.pattern[4*(s.capacity+k)+3]-1;
          const mid=first+base+j;
          if(original<0 || snap.edges[4*(start+original)]!==mid ||
            snap.edges[4*(start+original)+1]-first!==opening.edges[4*original+1] ||
            snap.edges[4*k]-first!==opening.edges[4*original] ||
            snap.edges[4*k+1]!==mid || snap.edges[4*k+4]!==mid || snap.edges[4*k+5]!==mid+1)
            throw Error('Expected two connected halves with a side branch');
        }
        owner=child;
      }else if(split && kind===5){
        if(first===rec[off] || a[row+12]!==base || a[row+3]!==initial[3])
          throw Error('Incorrect size or shared allocation after merge');
        for(let k=0;k<initial[3];k++){
          const j=4*(start+k);
          const original=4*k;
          if(snap.edges[j]-first!==opening.edges[original] || snap.edges[j+1]-first!==opening.edges[original+1] ||
             (Math.max(opening.edges[original],opening.edges[original+1])<base &&
               snap.edges[j+2]!==opening.edges[original+2]))throw Error('Bad endpoint or length after merge');
        }
        return {...split,error:Math.abs(snap.records[row+22]-price),attempts:t/8,
          validation:(await device.popErrorScope())?.message};
      }
    }
    throw Error(JSON.stringify({split,stats:await cycle.census(readScene)}));
  }finally{contacts.destroy();food.destroy();s.destroy();}
}

test('A side branch splits a shaft and pruning rejoins the old spring without a residual charge',gpu,async t=>{
  const host=await startChrome(setup,{intervene:subdivision});
  t.after(()=>host.dispose());
  const r=await host.intervene();
  assert.equal(r.validation,undefined);
  assert(r.extra===2*r.copies && r.cost>0 && r.error<.001,JSON.stringify(r));
  t.diagnostic(JSON.stringify(r));
});
