import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const gpu={skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.'};
const setup={seed:1321,scale:4,habitat:'tidelands',controller:'genetic',dyes:false,fieldOrgans:false,
  spawnEyes:false,planFloorEnabled:false};

// Start with two mirrored jaws. Their reference geometry stays unchanged
// while individual commands, loading and spring lengths vary independently.
async function inheritance(world) {
  const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
  const {SWIVEL}=await import('./observatory/gpuSwivel.mjs');
  const {SWIVEL_ROWS,EXTENSOR_ROWS}=await import('./observatory/gpuJoints.mjs');
  const {copyLinkGenes}=await import('./full-sim/js/engine/linkGenes.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const P=4*SWIVEL_ROWS, R=4*EXTENSOR_ROWS;
  const xy=[[0,0],[12,0],[22,6],[-12,0],[-22,6],[0,-12]];
  const roles=[N.PHOTOSYNTHETIC,SWIVEL,N.EATER,SWIVEL,N.EATER,N.PREDATOR];
  const tree=[[0,1],[1,2],[0,3],[3,4],[0,5]];
  const massPoints=xy.map(([x,y],j)=>{
    const pos={x:x+200,y:y+400};
    return {pos,prevPos:pos,nodeType:roles[j],mass:1,invMass:1,radius:2,localReserve:65,
      linkCount:tree.filter(e=>e.includes(j)).length,rigidLinkCount:0,thorn:false,predatorRadiusGene:6};
  });
  const springs=tree.map(([a,b],k)=>copyLinkGenes({p1:massPoints[a],p2:massPoints[b],
    stiffness:100,dampingFactor:10,restLength:Math.hypot(xy[a][0]-xy[b][0],xy[a][1]-xy[b][1]),isRigid:k===4}));
  const blueprintPoints=[0,17,18,-33,-34,19].map(frameSite=>({frameSite}));
  const body={id:1,massPoints,springs,blueprintPoints,currentMaxEnergy:600,effectiveReproductionCooldown:900,
    reproductionEnergyThreshold:500,offspringSpawnRadius:50,fluidEntrainment:0,fluidCurrentStrength:0,
    motionGene:world.population[0].motionGene,surfaceGenes:world.population[0].surfaceGenes,
    getAveragePosition:()=>massPoints[0].pos,_computeEffectiveActuationInterval:()=>1};
  const source={...world,population:[body],rocks:[],controls:{...world.controls,food:0},
    state:{...world.state,particles:[]}};
  const {device}=world.fluid.solver;
  const n=massPoints.length, m=springs.length;
  const make=expansion=>createGpuWorld(source,null,{expansion,autoGrow:false});
  const read=scene=>readScene(scene,['swivels','extensors','plan','pattern','positions','edges']);
  const equal=(a,b)=>a.length===b.length && a.every((x,i)=>x===b[i]);
  const zero=a=>a.every(x=>x===0);
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  device.pushErrorScope('validation');
  let sim=await make(11);
  try {
    const first=await read(sim.scene);
    check(equal(first.swivels.slice(P+4,2*P-4),first.swivels.slice(3*P+4,4*P-4)),'opening locus mismatch');
    check(zero(first.extensors),'the explicit fixture acquired a random actuator');
    for(const j of [1,3]){
      const sign=j===1 ? 1 : -1;
      const a=P*j, r=R*j;
      check(equal(first.swivels.slice(a,a+3),[1,j+2,j+2]),'wrong support, arm or terminal');
      check(Math.abs(first.swivels[a+3]-sign*Math.atan2(6,10))<.001,'wrong signed resting angle');
      first.swivels.set([.375*sign,1,.25*sign,.015],a+P-4);
      first.extensors.set([.75,.12,.03,1.2,.4,.6,j+1,j+2,j===1 ? .5 : .25,1,.94,.01],r);
      first.positions[4*(j+1)+1]+=sign*4;
    }
    for(const key of ['swivels','extensors','positions'])device.queue.writeBuffer(sim.scene[key],0,first[key]);
    const save=await sim.save();
    sim.destroy();
    sim=await make(2);
    await sim.restore(save);
    const s=sim.scene;
    check(s.bodyCapacity===11,'restore did not resize the joint pools');
    const saved=await read(s);
    for(const key of Object.keys(first))check(equal(first[key],saved[key]),'archive changed '+key);

    // Use the production birth hooks. The allocator alone is bypassed to
    // force a particular seed and to separate motor changes from grafts.
    function hatch(parent,child,seed=0,donor){
      const job=new Uint32Array(36);
      job[0]=1;
      job.set([parent,child,parent*n,child*n,n,parent*m,child*m,m,0,child+1,parent+1,seed],4);
      new Float32Array(job.buffer).set([200+child*120,400,1,0,40,1,0,0],16);
      job.set([0,n,m,0],28);
      if(donor!==undefined)job.set([6,(1<<1)|(1<<3),0,donor,2],31);
      device.queue.writeBuffer(s.jobs,0,job);
      const enc=device.createCommandEncoder(),pass=enc.beginComputePass();
      for(const hook of s.spawnHooks)hook(pass,1);
      pass.end();device.queue.submit([enc.finish()]);
    }
    hatch(0,1);
    hatch(1,2);
    hatch(0,3,65); // repeated response and extension range change
    hatch(3,4);
    hatch(0,5,30); // switch both rods off
    hatch(5,6,30); // re-express both in the next generation
    hatch(0,7,1026); // independent changes, including an attempted activation on rigid link 4
    // Replace both pivots with leaves and clear the motor pool in that
    // child, as a pre-joint archive would. A new pivot must work there too.
    hatch(0,8,0,0);
    const disabled=await readScene(s,['swivels']);
    for(const j of [1,3]){
      const a=(8*n+j)*P;
      check(zero(disabled.swivels.slice(a,a+4)),'a leaf kept its shoulder mount');
    }
    device.queue.writeBuffer(s.swivels,4*8*n*P,new Float32Array(n*P));
    device.queue.writeBuffer(s.extensors,4*8*m*R,new Float32Array(m*R));
    hatch(8,9,65,65); // role donor 65 differentiates a new swivel
    hatch(9,10);
    const result=await read(s);
    const pivot=(b,j)=>result.swivels.slice((b*n+j)*P,(b*n+j+1)*P);
    const rod=(b,k)=>result.extensors.slice((b*m+k)*R,(b*m+k+1)*R);
    for(let b=1;b<8;b++){
      for(let j=0;j<n;j++){
        const i=b*n+j;
        check(zero(pivot(b,j).slice(-4)),'inherited angular command at '+i);
        check(equal(result.plan.slice(12*i,12*i+12),first.plan.slice(12*j,12*j+12)),'changed blueprint at '+i);
        check(result.pattern[4*i+2]===roles[j],'changed role at '+i);
        check(result.positions[4*i]===200+b*120+xy[j][0] && result.positions[4*i+1]===400+xy[j][1],
          'inherited deformed pose at '+i);
      }
      for(let k=0;k<m;k++){
        const q=4*(b*m+k);
        check(zero(rod(b,k).slice(-4)),'inherited extension at '+q);
        check(equal(result.edges.slice(q,q+3),[b*n+tree[k][0],b*n+tree[k][1],first.edges[4*k+2]]),
          'changed attachment or rest length at '+q);
      }
      check(zero(rod(b,4)),'rigid rod gained an actuator');
    }
    for(const j of [1,3]){
      check(equal(pivot(0,j),first.swivels.slice(P*j,P*(j+1))) &&
        equal(rod(0,j),first.extensors.slice(R*j,R*(j+1))),'parent state overwritten');
      for(const [a,b] of [[0,1],[1,2],[3,4]]){
        check(equal(pivot(a,j).slice(0,-4),pivot(b,j).slice(0,-4)),'child bearing changed');
        check(equal(rod(a,j).slice(0,-4),rod(b,j).slice(0,-4)),'child rod changed');
      }
      check(pivot(3,j)[7]!==pivot(0,j)[7] && rod(3,j)[0]!==rod(0,j)[0],'lost homologous change');
      check(zero(rod(5,j)) && rod(6,j)[0]>0,'rod loss or return failed');
      check(result.pattern[4*(8*n+j)+2]===N.PHOTOSYNTHETIC && zero(pivot(8,j)),'legacy setup failed');
      check(result.pattern[4*(9*n+j)+2]===SWIVEL && pivot(9,j)[4]>0 &&
        equal(pivot(9,j).slice(0,3),[1,j+2,j+2]),'new pivot failed to differentiate');
      check(equal(pivot(9,j),pivot(10,j)),'new pivot was lost by a clone');
    }
    check(equal(pivot(3,1).slice(4),pivot(3,3).slice(4)) && equal(rod(3,1).slice(0,6),rod(3,3).slice(0,6)),
      'repeated locus split into independent mutations');
    check(pivot(7,1)[7]!==pivot(0,1)[7] && pivot(7,3)[7]===pivot(0,3)[7],'both shoulders changed response');
    check(rod(7,1)[1]===rod(0,1)[1] && rod(7,3)[1]!==rod(0,3)[1],'both rods changed extension speed');
    return (await device.popErrorScope())?.message;
  }finally{sim.destroy();}
}

test('A save preserves active swivel commands and extensions while offspring inherit only the genes and resting mesh',gpu,async t=>{
  const host=await startChrome(setup,{intervene:inheritance});
  t.after(()=>host.dispose());
  assert.equal(await host.intervene(),undefined);
});

// The first visit continues the working arm. The second adds a longer,
// separate arm on the same shoulder. Neither dormant point is a support.
async function stages(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle,createLifecycle,PERIOD}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {allocateJoints,createGpuJoints,SWIVEL_ROWS,EXTENSOR_ROWS}=await import('./observatory/gpuJoints.mjs');
  const {SWIVEL}=await import('./observatory/gpuSwivel.mjs');
  const {copyLinkGenes}=await import('./full-sim/js/engine/linkGenes.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const P=SWIVEL_ROWS*4,R=EXTENSOR_ROWS*4;
  const xy=[[0,0],[12,0],[24,0],[0,-12],[36,0],[30,12]];
  const tree=[[0,1],[1,2],[0,3],[2,4],[1,5]];
  const roles=[N.PHOTOSYNTHETIC,SWIVEL,N.EATER,N.PREDATOR,N.EATER,N.EATER];
  const massPoints=xy.map(([x,y],j)=>{
    const pos={x:x+200,y:y+300};
    return {pos,prevPos:pos,nodeType:roles[j],mass:1,invMass:1,radius:2,localReserve:70,
      linkCount:tree.filter(e=>e.includes(j)).length,rigidLinkCount:0,thorn:false,predatorRadiusGene:6,
      gpuBud:j===4 ? [2,1] : j===5 ? [1,0] : undefined};
  });
  const springs=tree.map(([a,b])=>copyLinkGenes({p1:massPoints[a],p2:massPoints[b],
    stiffness:100,dampingFactor:10,restLength:Math.hypot(xy[a][0]-xy[b][0],xy[a][1]-xy[b][1])}));
  const body={id:1,massPoints,springs,currentMaxEnergy:400,effectiveReproductionCooldown:900,
    reproductionEnergyThreshold:500,offspringSpawnRadius:50,fluidEntrainment:0,fluidCurrentStrength:0,
    motionGene:world.population[0].motionGene,surfaceGenes:{...world.population[0].surfaceGenes,fringe:0},
    getAveragePosition:()=>massPoints[0].pos,_computeEffectiveActuationInterval:()=>1};
  const grain={pos:{x:232,y:306},vel:{x:0,y:0},radius:1,life:1,walkKey:8,walkAge:0,detritusEnergy:12};
  const source={...world,population:[body],rocks:[],controls:{...world.controls,food:0},
    state:{...world.state,particles:[grain]}};
  const s=createScene(source,{dynamic:true,expansion:2});
  const {device}=s;
  s.bodies[0].core=4;
  s.bodies[0].stages=[4,5].map((first,i)=>({first,end:first+1,age:PERIOD*(i+1),cost:8,threshold:.2,interval:PERIOD}));
  setupLifecycle(s);
  allocateJoints(s);
  device.pushErrorScope('validation');
  const contacts=await createGpuContacts(s),food=await createGpuFood(s);
  try{
    const cycle=await createLifecycle(s,contacts);
    const joints=await createGpuJoints(s,contacts);
    device.queue.writeBuffer(s.extensors,4*R,Float32Array.of(.75,.1,.03,1.4,.2,.6,2,3,0,0,0,0));
    const rows=[];
    for(const tick of [0,PERIOD,2*PERIOD,3*PERIOD,4*PERIOD]){
      device.queue.writeBuffer(s.clock,0,Uint32Array.of(tick));
      if(tick===3*PERIOD){
        // Exhaust the new fork. Retirement retracts the tip this visit
        // and schedules its repair for the next growth opportunity.
        device.queue.writeBuffer(s.live,5*16,Float32Array.of(0));
        device.queue.writeBuffer(contacts.wounds,5*4,Uint32Array.of(tick+1));
      }
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      if(tick)cycle.encode(pass,tick);
      contacts.buildGrid(pass);
      food.encode(pass);
      joints.encode(pass,tick);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const {swivels,extensors,live}=await readScene(s,['swivels','extensors','live']);
      rows.push({cells:massPoints.filter((_,i)=>live[4*i+2]>0).length,
        frame:Array.from(swivels.slice(P,P+3)),tracking:swivels[2*P-3],paid:swivels[2*P-1],
        rodTip:extensors[R+7],extended:extensors[R+8]});
    }
    return {rows,validation:(await device.popErrorScope())?.message};
  }finally{contacts.destroy();food.destroy();s.destroy();}
}

test('A shoulder follows its live branch through staged growth, retraction and repair',gpu,async t=>{
  const host=await startChrome(setup,{intervene:stages});
  t.after(()=>host.dispose());
  const {rows,validation}=await host.intervene();
  assert.equal(validation,undefined);
  assert.deepEqual(rows.map(r=>r.cells),[4,5,6,5,6],JSON.stringify(rows));
  assert.deepEqual(rows.map(r=>r.frame),[[1,3,3],[1,3,5],[1,6,6],[1,3,5],[1,6,6]],JSON.stringify(rows));
  assert.deepEqual(rows.map(r=>r.rodTip),[3,5,5,5,5]);
  assert.ok(rows.every(r=>r.tracking===1 && r.paid>0 && r.extended>0),JSON.stringify(rows));
});
