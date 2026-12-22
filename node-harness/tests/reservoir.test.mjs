import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { sampleChemistry, seedChemistry, tissueActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { RESERVOIR_RULES, WETTING_RULES, reservoirCapacity, reserveDye, ruptureDye, validReservoir } from '../../sim-server/public/full-sim/js/engine/reservoir.mjs';
import { FlowInputs } from '../../sim-server/public/observatory/flow.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const near = (a,b,epsilon=1e-9) => assert.ok(Math.abs(a-b)<epsilon,a+' != '+b);
const water = (rate=.05) => new FluidField(8,0,0,DT,2,2,{...config, EVOLUTION_RULES:RESERVOIR_RULES, DYE_PULL_RATE:rate});
const make = (emitterStrength=1.3,radius=2) => {
  const point = { nodeType:N.EMITTER, dyeColor:[0,255,255], ageTicks:10, radius, pos:{x:1,y:1} };
  return { body:{id:1,emitterStrength,massPoints:[point]}, point };
};
const strike = { nx:1, ny:0, width:1, cutWork:.001 };
function charge(body,p) {
  let emitted = 0;
  for (let i=0;i<100;i++) emitted += reserveDye(body,p,50);
  near(emitted + p.dyeStock,5000);
  near(p.dyeStock,reservoirCapacity(body,p));
  return p.dyeStock;
}

test('a storage allele diverts actual output only until full, a narrow or inactive duct adds nothing',()=>{
  const {body,point} = make();
  const direct = make(.2);
  assert.equal(reserveDye(direct.body,direct.point,50),50);
  assert.equal(direct.point.dyeStock,undefined);
  assert.equal(reserveDye(body,point,0),0);
  assert.equal(point.dyeStock,undefined);
  assert.equal(reserveDye(body,point,50),25);
  assert.equal(point.dyeStock,25);
  const larger = make(2,3);
  assert.ok(reserveDye(larger.body,larger.point,50)<25);
  assert.ok(reservoirCapacity(larger.body,larger.point) > reservoirCapacity(body,point));
  const other = make().point;
  charge(body,other);
  assert.equal(reserveDye(body,other,50),50);
  assert.equal(point.dyeStock,25);
  assert.ok(validReservoir(body,point,171));
  assert.ok(!validReservoir(body,point,170));
  assert.ok(!validReservoir({...body,id:-1},point,171));
  for (const fault of [{dyeStock:-1},{dyeStock:Infinity},{dyeRepair:-1},{dyeRepair:NaN},
      {dyeBlend:[1,2,-1]},{dyeBlend:undefined},{dyeBlend:[2,3]},{dyeBlend:point.dyeColor},
      {dyeRepair:500},{nodeType:N.EYE},{ageTicks:0},{dyeStock:undefined,dyeRepair:2}])
    assert.ok(!validReservoir(body,{...point,...fault},171));
});

test('a changing output mixes only the paid secretion in the gland and cannot recolor it on demand',()=>{
  const {body,point} = make(), f = water();
  reserveDye(body,point,40);
  const blend = point.dyeBlend;
  point.dyeColor.splice(0,3,255,0,0);
  assert.deepEqual(blend,[0,255,255]);
  reserveDye(body,point,120);
  assert.deepEqual(blend,[191.25,63.75,63.75]);
  point.dyeColor.splice(0,3,0,255,0);
  const paid = ruptureDye({}, {},body,point,{...strike,cutWork:2},f);
  near(paid,80);
  const i = f.IX(7,0);
  near(f.densityR[i],.08*191.25,1e-5);
  near(f.densityG[i],.08*63.75,1e-5);
  near(f.densityB[i],f.densityG[i]);
  reserveDye(body,point,80);
  near(point.dyeStock,20);
  assert.deepEqual(point.dyeBlend,[0,255,0]);
});

test('a sealed hit cannot spill, two cuts cannot spend one stock twice, and only paid secretion repairs a breach',()=>{
  const {body,point} = make(), f = water();
  const full = charge(body,point);
  const burst = load=>ruptureDye({}, {}, body,point,load,f);
  assert.equal(burst({...strike,cutWork:0}),0);
  assert.equal(point.dyeStock,full);
  const first = burst(strike);
  near(first,full*(1-Math.exp(-1)));
  const second = burst(strike);
  near(first+second,full*(1-Math.exp(-2)));
  const last = burst({...strike,cutWork:2});
  near(first+second+last,full);
  assert.equal(burst(strike),0);
  assert.equal(point.dyeStock,0);
  assert.ok(validReservoir(body,point,171));
  const repair = point.dyeRepair;
  for (let i=0;i<120;i++) reserveDye(body,point,0);
  assert.equal(point.dyeRepair,repair);
  assert.equal(reserveDye(body,point,repair/2),0);
  assert.equal(point.dyeStock,0);
  near(reserveDye(body,point,repair/2+20),10);
  near(point.dyeStock,10);
  near(point.dyeRepair,0);
});

test('a cut at the seam releases cyan on the wounded face, affecting either animal by water exposure alone',()=>{
  for (const omit of [false,true]) {
    const f = water(), {body,point} = make();
    const fang = {nodeType:N.PREDATOR,pos:{x:15,y:1}};
    const victimFang = {nodeType:N.PREDATOR,pos:{x:-1,y:1}};
    const out = {nodeType:N.PREDATOR,pos:{x:1,y:1}};
    const attacker = {massPoints:[fang,out],chemistry:seedChemistry(()=>0)};
    body.massPoints.push(victimFang);
    body.chemistry = seedChemistry(()=>0);
    const full = charge(body,point);
    const seen = [];
    const dose = ruptureDye(attacker,fang,body,point,strike,f,{
      omitDyeBurst:()=>omit,observeDyeBurst:(a,p,b,q,...args)=>seen.push(args),
    });
    assert.deepEqual(seen,[[dose,-1,0,!omit]]);
    near(full-dose,point.dyeStock);
    near(point.dyeRepair,dose/2);
    const i = f.IX(7,0);
    assert.equal(f.densityR[i],0);
    near(f.densityG[i],omit?0:dose*255*.05/50,1e-5);
    assert.equal(f.densityB[i],f.densityG[i]);
    assert.equal(fang.dyeLoad,undefined);
    for (let k=0;k<90;k++) {sampleChemistry(attacker,f,DT);sampleChemistry(body,f,DT);}
    assert.equal(tissueActivity(fang),omit?1:0);
    assert.equal(tissueActivity(victimFang),tissueActivity(fang));
    assert.equal(tissueActivity(out),1);
  }
});

test('the CPU water and GPU deposit buffer agree at high pull rates and keep any undelivered inventory',()=>{
  for (const rate of [.05,.4]) {
    const f = water(rate), {body,point} = make(3,12);
    const full = charge(body,point);
    const gpu = new FlowInputs(64);
    const deposit = f.addDensity.bind(f);
    f.addDensity = (x,y,r,g,b,strength)=>{
      const alpha = strength/50*rate;
      assert.ok(alpha>0 && alpha<1);
      gpu.dye(f.IX(x,y),r,g,b,alpha);
      deposit(x,y,r,g,b,strength);
    };
    const released = ruptureDye({}, {},body,point,{...strike,cutWork:2},f);
    near(point.dyeStock+released,full);
    assert.equal(point.dyeStock > 0, rate>.05);
    assert.equal(gpu.count,1);
    const index = gpu.data[0];
    assert.deepEqual([f.densityR[index],f.densityG[index],f.densityB[index]],Array.from(gpu.data.slice(4,7)));
  }
});

async function basin(t) {
  const w = await createBasin({seed:11,scale:1,habitat:'archipelago',rules:RESERVOIR_RULES,gpu:false});
  t.after(()=>w.dispose());
  return w;
}

test('the frame donor passes emitter strength through pollen, never a living secretion or wound',async t=>{
  const w = await basin(t), mother = w.population[2];
  const original = config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(()=>{config.GLOBAL_MUTATION_RATE_MODIFIER=original;});
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  mother.emitterStrength = 1.7;
  const donor = withRandomSource(mulberry32(87),()=>new SoftBody(w.state.nextSoftBodyId++,300,300,mother));
  assert.equal(donor.emitterStrength,mother.emitterStrength);
  donor.observation = structuredClone(mother.observation);
  donor.emitterStrength = .85;
  for (const b of [mother,donor]) {
    b.ticksSinceBirth = Math.ceil(.65*b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.dispersalGenes = {...mother.dispersalGenes,allocation:Number(b===donor),affinity:.4,tolerance:.2};
    b.massPoints[1].dyeStock = 300;
    b.massPoints[1].dyeRepair = 6;
    b.massPoints[1].dyeBlend = [0,255,255];
  }
  const state = {...w.state,softBodyPopulation:[donor,mother]};
  const draws = [0,.2,.2,.3,.1,.2,.5], random = mulberry32(412);
  const sys = createDispersal({state,config,rng:()=>draws.length?draws.shift():random()});
  sys.step(DT,1);
  const [pollen] = sys.motes;
  assert.equal(pollen.kind,'pollen');
  const genome = decodeGamete(encodeGamete(pollen.donor),RESERVOIR_RULES).genome;
  assert.equal(genome.emitterStrength,.85);
  assert.ok(genome.blueprintPoints.every(p=>p.dyeStock===undefined && p.dyeRepair===undefined && p.dyeBlend===undefined));
  state.softBodyPopulation.shift();
  Object.assign(pollen,{...mother.massPoints[0].pos,vx:0,vy:0});
  draws.push(.75,...Array(12).fill(.5));
  sys.step(DT,1);
  const child = sys.motes[0].embryo;
  assert.equal(child.alleleSource.frame,donor.id);
  assert.equal(child.emitterStrength,.85);
  assert.ok(child.massPoints.every(p=>p.dyeStock===undefined && p.dyeRepair===undefined && p.dyeBlend===undefined));
});

test('postnatal emitters start empty and use the same body allele at their own growing size',async t=>{
  const w = await basin(t), b = w.population[1];
  b.emitterStrength = .8;
  for (const p of b.massPoints) p.dyeStock = 120;
  Object.assign(b.growthGenome,{
    growthStages:[],growthProgram:[{op:'GROW'}],growthChancePerTick:1,
    growthPlan:{symmetryMode:'bilateral',symmetryCoupling:1,appendageBias:1,
      branchDepthCap:3,bend:0,extension:1,taper:.94,continuation:1},
    nodesPerGrowthWeights:[{count:3,weight:1}],
    distanceRangeWeights:[{min:6,max:9,key:'near',weight:1}],
    edgeTypeWeights:[{weight:1,type:'soft'}],
    newNodeTypeWeights:[{nodeType:N.EMITTER,weight:1}],
  });
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  assert.ok(withRandomSource(mulberry32(14),()=>b._attemptGrowthStep(DT)));
  const {active,pending} = b.maturation;
  for (const {point:p} of [active,...pending]) {
    assert.equal(p.nodeType,N.EMITTER);
    assert.equal(p.dyeStock,undefined);
    assert.equal(p.dyeRepair,undefined);
  }
  const p = active.point;
  assert.ok(reservoirCapacity(b,p) < reservoirCapacity(b,{...p,radius:active.grownRadius}));
  near(reserveDye(b,p,30),20);
});

function puncture({rules=WETTING_RULES, shell=0, omitBurst=false, omitFilm=false,
    cyan=0, color=[0,255,255], before=0}={}) {
  const settings = {EVOLUTION_RULES:rules,WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,
    PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0};
  const point = (x,nodeType,radius=2)=>({nodeType,radius,pos:{x,y:40},prevPos:{x,y:40},invMass:1,localReserve:10});
  const makeBody = (id,...massPoints)=>({id,massPoints,springs:[],creatureEnergy:10*massPoints.length,
    currentMaxEnergy:10*massPoints.length,energyCostFromBaseNodes:0,_getNodeSenescenceScale:()=>1,
    surfaceGenes:{toxin:0,resistance:0,coat:0,bias:0,hardness:1}});
  const thorn = point(80,N.PREDATOR), base = point(75,N.EATER), gland = point(84,N.EMITTER,1);
  const a = makeBody(1,thorn,base), b = makeBody(2,gland);
  Object.assign(a,{chemistry:{Cyan:cyan},springs:[{p1:thorn,p2:base,stiffness:160}],
    _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:v=>v});
  Object.assign(thorn,{thorn:true,fangAngle:0,predatorRadiusGene:5,dyeLoad:before});
  Object.assign(gland,{shell,dyeColor:color});
  b.emitterStrength = 1.2;
  const initial = charge(b,gland), f = water();
  let film=0, waterDose=0, burst=0;
  const grid = {surfaceTick:1,omitDyeBurst:()=>omitBurst,omitDyeFilm:()=>omitFilm,
    observeDyeFilm:(attacker,fang,victim,p,released,wet,prior,after)=>{
      assert.equal(prior,before);
      assert.equal(after,thorn.dyeLoad);
      film+=wet;
    },
    observeDyeBurst:(attacker,fang,victim,p,released)=>{
      assert.equal(attacker,a);
      assert.equal(fang,thorn);
      assert.equal(victim,b);
      assert.equal(p,gland);
      burst+=released;
    }};
  const deposit=f.addDensity.bind(f);
  f.addDensity=(x,y,r,g,b,strength)=>{waterDose+=strength;deposit(x,y,r,g,b,strength);};
  function hit(target) {
    thorn.prevPos.x=thorn.pos.x-.1;
    new FangPass().finish([a,target],settings,grid,null,null,null,null,f);
    assert.equal(a.creatureEnergy,20);
    return 10-target.creatureEnergy;
  }
  const first=hit(b);
  near(initial-gland.dyeStock,burst);
  if (!omitBurst) near(burst,film+waterDose);
  // Repeat the same physical stroke into fresh tissue, away from the
  // discharged fluid. The weapon alone carries the previous exposure.
  grid.surfaceTick++;
  const second=hit(makeBody(3,point(84,N.EATER,1)));
  return {burst,film,waterDose,first,second,load:thorn.dyeLoad,stock:gland.dyeStock,
    debt:gland.dyeRepair,green:Math.max(...f.densityG)};
}

test('a thorn must breach the actual gland and earlier rules only expose the water',()=>{
  const dose=puncture({rules:RESERVOIR_RULES}), control=puncture({rules:RESERVOIR_RULES,omitBurst:true});
  assert.ok(dose.burst>0 && dose.green>0 && dose.first>0);
  assert.equal(dose.film,0);
  assert.equal(dose.load,0);
  assert.deepEqual(puncture({rules:WETTING_RULES-1}),dose);
  assert.deepEqual(control,{...dose,green:0,waterDose:0});
  const guarded=puncture({shell:1});
  assert.equal(guarded.burst,0);
  assert.equal(guarded.first,0);
  assert.equal(guarded.green,0);
  assert.equal(guarded.film,0);
});

test('a cyan film weakens the next puncture according to resistance, while blue clears a loaded tip',()=>{
  const normal=puncture(), half=puncture({cyan:.5}), full=puncture({cyan:1}), omit=puncture({omitFilm:true});
  assert.ok(normal.film>0 && normal.waterDose>0);
  for (const run of [half,full,omit]) {
    near(normal.film,run.film);
    near(normal.waterDose,run.waterDose);
    near(normal.first,run.first);
  }
  near(half.load,.25*normal.load);
  assert.equal(full.load,0);
  assert.deepEqual(full,omit);
  assert.ok(normal.second<half.second && half.second<full.second);
  assert.deepEqual(puncture({omitBurst:true}),{...normal,green:0,waterDose:0});
  const blue=puncture({color:[0,0,255],before:.5}), control=puncture({color:[0,0,255],before:.5,omitFilm:true});
  assert.ok(blue.load<control.load && blue.second>control.second);
  assert.equal(puncture({color:[0,255,0]}).load,0);
});

test('a small weapon can be fully coated on a self-strike, without exposing the next weapon',()=>{
  const {body,point}=make(), f=water();
  body.chemistry=seedChemistry(()=>0);
  const fang={nodeType:N.PREDATOR,radius:.5}, adjacent={...fang};
  body.massPoints.push(fang,adjacent);
  const full=charge(body,point);
  let wet;
  const grid={observeDyeFilm:(a,p,b,q,released,film)=>{wet=film;}};
  const burst=ruptureDye(body,fang,body,point,{...strike,width:.5,cutWork:2},f,grid,WETTING_RULES);
  near(burst,full);
  near(wet,50*fang.radius**2);
  near(f.densityB[f.IX(7,0)],(full-wet)*255*.05/50,1e-5);
  assert.equal(tissueActivity(fang),0);
  assert.equal(tissueActivity(adjacent),1);
});

test('live secretions and interrupted repair persist through saves without a new source of energy',async t=>{
  const start = async rules=>{
    const w = await createBasin({rules,seed:6,scale:1,habitat:'basin',gpu:false,controller:'adaptive'});
    t.after(()=>w.dispose());
    return w;
  };
  const w = await start(RESERVOIR_RULES);
  for (let i=0;i<6;i++) w.step();
  const body = w.population.find(b=>b.massPoints.some(p=>p.dyeStock>0));
  const p = body.massPoints.find(p=>p.dyeStock>0);
  assert.ok(body.energyCostFromEmitterNodes>0);
  assert.ok(ruptureDye(body,p,body,p,strike,w.fluid)>0);
  const read = (rules=RESERVOIR_RULES)=>decodeBody(encodeBody(body),w.state,rules);
  assert.throws(()=>read(RESERVOIR_RULES-1),/specimen/i);
  for (const [name,value] of [['dyeStock',-1],['dyeBlend',[-1,0,255]],['dyeBlend',undefined],['dyeRepair',1000],['dyeStock',3000],['nodeType',N.EYE]]) {
    const before = p[name];
    p[name]=value;
    assert.throws(()=>read(),/specimen/i);
    p[name]=before;
  }
  const before = body.emitterStrength;
  body.emitterStrength = 3.5;
  assert.throws(()=>read(),/specimen/i);
  body.emitterStrength = before;
  const clone = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>clone.dispose());
  await enableParallelWater(clone);
  assert.equal(await digest(clone),await digest(w));
  for(let i=0;i<15;i++){w.step();clone.step();}
  assert.equal(await digest(clone),await digest(w));
  const old = await start(RESERVOIR_RULES-1);
  for(let i=0;i<6;i++) old.step();
  assert.ok(old.population.every(b=>b.massPoints.every(p=>p.dyeStock===undefined && p.dyeRepair===undefined)));
});
