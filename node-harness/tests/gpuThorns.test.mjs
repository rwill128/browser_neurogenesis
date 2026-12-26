import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Only the socket can reach across the gap. The target has no supporting
// joint to power a counterbite. Compare the same incoming speed and pose
// in separate rows, without particles, growth or maintenance.
async function impacts(world) {
  const { createScene,readScene }=await import('./observatory/gpuWorld.mjs');
  const { setupLifecycle }=await import('./observatory/gpuLifecycle.mjs');
  const { morphologyStorage,BLUE_ARMOR }=await import('./observatory/gpuMorphology.mjs');
  const { createGpuContacts }=await import('./observatory/gpuContacts.mjs');
  const { DIGESTER }=await import('./observatory/gpuDigestion.mjs');
  const { NodeType:N }=await import('./full-sim/js/classes/constants.js');
  const { copyLinkGenes }=await import('./full-sim/js/engine/linkGenes.mjs');
  const population=[], rows=[];
  function body(massPoints,coat=0) {
    const springs=massPoints.slice(1).map((p2,i)=>{
      const p1=massPoints[i];
      return copyLinkGenes({p1,p2,restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y),
        stiffness:120,dampingFactor:1,coat},{armor:coat,girth:1});
    });
    population.push({id:population.length,massPoints,springs,currentMaxEnergy:10*massPoints.length});
  }
  function encounter(name,type,{thorn=false,shell=0,speed=.1,feeding=false,span=false,block=false,guard}={}) {
    const y=30+40*rows.length;
    const cell=(x,y,nodeType,v=0)=>({pos:{x,y},prevPos:{x:x-v,y},nodeType,
      mass:1,invMass:1,radius:2,localReserve:5,predatorRadiusGene:7});
    const support=cell(44,y,feeding ? DIGESTER : N.PHOTOSYNTHETIC,speed);
    const tip={...cell(50,y,N.PREDATOR,speed),thorn:!feeding};
    body([support,tip]);
    const targets=span ? [cell(54.75,y-12,type),cell(54.75,y+12,type)]
      : [{...cell(56.24,y,type),thorn,shell,fangBias:1}];
    body([...targets],span ? .5 : 0);
    if(block) {
      // Both are in range. A small chloroplast intercepts the tip first.
      const leaf={...cell(53,y,N.PHOTOSYNTHETIC),radius:.6};
      body([leaf]);
      targets.unshift(leaf);
    }
    // The same exposed mouth sits behind a disk, an arm, or a gap.
    // Give blue tissue no charge. A blocked hit must not drain the green
    // end of a span or skip past either surface to feed on the mouth.
    if(guard) {
      const plate=(x,y)=>({...cell(x,y,BLUE_ARMOR),localReserve:0});
      const barrier=guard==='node' ? [{...plate(53,y),radius:.6},cell(53,y-12,N.PHOTOSYNTHETIC)] :
        guard==='root' ? [{...cell(53,y,N.PHOTOSYNTHETIC),radius:.6},plate(53,y-12)] :
        guard==='chain' ? [plate(53.35,y-10),plate(53.35,y+6),cell(53.35,y+14,N.PHOTOSYNTHETIC)] :
        guard==='gap' ? [cell(53.35,y-20,N.PHOTOSYNTHETIC),plate(53.35,y-8)] :
        [cell(53.35,y-12,N.PHOTOSYNTHETIC),plate(53.35,y+12)];
      body(barrier);
      targets.unshift(...barrier);
    }
    rows.push({name,support,tip,targets});
  }
  encounter('leaf',N.PHOTOSYNTHETIC);
  encounter('coatedLeaf',N.PHOTOSYNTHETIC,{shell:1});
  encounter('thornyLeaf',N.PHOTOSYNTHETIC,{thorn:true});
  encounter('thornyMouth',N.EATER,{thorn:true});
  encounter('thorn',N.PREDATOR,{thorn:true});
  encounter('coatedThorn',N.PREDATOR,{thorn:true,shell:1});
  encounter('swimmer',N.SWIMMER);
  encounter('gut',DIGESTER);
  encounter('link',N.PHOTOSYNTHETIC,{span:true});
  encounter('occluded',N.EATER,{block:true});
  encounter('mouth',N.EATER);
  encounter('coatedMouth',N.EATER,{shell:1});
  encounter('fang',N.PREDATOR);
  encounter('coatedFang',N.PREDATOR,{shell:1});
  encounter('rest',N.EATER,{speed:0});
  encounter('bite',N.PHOTOSYNTHETIC,{feeding:true,speed:0});
  encounter('fang-root',N.EATER,{guard:'root',feeding:true});
  for(const guard of ['node','span','chain','gap']) {
    encounter('fang-'+guard,N.EATER,{guard,feeding:true});
    encounter('thorn-'+guard,N.EATER,{guard});
  }
  async function run(dynamic,rebuild=false) {
    const scene=createScene({...world,tick:42,population,rocks:[]},{dynamic,expansion:2});
    const {device,index}=scene;
    device.pushErrorScope('validation');
    if(dynamic) setupLifecycle(scene);
    const contacts=await createGpuContacts(scene);
    try {
      if(rebuild) {
        // After a restore the transient target types must reflect the loaded
        // generation even if their former slots held unrelated organs.
        morphologyStorage(scene);
        const reset=device.createCommandEncoder();
        reset.clearBuffer(scene.fangView.events);
        device.queue.submit([reset.finish()]);
        scene.fangView.clearHistory();
      }
      const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
      contacts.buildGrid(pass);
      contacts.encode(pass);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const data=await readScene({...scene,events:scene.fangView.events,wounds:contacts.wounds,
        ledger:scene.tracked.get('contacts wounds')},['live','positions','events','wounds','ledger']);
      const error=await device.popErrorScope();
      if(error) throw Error(error.message);
      const pulses=new Uint32Array(data.events.buffer),wounds=new Uint32Array(data.wounds.buffer);
      const ledger=new Int32Array(data.ledger.buffer);
      const slot=p=>4*index.get(p);
      const result={};
      for(const {name,support,tip,targets} of rows) {
        const i=slot(targets[0]);
        result[name]={
          change:data.live[slot(tip)]+data.live[slot(support)]-10,
          paid:pulses[slot(tip)],vx:data.positions[i+2],shell:data.live[i+3],
          lost:targets.reduce((v,p)=>v+p.localReserve-data.live[slot(p)],0),
          present:targets.map(p=>data.live[slot(p)+2]),
          wounds:targets.map(p=>wounds[index.get(p)]),
          marks:[...pulses.slice(i,i+4)],
          blocked:targets.map(p=>pulses[slot(p)+2]),
        };
      }
      const link=scene.links.findIndex(({spring})=>spring.coat===.5);
      result.link.coat=ledger[5*scene.capacity+link];
      return result;
    } finally { contacts.destroy();scene.destroy(); }
  }
  return [await run(true),await run(false),await run(true,true)];
}

