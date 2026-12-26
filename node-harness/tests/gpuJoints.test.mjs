import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Same unanchored hunters, prey and starting reserves in every trial.
// No currents, propulsion, alternative energy or spawning during the test.
async function trial(world,{mode,record=-1,forage=false,guard=false,response=1}) {
  const {createGpuWorld,readScene}=await import('./observatory/gpuWorld.mjs');
  const {SWIVEL}=await import('./observatory/gpuSwivel.mjs');
  const {BLUE_ARMOR}=await import('./observatory/gpuMorphology.mjs');
  const {DIGESTER}=await import('./observatory/gpuDigestion.mjs');
  const {PREY_STORAGE}=await import('./observatory/gpuPrey.mjs');
  const {fluid,state}=world;
  // The three-cell subject faces an incoming two-cell hunter in the
  // defense trial. In the other trials the fourth point stands alone.
  const stride=guard?5:4;
  const population=[],targets=[],particles=[];
  function cell(x,y,nodeType){
    return {pos:{x,y},prevPos:{x,y},mass:.6,radius:2,localReserve:50,nodeType,
      invMass:1/.6,fangAngle:0,predatorRadiusGene:7,spareKin:false,greenEmission:false};
  }
  function add(points){
    const springs=points.slice(1).map((p2,i)=>({p1:points[i],p2,stiffness:210,
      restLength:8,girth:.32,conductivity:.4,armor:0,venom:0,barb:0,flex:.5,photo:0,dampingFactor:18}));
    const mean=k=>points.reduce((sum,p)=>sum+p.pos[k],0)/points.length;
    population.push({id:population.length,massPoints:points,springs,currentMaxEnergy:100*points.length,
      creatureEnergy:50*points.length,effectiveReproductionCooldown:10000,offspringSpawnRadius:20,
      reproductionEnergyThreshold:100*points.length,surfaceGenes:world.population[0].surfaceGenes,
      motionGene:{...world.population[0].motionGene,foodSense:false,spacingSense:false,sunSense:false,
        landSense:false,waterSense:false,drive:0,pulse:0,preySense:false},
      waterCoupling:0,fluidEntrainment:0,fluidCurrentStrength:0,
      getAveragePosition:()=>({x:mean('x'),y:mean('y')}),_computeEffectiveActuationInterval:()=>1});
  }
  for(const r of [12,14,16,18,20,22])for(const degrees of [-60,-40,-25,-10,0,10,25,40,60]){
    const t=degrees*Math.PI/180;
    const x=targets.length%9*180+100, y=Math.floor(targets.length/9)*160+100;
    targets.push({x,y,r,degrees});
    add([cell(x-8,y,DIGESTER),cell(x,y,SWIVEL),cell(x+8,y,guard?BLUE_ARMOR:forage ? 1 : 0)]);
    const tx=x+r*Math.cos(t),ty=y+r*Math.sin(t);
    if(guard){
      const blade=cell(tx,ty,0),gut=cell(tx+8*Math.cos(t),ty+8*Math.sin(t),DIGESTER);
      for(const part of [blade,gut]){
        part.prevPos.x+=.55*Math.cos(t);
        part.prevPos.y+=.55*Math.sin(t);
      }
      add([blade,gut]);
    }else if(forage){
      particles.push({pos:{x:tx,y:ty},vel:{x:0,y:0},life:1,radius:1,detritusEnergy:12,walkKey:targets.length});
      // Preserve the same indexing as the bite trial. Keep the fourth
      // point far from the mouth. The only meal is the drifting grain.
      add([cell(x+54,y+54,2)]);
    }else add([cell(tx,ty,2)]);
  }
  state.lightField.fill(0);state.depthField.fill(.6);state.nutrientField.fill(1);
  fluid.Vx.fill(0);fluid.Vy.fill(0);
  const canvas=record<0 ? null : Object.assign(document.createElement('canvas'),{width:900,height:540});
  const camera=canvas && {x:targets[record].x+4,y:targets[record].y+3,zoom:19};
  const sim=await createGpuWorld({...world,population,rocks:[],regions:{currents:[]},
      state:{...state,particles},controls:{...world.controls,current:0,food:0,light:0}},
    canvas,{lockJoints:mode==='locked',autoGrow:false,expansion:1});
  const s=sim.scene,{device}=s;
  device.pushErrorScope('validation');
  try {
    const genes=await readScene(s,['swivels','extensors']);
    const diets=s.tracked.get(PREY_STORAGE);
    for(let i=0;i<targets.length;i++){
      const p=20*(stride*i+1);
      genes.swivels.set([1.65,.12,1,response,0,.8,0,.9,1,0,0,0],p+4);
      if(mode==='extend')genes.swivels.fill(0,p,p+4);
      if(mode!=='turn')genes.extensors.set([1.15,.18,.09,1.35,.84,1,2,3],12*((stride-2)*i+1));
      device.queue.writeBuffer(diets,4*((2*i+Number(guard))*24+20),Float32Array.of(-1,0,0,120));
    }
    device.queue.writeBuffer(s.swivels,0,genes.swivels);
    device.queue.writeBuffer(s.extensors,0,genes.extensors);
    const stock=forage && (await readScene(s,['food'])).food;
    const frames=[],hits=targets.map(()=>0);
    let cost=0,sweep=0,reach=0,drift=0,returned=0;
    for(let step=1;step<=72;step++){
      sim.submit(1,camera);
      if(canvas && step<=52)frames.push(canvas.toDataURL('image/jpeg',.91).split(',')[1]);
      const snap=await readScene(s,['live','positions','swivels','extensors',...(forage?['food']:[])]);
      for(const [i,{x,y}] of targets.entries()){
        const p=4*stride*i, j=20*(stride*i+1), k=12*((stride-2)*i+1);
        const q=snap.positions;
        if(!hits[i] && (forage ? snap.food[4*i+3]<stock[4*i+3] : snap.live[p+(guard?6:14)]===0))hits[i]=step;
        cost+=snap.swivels[j+19]+snap.extensors[k+11];
        if(!hits[i] && targets[i].r>=16)sweep=Math.max(sweep,Math.abs(q[p+9]-q[p+5]));
        if(!hits[i] && targets[i].r>=16)reach=Math.max(reach,Math.hypot(q[p+8]-q[p+4],q[p+9]-q[p+5]));
        if(step===72 && hits[i] && hits[i]<50 && snap.extensors[k+8]<.001)returned++;
        // Before contact an internal movement cannot propel the center.
        if(step===1 && targets[i].r>14)
          drift=Math.max(drift,Math.hypot((q[p]+q[p+4]+q[p+8])/3-x,(q[p+1]+q[p+5]+q[p+9])/3-y));
      }
    }
    const census=await sim.census();
    // A retired defender leaves cleared spring slots.
    const {live,edges}=await readScene(s,['live','edges']);
    let energy=0;
    for(let i=0;i<targets.length;i++){
      const base=4*stride*i;
      energy+=live[base]+live[base+4]+live[base+8];
    }
    const error=await device.popErrorScope();
    if(error)throw Error(error.message);
    if(edges.some((v,i)=>i%4===2 && !(guard && v===0) && v!==8))throw Error('Strike changed a heritable length');
    return {kills:census.preyEaten,cost,sweep,reach,drift,returned,energy,hits,frames};
  } finally {sim.destroy();}
}

