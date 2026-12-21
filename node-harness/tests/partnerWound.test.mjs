import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { CAPACITY, emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';

const cfg={EVOLUTION_RULES:158,WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,
  PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b);

function encounter({thorn=false,room=60,stock=20,held=0,shell=0,speed=.2,self=false,observe=true}={}){
  const cell=(x,radius)=>({pos:{x,y:80},prevPos:{x,y:80},nodeType:N.EATER,
    radius,linkCount:1,invMass:1,localReserve:20});
  const animal=(id,...massPoints)=>({id,massPoints,springs:[],creatureEnergy:20*massPoints.length,
    currentMaxEnergy:20*massPoints.length,energyCostFromBaseNodes:0,energyGainedFromPredation:0,
    surfaceGenes:{hardness:1,toxin:0,resistance:0,packing:1},provisions:emptyProvisions(),
    _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n});
  const point=cell(70,2),base=cell(66,2),target=cell(74,1);
  Object.assign(point,{nodeType:N.PREDATOR,predatorRadiusGene:5,fangAngle:0,thorn});
  point.prevPos.x-=speed;
  target.shell=shell;
  const a=animal(1,point,base),b=animal(2,target);
  a.springs.push({p1:point,p2:base,stiffness:160});
  a.currentMaxEnergy+=room;
  a.provisions.held=held;
  b.creatureEnergy=target.localReserve=stock;
  if(self){
    a.massPoints.push(target);
    a.creatureEnergy+=stock;
    a.currentMaxEnergy+=stock;
  }
  const receipts=[],grid={surfaceTick:11};
  if(observe)grid.observePartnerWound=(attacker,victim,fang,cell,removed,credited,spine)=>{
    assert.equal(attacker,a);assert.equal(victim,b);
    assert.equal(fang,point);assert.equal(cell,target);
    receipts.push({removed,credited,spine});
  };
  new FangPass().finish(self?[a]:[a,b],cfg,grid);
  return {a,b,point,target,receipts};
}

test('a partner bite reports liquid income after storage and the actual withdrawal',()=>{
  for(const options of [{},{room:.25},{room:.25,held:CAPACITY-.01},{stock:.1}]){
    const {a,b,receipts}=encounter(options);
    assert.equal(receipts.length,1);
    const [{removed,credited,spine}]=receipts;
    assert.equal(spine,false);
    assert.ok(removed>0);
    near(removed,(options.stock??20)-b.creatureEnergy);
    near(credited,a.creatureEnergy-40);
    near(removed,a.energyGainedFromPredation);
    near(removed-credited,Math.min(.25*removed,CAPACITY-(options.held??0)));
    near(removed-credited,a.provisions.prey);
    near(a.massPoints.reduce((sum,p)=>sum+p.localReserve,0),a.creatureEnergy);
    if(options.room)near(removed,options.room);
    if(options.stock)assert.ok(removed<=options.stock);
  }
});

test('a full animal can puncture with a thorn but gets no liquid or provisions',()=>{
  const {a,b,receipts}=encounter({thorn:true,room:0});
  assert.equal(receipts.length,1);
  assert.ok(receipts[0].removed>0);
  near(receipts[0].removed,20-b.creatureEnergy);
  assert.equal(receipts[0].spine,true);assert.equal(receipts[0].credited,0);
  assert.equal(a.creatureEnergy,40);assert.equal(a.provisions.held,0);
});

test('self wounds, wear without penetration and a full stomach give no partner receipt',()=>{
  for(const thorn of [false,true]){
    const self=encounter({self:true,thorn});
    assert.ok(self.target.selfWound>0);assert.deepEqual(self.receipts,[]);
    const blocked=encounter({speed:.025,shell:1,thorn});
    assert.ok(blocked.target.shell<1 && blocked.target.shell>0);
    assert.deepEqual(blocked.receipts,[]);
  }
  assert.deepEqual(encounter({room:0}).receipts,[]);
});

test('listening to successful hits changes neither the animals nor their energy ledgers',()=>{
  for(const thorn of [false,true]){
    const bodies=observe=>{
      const {a,b}=encounter({thorn,observe});
      return JSON.stringify([a,b]);
    };
    assert.equal(bodies(false),bodies(true));
  }
});