test('GPU thorns selectively injure feeding cells and blue tissue stops both weapons', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const basin=await startChrome({seed:1467904446,scale:4,habitat:'archipelago',controller:'genetic',
    spawnEyes:false,dyes:false,fieldOrgans:false,planFloorEnabled:false},{intervene:impacts});
  t.after(()=>basin.dispose());
  const [r,fixed,rebuilt]=await basin.intervene();
  assert.deepEqual(r,fixed);
  assert.deepEqual(r,rebuilt);
  assert.equal(r['fang-root'].paid,42);
  assert.deepEqual(r['fang-root'].present,[0,0,1],'an exposed root costs the animal its attached plate but spares the animal behind');
  for(const weapon of ['fang','thorn']) {
    for(const guard of ['node','span','chain']) {
      const row=r[weapon+'-'+guard];
      assert.equal(row.lost,0);
      assert.ok(row.present.every(Boolean));
      assert.equal(row.paid,0);
      assert.ok(row.vx>0 && row.wounds.every(t=>t===0));
      assert.deepEqual(row.blocked,guard==='node' ? [42,0,0] : guard==='chain' ? [0,42,0,0] : [0,42,0]);
      if(weapon==='fang')assert.ok(row.change<0,'a blocked strike still costs energy');
    }
    const gap=r[weapon+'-gap'];
    assert.ok(gap.lost>0,'a gap must expose tissue');
    assert.deepEqual(gap.present,weapon==='fang' ? [1,1,0] : [1,1,1]);
    if(weapon==='thorn')assert.equal(gap.wounds[2],43);
    assert.equal(gap.paid,weapon==='fang' ? 42 : 0);
  }
  for(const [name,row] of Object.entries(r)) {
    if(name==='bite'||name.startsWith('fang-')||name.startsWith('thorn-'))continue;
    assert.equal(row.change,0,name);
    assert.equal(row.paid,0,name);
    if(name!=='rest')assert.ok(row.vx>0,name+' should transfer momentum');
  }
  for(const key of ['leaf','coatedLeaf','thornyLeaf','thornyMouth','thorn','coatedThorn','swimmer','link','occluded','rest']) {
    const row=r[key];
    assert.equal(row.lost,0,key);
    assert.equal(row.shell,0,key);
    assert.deepEqual(row.wounds,key==='link'||key==='occluded'?[0,0]:[0],key);
    assert.deepEqual(row.marks,[0,0,0,0],key);
  }
  assert.equal(r.link.coat,-32768); // The existing half coat, in fixed-point units.
  assert.equal(r.gut.lost,1,'even a light brush costs a digestive cell 10% of its capacity');
  assert.ok(r.mouth.lost>0 && r.fang.lost<=5);
  assert.ok(Math.abs(r.fang.lost-2*r.mouth.lost)<.0001);
  for(const victim of [r.mouth,r.fang,r.gut]) {
    assert.deepEqual(victim.marks,[0,42,0,0]);
    assert.deepEqual(victim.wounds,[43]);
  }
  assert.deepEqual(r.coatedFang,r.fang);
  assert.deepEqual(r.coatedMouth,r.mouth);
  assert.ok(r.bite.lost>0 && r.bite.change<0 && r.bite.paid===42);
});
