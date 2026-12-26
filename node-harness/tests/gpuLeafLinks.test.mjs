import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { leafLinkBonus, LEAF_LINK_LIMIT } from '../../sim-server/public/observatory/gpuLeafLinks.mjs';

test('Marginal conversion peaks at six direct neighbors, then tapers toward 30%',()=>{
  assert.equal(LEAF_LINK_LIMIT,.30);
  assert.deepEqual(Array.from({length:7},(_,i)=>leafLinkBonus(i)),[0,.01,.03,.06,.10,.15,.21]);
  for(let i=7;i<64;i++){
    const halfway=(leafLinkBonus(i-1)+LEAF_LINK_LIMIT)/2;
    assert.ok(Math.abs(leafLinkBonus(i)-halfway)<1e-12);
    assert.ok(leafLinkBonus(i)<=LEAF_LINK_LIMIT);
  }
});

// In the production metabolism pass a spring also moves reserves. Sum
// across each complete body so circulation cannot masquerade as income.
async function measure(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { createGpuWater } = await import('./observatory/gpuWater.mjs');
  const { createGpuLife } = await import('./observatory/gpuLife.mjs');
  const { GREEN_HALF, GREEN_GAIN } = await import('./observatory/gpuGreen.mjs');
  const { NodeType:N } = await import('./full-sim/js/classes/constants.js');
  const { state,fluid }=world,{ device }=fluid.solver;
  device.pushErrorScope('validation');
  state.lightField.fill(1);
  state.nutrientField.fill(1);
  state.depthField.fill(0);
  const groups={};
  // Each row has independent sunlight tiles. Move the entire assay by
  // whole tiles so equally spaced points always see the same budget.
  function plant(name,offsets,pairs,other=-1,row=Object.keys(groups).length) {
    const y=120+120*row;
    const massPoints=offsets.map(([dx,dy],i)=>{
      const pos={x:120+dx,y:y+dy};
      return {pos,prevPos:pos,mass:1,invMass:1,radius:5,localReserve:10,greenEmission:false,
        nodeType:i===other ? N.SWIMMER : N.PHOTOSYNTHETIC};
    });
    const springs=pairs.map(([a,b])=>{
      const p1=massPoints[a],p2=massPoints[b];
      return {p1,p2,restLength:Math.hypot(p2.pos.x-p1.pos.x,p2.pos.y-p1.pos.y),
        stiffness:100,dampingFactor:10,girth:.4,conductivity:.3,flex:.4};
    });
    groups[name]={massPoints,springs,currentMaxEnergy:100*massPoints.length,creatureEnergy:10*massPoints.length,
      surfaceGenes:{...world.population[0].surfaceGenes,optimum:0,recycling:0}};
  }
  const line=[[0,0],[40,0],[80,0]], chain=[[0,1],[1,2]];
  plant('unlinked',line,[]);
  plant('pair',line,[[0,1]]);
  plant('repeated',line,[[0,1],[1,0],[0,1],[2,2]]);
  plant('chain',line,chain);
  plant('stem',line,chain,1);
  plant('deep',line,chain);
  for(const p of groups.deep.massPoints)
    state.depthField[fluid.IX(Math.floor(p.pos.x/fluid.scaleX),Math.floor(p.pos.y/fluid.scaleY))]=1;

  const ring=[[0,1],[1,2],[2,3],[3,0]];
  const open=[[0,0],[40,0],[40,40],[0,40]];
  const packed=[[-5,-5],[5,-5],[5,5],[-5,5]];
  plant('open',open,ring);
  plant('packed',packed,ring);
  plant('packedBare',packed,[]);
  plant('packedBraced',packed,[...ring,[0,2],[1,3]]);
  // Same bit in two different mask words. Both neighbors count.
  plant('wide',Array.from({length:34},(_,i)=>[i*40,0]),[[0,1],[0,33]]);
  // A different plant sits between two connected leaves on the same
  // light tile. Its own share must be unaffected by the conversion bonus.
  plant('neighbors',[[-10,0],[10,0]],[[0,1]]);
  plant('stranger',[[0,-120]],[]);
  // A separate tile for each tip isolates the conversion gain of the hub.
  const tips=[[0,0],[-40,0],[40,0],[0,-40],[0,40],[-40,-40],[40,40],[-40,40],[40,-40]];
  for(let n=4;n<=8;n++){
    plant('hub'+n,tips.slice(0,n+1).map(([x,y])=>[x+160*n,y]),
      Array.from({length:n},(_,i)=>[0,i+1]),-1,0);
  }
  const scene=createScene({...world,population:Object.values(groups),tick:0});
  try{
    await createGpuWater(scene);
    const life=await createGpuLife(scene);
    const {live,flow,green}=await readScene(scene,['live','flow','green']);
    const unit=fluid.config.PHOTOSYNTHESIS_EFFICIENCY*fluid.config.globalLightMultiplier/60;
    async function trial(light,dye,missing){
      const opening=live.slice();
      if(missing!==undefined)opening[4*scene.index.get(groups.chain.massPoints[missing])+2]=0;
      for(let i=2;i<flow.length;i+=4)flow[i]=light;
      device.queue.writeBuffer(scene.live,0,opening);
      device.queue.writeBuffer(scene.flow,0,flow);
      device.queue.writeBuffer(scene.green,0,green.fill(dye));
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      life.encode(pass,1);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const after=(await readScene(scene,['live'])).live;
      const gains={};
      for(const [name,body] of Object.entries(groups)){
        gains[name]=body.massPoints.reduce((sum,p)=>{
          const i=4*scene.index.get(p);
          return sum+(after[i]-opening[i])/unit;
        },0);
      }
      return gains;
    }
    // Subtract the exact same body's dark tick, retaining all upkeep and
    // physical links and changing only the light source.
    async function income(dose=0,missing){
      const dark=await trial(0,dose,missing);
      const lit=await trial(1,dose,missing);
      for(const name of Object.keys(lit))lit[name]-=dark[name];
      return lit;
    }
    const plain=await income(),dye=await income(GREEN_HALF);
    const tipMissing=(await income(0,2)).chain;
    const centerMissing=(await income(0,1)).chain;
    const repaired=(await income()).chain;
    return {plain,dye,tipMissing,centerMissing,repaired,greenBonus:GREEN_GAIN/2,
      validation:(await device.popErrorScope())?.message};
  }finally{scene.destroy();}
}