async function launch(t){
  const basin=await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',dyes:false,
    spawnEyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:trial});
  t.after(()=>basin.dispose());
  return basin;
}

test('Internal torque and telescoping springs change real fang contacts and pay from reserves',{
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.'
},async t=>{
  const basin=await launch(t);
  const results={};
  for(const mode of ['locked','turn','extend','both']){
    const result=results[mode]=await basin.intervene({mode});
    t.diagnostic(JSON.stringify({mode,...result}));
  }
  const {locked,turn,extend,both}=results;
  assert.equal(locked.cost,0);
  assert.ok(turn.sweep>locked.sweep+1);
  assert.ok(extend.reach>locked.reach+2);
  assert.ok(both.cost>0 && both.returned>0 && both.drift<.001);
  assert.ok(both.kills>locked.kills && both.kills>extend.kills);
  assert.ok(both.energy>locked.energy);
});

test('The same limbs can bring a mouth to a drifting grain with no hunting or locomotion',{
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.'
},async t=>{
  const basin=await launch(t);
  const locked=await basin.intervene({forage:true,mode:'locked'});
  const both=await basin.intervene({forage:true,mode:'both'});
  const meals=r=>r.hits.filter(Boolean).length;
  t.diagnostic(JSON.stringify([locked,both].map(r=>({meals:meals(r),energy:r.energy,cost:r.cost}))));
  assert.equal(both.kills,0);
  assert.ok(meals(both)>meals(locked) && both.energy>locked.energy);
});

test('A blue plate can track or withdraw from an approaching tooth, with physical consequences',{
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.'
},async t=>{
  const basin=await launch(t);
  const control=await basin.intervene({guard:true,mode:'locked'});
  const forward=await basin.intervene({guard:true,mode:'both'});
  const back=await basin.intervene({guard:true,mode:'both',response:-1});
  const results=[control,forward,back];
  t.diagnostic(JSON.stringify(results.map(r=>({losses:r.kills,cost:r.cost}))));
  for(const r of results)assert.equal(r.kills,r.hits.filter(Boolean).length);
  assert.ok(forward.reach>control.reach && forward.cost>0 && back.cost>0);
  // Do not assume movement helps. A shield can also swing out of the way.
  assert.notDeepEqual(forward.hits,control.hits);
  assert.notDeepEqual(back.hits,forward.hits);
});
