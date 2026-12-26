import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

async function gradients(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {setupLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuElastic}=await import('./observatory/gpuElastic.mjs');
  const {createGpuMotion}=await import('./observatory/gpuMotion.mjs');
  const {createGpuPursuit,decodeGreenResponse}=await import('./observatory/gpuPursuit.mjs');
  const {DECISION_WORDS,SATIATED}=await import('./observatory/gpuPrey.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {width,height,fluid}=world;
  const population=[],cases={};
  function animal(name,response,{fang={},motor=N.SWIMMER,folded=false,prey=false,x,y}={}) {
    const id=population.length;
    x??=Math.floor(id/8)*width/2; y??=(id%8)*height/8;
    const point=(x,nodeType)=>({pos:{x,y},prevPos:{x,y},mass:1,radius:2,nodeType,localReserve:50});
    const p1={...point(x,N.PREDATOR),...fang},p2=point(x+10,motor);
    const body={id,massPoints:[p1,p2],currentMaxEnergy:200,
      springs:folded?[]:[{p1,p2,restLength:10,stiffness:120,dampingFactor:1}],
      motionGene:{...world.population[0].motionGene,foodSense:false,spacingSense:false,
        sunSense:false,landSense:false,waterSense:false,drive:.5,pulse:0,depthDrive:.5,
        jetOffset:.5,preySense:prey,preyApproach:1,preyCross:.5,preyLead:.5,pursuitTurn:0},
      fluidEntrainment:0,fluidCurrentStrength:0,getAveragePosition:()=>({x:x+5,y}),
      _computeEffectiveActuationInterval:()=>1};
    population.push(body); cases[name]={id,x,y,response};
  }
  // The first fang is exactly on both seams. No prey, current or baseline
  // rhythm supplies the bearing. Only 'conflict' also tracks a nearby leaf.
  animal('up',3);
  animal('down',-3);
  animal('off',1);
  animal('faint',2.25);
  animal('thorn',3,{fang:{thorn:true}});
  animal('empty',3,{fang:{localReserve:1}});
  animal('withdrawn',3,{fang:{fangExtension:0}});
  animal('folded',3,{folded:true});
  animal('jet',3,{motor:N.JET});
  animal('foot',3,{motor:N.FOOT});
  animal('noFang',3,{fang:{nodeType:N.EATER}});
  animal('noMotor',3,{motor:N.PHOTOSYNTHETIC});
  animal('conflict',2.5,{prey:true});
  animal('leaf',1,{x:width/2-50,y:cases.conflict.y,fang:{nodeType:N.PHOTOSYNTHETIC},motor:N.PHOTOSYNTHETIC});
  fluid.Vx.fill(0);fluid.Vy.fill(0);fluid.land.fill(0);
  const s=createScene({...world,population,rocks:[],controls:{food:0},state:{...world.state,particles:[]}},
    {dynamic:true,expansion:2});
  const {device,fieldSize:n}=s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  const contacts=await createGpuContacts(s),food=await createGpuFood(s);
  const motion=await createGpuMotion(s),elastic=await createGpuElastic(s);
  const pursuit=await createGpuPursuit(s,contacts);
  device.queue.writeBuffer(s.greenResponse,0,Float32Array.from(Object.values(cases),c=>c.response));
  const original=await readScene(s,['positions','clock']);
  function run(enc) {
    const cmd=device.createCommandEncoder(),pass=cmd.beginComputePass();
    enc(pass);pass.end();device.queue.submit([cmd.finish()]);
  }
  const image=(d,span)=>d-span*Math.round(d/span);
  async function swim(dx,dy,ticks=1,land=0){
    const field=Float32Array.from({length:n*n},(_,i)=>{
      const x=image((i%n+.5)*width/n,width/2),y=image((Math.floor(i/n)+.5)*height/n,height);
      return Math.max(0,Math.min(2,1+x*dx+y*dy));
    });
    for(let j=3;j<original.clock.length;j+=2)original.clock[j]=land;
    device.queue.writeBuffer(s.clock,0,original.clock);
    device.queue.writeBuffer(s.green,0,field);
    device.queue.writeBuffer(s.positions,0,original.positions);
    run(pass=>{
      for(let t=0;t<ticks;t++){
        contacts.buildGrid(pass);
        food.encode(pass);pursuit.encode(pass);motion.encode(pass);elastic.encode(pass);
      }
    });
    const {positions,cues,forces}=await readScene(s,['positions','cues','forces']);
    const out={};
    for(const [name,{id,x}] of Object.entries(cases)){
      const j=id*8+4;
      const travel=.5*(image(positions[j]-x-10,width)+image(positions[j-4]-x,width));
      out[name]={cue:[...cues.slice(j,j+3)],cost:forces[j+2],travel};
    }
    return out;
  }
  const forward=await swim(.005,0,24);
  const reverse=await swim(-.005,0,24);
  const diagonal=(await swim(.005,.005)).up.cue;
  const land=(await swim(.005,0,24,1)).foot;
  const flat=await swim(0,0);
  // Exercise the scent route independently of the direct prey sensor.
  // Satiety suppresses attraction to green but keeps aversion intact.
  const {events,diets}=s.fangView;
  function appetite(value) {
    for(const {id} of [cases.up,cases.down])
      device.queue.writeBuffer(events,4*(diets+id*DECISION_WORDS),Uint32Array.of(value));
  }
  appetite(SATIATED);
  const full=await swim(.005,0,24);
  appetite(0);
  const hungry=(await swim(.005,0)).up;
  device.queue.writeBuffer(s.live,8,Float32Array.of(0));
  const eaten=(await swim(.005,0)).up;
  const slot=population.length;
  async function birth(src,dst,seed,retire=false){
    const job=new Uint32Array(36);
    job[0]=1;
    job.set([src,dst,src*2,dst*2,2,src,dst,1,0,dst+1,src,seed],4);
    device.queue.writeBuffer(retire?s.lost:s.jobs,0,job);
    run(pass=>{for(const fn of retire?s.retireHooks:s.spawnHooks)fn(pass,1);});
    const raw=(await readScene(s,['greenResponse'])).greenResponse[retire?src:dst];
    return [raw,decodeGreenResponse(raw)];
  }
  const parent=cases.faint.id;
  const clone=await birth(parent,slot,0);
  // Mutation keys 106, 107 and 64 change only the switch, sign or gain
  // respectively among the three green response loci.
  const off=await birth(parent,slot,106);
  const on=await birth(slot,slot+1,106);
  const away=await birth(parent,slot,107);
  const grandchild=await birth(slot,slot+1,0);
  const gain=await birth(parent,slot,64);
  const retired=await birth(slot,0,0,true);
  const error=await device.popErrorScope();
  food.destroy();contacts.destroy();s.destroy();
  if(error)throw Error(error.message);
  return {forward,reverse,diagonal,land,flat,full,hungry,eaten,clone,off,on,away,grandchild,gain,retired};
}

test('Powered fangs inherit a signed green response, steering real strokes across seams', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with hardware WebGPU',
},async t=>{
  const host=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',
    controller:'genetic',dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:gradients});
  t.after(()=>host.dispose());
  const r=await host.intervene(),a=r.forward,b=r.reverse;
  const log=JSON.stringify(r);
  for(const k of ['up','jet']){
    assert.ok(a[k].travel>1 && b[k].travel< -1 && a[k].cost>0,log);
  }
  assert.ok(a.down.travel< -1 && b.down.travel>1 && a.down.cost>0,log);
  assert.ok(r.land.travel>1 && r.land.cost>0,log);
  assert.ok(Math.abs(a.noMotor.travel)<.001 && a.noMotor.cost===0,log);
  for(const k of ['off','thorn','empty','withdrawn','folded','noFang']){
    assert.deepEqual(a[k].cue,[0,0,1],k);
    assert.ok(Math.abs(a[k].travel)<.001,k);
  }
  assert.deepEqual(a.faint.cue,[.25,0,.75]);
  assert.ok(r.diagonal.slice(0,2).every(x=>Math.abs(x-Math.SQRT1_2)<.001),log);
  assert.deepEqual(r.flat.up.cue,[0,0,1]);
  assert.deepEqual(r.full.up.cue,[0,0,1]);
  assert.equal(r.full.up.cost,0);
  assert.ok(r.full.down.travel< -1);
  assert.deepEqual(r.hungry.cue,a.up.cue);
  assert.deepEqual(r.eaten.cue,[0,0,1]);
  assert.ok(r.flat.conflict.cue[0]<-.95 && a.conflict.cue[0]<-.25 && a.conflict.cue[0]>-.4,log);
  assert.deepEqual(r.clone,[2.25,.25]);
  assert.deepEqual(r.off,[1,0]);
  assert.ok(Math.abs(r.on[1])>.24);
  assert.deepEqual(r.away,[-2.25,-.25]);
  assert.deepEqual(r.grandchild,r.away);
  assert.ok(r.gain[1]>.25);
  assert.deepEqual(r.retired,[0,0]);
});