test('Live chloroplast neighbors improve conversion without bypassing local light competition',{
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const basin=await startChrome({seed:1321,scale:4,habitat:'archipelago',controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:measure});
  t.after(()=>basin.dispose());
  const r=await basin.intervene();
  t.diagnostic(JSON.stringify(r));
  assert.equal(r.validation,undefined);
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.0002,actual+' vs '+expected);
  const a=r.plain;
  near(a.unlinked,3);
  near(a.pair,2*1.01+1);
  near(a.repeated,a.pair);
  near(a.chain,2*1.01+1.03);
  near(a.stem,2);
  near(a.wide,31+a.chain);
  near(a.deep,0);
  near(r.tipMissing,2*1.01);
  near(r.centerMissing,2);
  near(r.repaired,a.chain);
  near(r.dye.chain,a.chain+3*r.greenBonus);
  near(r.dye.deep,0);
  near(a.open,4*1.03);
  near(a.packed,a.packedBare*1.03);
  near(a.packedBraced,a.packedBare*1.06);
  for(let n=4;n<=8;n++) near(a['hub'+n]-n*1.01,1+leafLinkBonus(n));
  assert.ok(a.packedBare>0 && a.packedBraced<a.open);
  // Central demand 1 + .75 + .75. Each outer claim of .25 is uncontested.
  near(a.stranger,1/2.5);
  near(a.neighbors,2*(.25+.75/2.5)*1.01);
});
