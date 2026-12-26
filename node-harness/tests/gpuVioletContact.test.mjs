import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Simultaneous encounters on independent rows. Use actual projected teeth,
// the contact grid, the shared provisions table and both settlement passes.
async function poisonContacts(world) {
  const { createScene,readScene }=await import('./observatory/gpuWorld.mjs');
  const { setupLifecycle }=await import('./observatory/gpuLifecycle.mjs');
  const { morphologyStorage,BLUE_ARMOR,VIOLET_POISON }=await import('./observatory/gpuMorphology.mjs');
  const { createGpuContacts }=await import('./observatory/gpuContacts.mjs');
  const { createGpuFood }=await import('./observatory/gpuFood.mjs');
  const { NodeType:N }=await import('./full-sim/js/classes/constants.js');
  const { copyLinkGenes }=await import('./full-sim/js/engine/linkGenes.mjs');
  const population=[];
  const cell=(x,y,nodeType=N.PHOTOSYNTHETIC,props={})=>({
    pos:{x,y},prevPos:{x,y},localReserve:5,nodeType,mass:1,invMass:1,radius:2,...props,
  });
  const fang=(x,y,options)=>cell(x,y,N.PREDATOR,{predatorRadiusGene:7,...options});
  const tip=(x,y)=>cell(x,y,VIOLET_POISON);
  function body(name,massPoints,links=[[0,1]],options={}) {
    const springs=links.map(([a,b])=>{
      const p1=massPoints[a],p2=massPoints[b];
      return copyLinkGenes({p1,p2,restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y),
        stiffness:120,dampingFactor:1},{girth:1});
    });
    const id=population.length;
    population.push({name,id,massPoints,springs,currentMaxEnergy:10*massPoints.length,
      surfaceGenes:{packing:1},provisions:{held:6},...options});
    return id;
  }
  const attack=(name,y,props)=>body(name,[cell(44,y),fang(50,y,props)]);
  const shield=(name,y,options)=>body(name,[cell(56.24,y-12),tip(56.24,y)],[[0,1]],options);

  // Touch without a powered strike, including with the spare-kin gene.
  const parent=attack('kin',30,{spareKin:true,localReserve:.01});
  shield('bud',30,{parentBodyId:parent});
  attack('stem',70);
  body('stalk',[cell(54,58),tip(54,82)]);
  attack('reverse',110);
  body('blueStalk',[cell(54,98,BLUE_ARMOR),tip(54,122)],[[1,0]]);
  attack('thorn',150,{thorn:true});
  shield('thornGuard',150);
  attack('blocked',190);
  shield('behind',190);
  body('plate',[cell(53,190,BLUE_ARMOR,{radius:.6})],[]);
  attack('gap',230);
  body('remote',[cell(54,210),tip(54,222)]);
  body('self',[cell(44,270),fang(50,270),cell(44,258),cell(56.24,258),tip(56.24,270)],
    [[0,1],[0,2],[2,3],[3,4]]);
  // Opposite attackers compete for a single exposed dose.
  attack('west',310);
  shield('contested',310);
  body('east',[cell(68.48,310),fang(62.48,310)]);
  // Two exposed tips hit by different teeth of one body count as one death.
  body('twin',[fang(38,350),cell(44,350),fang(50,350)],[[0,1],[1,2]]);
  body('left',[cell(31.76,338),tip(31.76,350)]);
  shield('right',350);
  // A second tooth reaches exposed prey in the same tick. Poison
  // prevents the kill, leaving the prey alive with all its stores.
  body('omnivore',[fang(38,390),cell(44,390),fang(50,390)],[[0,1],[1,2]]);
  body('meal',[cell(31.76,390)],[]);
  shield('trap',390);

  async function run(dynamic) {
    const scene=createScene({...world,tick:42,population,rocks:[]},{dynamic,expansion:2,auditFangs:dynamic});
    const {device,index}=scene;
    device.pushErrorScope('validation');
    if(dynamic){setupLifecycle(scene);morphologyStorage(scene);}
    const contacts=await createGpuContacts(scene);
    const food=await createGpuFood(scene);
    const {events,poison}=scene.fangView;
    const read=()=>readScene({...scene,events,wounds:contacts.wounds,digestion:scene.tracked.get('Digestion')},
      ['live','events','wounds','digestion','positions']);
    const counts=data=>[...new Uint32Array(data.events.buffer,4*poison,3)];
    async function hit(){
      const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
      contacts.buildGrid(pass);contacts.encode(pass);pass.end();device.queue.submit([encoder.finish()]);
      return read();
    }
    try {
      const first=await hit(),next=await hit();
      scene.fangView.clearHistory();
      const cleared=await read();
      const error=await device.popErrorScope();
      if(error)throw Error(error.message);
      const marks=new Uint32Array(first.events.buffer), wounds=new Uint32Array(first.wounds.buffer);
      const rows={};
      for(const {name,id,massPoints} of population) {
        const ids=massPoints.map(p=>index.get(p));
        const last=4*ids.at(-1);
        rows[name]={raw:first.digestion[14*scene.bodyCapacity+4*id],held:first.digestion[14*id+11],flash:[...first.positions.slice(last,last+2)],
          reserve:ids.map(i=>first.live[4*i]),present:ids.map(i=>first.live[4*i+2]),
          state:ids.map(i=>first.live[4*i+3]),wounds:ids.map(i=>wounds[i]),marks:ids.map(i=>marks[4*i+3])};
      }
      return {rows,counts:counts(first),repeat:counts(next),cleared:counts(cleared)};
    } finally {food.destroy();contacts.destroy();scene.destroy();}
  }
  return [await run(true),await run(false)];
}

test('GPU violet defenses consume one dose per contact and retire the whole attacker', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'archipelago',controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:poisonContacts});
  t.after(()=>basin.dispose());
  for(const {rows:r,counts,repeat,cleared} of await basin.intervene()) {
    assert.deepEqual(counts,[5,2,6]);
    assert.deepEqual(repeat,counts);
    assert.deepEqual(cleared,[0,0,0]);
    assert.deepEqual(r.stalk.flash,[54,70]);
    assert.deepEqual(r.blueStalk.flash,[54,110]);
    assert.equal(r.east.present[0]+r.west.present[0],1);
    for(const name of ['kin','stem','reverse','twin','omnivore',r.east.present[0]?'west':'east']){
      assert.ok(r[name].present.every(x=>!x) && r[name].reserve.every(x=>!x) && !r[name].held,name);
    }
    for(const name of ['bud','stalk','blueStalk','contested','left','right','trap']){
      assert.deepEqual(r[name].present,[1,0],name);
      assert.deepEqual(r[name].state,[0,name==='stalk'||name==='blueStalk'?-3:-2],name);
      assert.deepEqual(r[name].wounds,[0,43],name);
      assert.deepEqual(r[name].marks,[0,42],name);
      assert.deepEqual(r[name].reserve,[name==='blueStalk'?0:5,0],name);
    }
    for(const name of ['thorn','blocked','gap','self','thornGuard','behind','remote']){
      assert.ok(r[name].present.every(Boolean),name);
    }
    assert.deepEqual(r.meal.present,[1]);
    assert.deepEqual(r.meal.reserve,[5]);
    assert.equal(r.meal.held,6);
    assert.equal(r.omnivore.raw,0);
  }
});