// An emitting plant is the sole source of green. Keep the current constant
// and let it carry dye, with body entrainment and direct prey pursuit off.
// Release four identical hunters beyond the usual 96-unit prey range.
async function plume(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {DIGESTER}=await import('./observatory/gpuDigestion.mjs');
  const {setupLifecycle}=await import('./observatory/gpuLifecycle.mjs');
  const {createGpuFood}=await import('./observatory/gpuFood.mjs');
  const {createGpuContacts}=await import('./observatory/gpuContacts.mjs');
  const {createGpuElastic}=await import('./observatory/gpuElastic.mjs');
  const {createGpuMotion}=await import('./observatory/gpuMotion.mjs');
  const {createGpuPursuit}=await import('./observatory/gpuPursuit.mjs');
  const {createGpuLife}=await import('./observatory/gpuLife.mjs');
  const {createGpuWater}=await import('./observatory/gpuWater.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {width,height,fluid}=world;
  const n=fluid.size,x=(n/2+.5)*width/n;
  const population=[],trials=[3,1,-3,3];
  function add(massPoints) {
    const springs=massPoints.slice(1).map((p2,j)=>({p1:massPoints[j],p2,
      restLength:Math.abs(p2.pos.x-massPoints[j].pos.x),flex:.5,conductivity:.3,
      girth:.4,stiffness:120,dampingFactor:1}));
    const mean=k=>massPoints.reduce((sum,p)=>sum+p.pos[k],0)/massPoints.length;
    population.push({id:population.length,massPoints,currentMaxEnergy:100*massPoints.length,
      surfaceGenes:world.population[0].surfaceGenes,springs,
      motionGene:{...world.population[0].motionGene,foodSense:false,spacingSense:false,
        sunSense:false,landSense:false,waterSense:false,drive:.5,pulse:0,depthDrive:.5,
        jetOffset:.5,preySense:false},
      waterCoupling:0,fluidEntrainment:0,fluidCurrentStrength:0,
      getAveragePosition:()=>({x:mean('x'),y:mean('y')}),_computeEffectiveActuationInterval:()=>1});
  }
  for(let j=0;j<trials.length;j++){
    const y=(Math.floor((j+.5)*n/4)+.5)*height/n;
    const point=(x,nodeType)=>({pos:{x,y},prevPos:{x,y},mass:1,radius:5,nodeType,localReserve:80});
    add([0,11,22].map(d=>({...point(x-d,N.PHOTOSYNTHETIC),greenEmission:j!==3})));
    add([{...point(x+120,N.PREDATOR),predatorRadiusGene:7},point(x+130,N.SWIMMER),point(x+140,DIGESTER)]);
  }
  fluid.Vx.fill(.022);fluid.Vy.fill(0);fluid.land.fill(0);
  world.state.lightField.fill(1);world.state.nutrientField.fill(1);world.state.depthField.fill(.1);
  const s=createScene({...world,population,rocks:[],controls:{...world.controls,food:0},
    state:{...world.state,particles:[]}},{dynamic:true,expansion:2,auditFangs:true});
  const {device}=s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  await createGpuWater(s);
  const contacts=await createGpuContacts(s),food=await createGpuFood(s);
  const motion=await createGpuMotion(s),elastic=await createGpuElastic(s),life=await createGpuLife(s);
  const pursuit=await createGpuPursuit(s,contacts);
  // Advance the ordinary transport clock without injecting other currents.
  const march=await s.kernel('Constant current',`
@group(0) @binding(0) var<storage,read_write> clock:array<u32>;
@compute @workgroup_size(1) fn main(){clock[0]+=1u;}`,[s.clock]);
  let tick=0;
  function advance(until,released) {
    while(tick<until){
      const cmd=device.createCommandEncoder(),pass=cmd.beginComputePass();
      for(let j=0;j<32 && tick<until;j++){
        march(pass,1);
        if(released){
          contacts.buildGrid(pass);food.encode(pass);pursuit.encode(pass);
          motion.encode(pass);elastic.encode(pass);contacts.encode(pass);
        }
        life.encode(pass,++tick);
      }
      pass.end();device.queue.submit([cmd.finish()]);
    }
  }
  const {live}=await readScene(s,['live']);
  advance(480,false);
  const fangs=trials.map((response,j)=>{
    const hunter=population[2*j+1],i=s.index.get(hunter.massPoints[0]);
    device.queue.writeBuffer(s.greenResponse,hunter.id*4,Float32Array.of(response));
    device.queue.writeBuffer(s.live,i*16,live.slice(i*4,(i+hunter.massPoints.length)*4));
    return i;
  });
  advance(480+300,true);
  const {positions}=await readScene(s,['positions']);
  advance(480+450,true);
  const {audit}=await readScene({device,audit:s.fangView.audit},['audit']);
  const error=await device.popErrorScope();
  food.destroy();contacts.destroy();s.destroy();
  if(error)throw Error(error.message);
  return fangs.map((i,j)=>({approach:x+120-positions[4*i],meals:audit[8*(2*j+1)+4],
    digested:audit[8*(2*j+1)]}));
}

test('A real chloroplast plume guides a swimmer to a fang meal without direct pursuit', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Requires Chrome with hardware WebGPU',
},async t=>{
  const host=await startChrome({seed:1467904446,scale:4,habitat:'tidelands',
    controller:'genetic',dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:plume});
  t.after(()=>host.dispose());
  const result=await host.intervene(),log=JSON.stringify(result);
  const [follow,off,away,noEmission]=result;
  assert.ok(follow.approach>25 && follow.meals>0 && follow.digested>0,log);
  assert.ok(away.approach< -5 && away.meals===0,log);
  for(const c of [off,noEmission])assert.ok(Math.abs(c.approach)<.01 && c.meals===0,log);
});
