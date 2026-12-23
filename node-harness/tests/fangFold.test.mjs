import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { moveFang } from '../../sim-server/public/full-sim/js/classes/fangControl.mjs';
import { localFangTarget } from '../../sim-server/public/full-sim/js/classes/localMotor.mjs';
import { foldSignal } from '../../sim-server/public/full-sim/js/engine/fangFold.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { linkRadius } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';

const config={WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,PREDATOR_RADIUS_GENE_MAX:10,
  ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0,EVOLUTION_RULES:191};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b);
const cell=(x,y=40)=>({pos:{x,y},prevPos:{x,y},radius:1,nodeType:N.EATER,
  invMass:1,localReserve:20,linkCount:1});
function fixture(x=80) {
  const fang=Object.assign(cell(x),{nodeType:N.PREDATOR,radius:2,predatorRadiusGene:5,fangExtension:0});
  const base=cell(x-4), folded=cell(x+4.2);
  const body={id:1,massPoints:[fang,base,folded],springs:[{p1:fang,p2:base,stiffness:160}],
    creatureEnergy:60,currentMaxEnergy:60,energyGainedFromPredation:0,energyCostFromPredatorNodes:0,
    surfaceGenes:{hardness:.5,toxin:0},_resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
  return {body,fang,base,folded,signal:()=>foldSignal(body,fang,config)};
}

test('closed and open fangs sense the same fold without changing the animal or sampling its surroundings',()=>{
  for(const x of [80,599,-1]) {
    const {body,fang,folded,signal}=fixture(x);
    Object.defineProperty(body,'spatialGrid',{get:()=>assert.fail('queried environment')});
    for(const extension of [0,.15,1]) {
      fang.fangExtension=extension;
      const before=JSON.stringify(body);
      // Surface at 3.2, halfway between the rim (2) and full reach (4.4).
      close(signal(),.5);
      assert.equal(JSON.stringify(body),before);
    }
    folded.pos.x=x+3;
    close(signal(),1);
    folded.pos.x=x+5.41;
    close(signal(),0);
    folded.pos.x=x+3.6;
    body.massPoints.push(cell(x+5));
    close(signal(),.75);
    body.massPoints.reverse();
    close(signal(),.75);
    folded.detached=true;
    close(signal(),1/6);
  }
});

test('orientation, tip width and attached supports govern whether an obstacle is in the path',()=>{
  const {fang,body,folded,signal}=fixture();
  fang.fangAngle=Math.PI/2;
  close(signal(),0);
  folded.pos={x:80,y:44.2};
  close(signal(),.5);
  folded.pos.x=81.7;
  fang.predatorRadiusGene=1;
  close(signal(),0);
  fang.predatorRadiusGene=10;
  assert.ok(signal()>0);
  body.springs.push({p1:fang,p2:cell(84)});
  close(signal(),0);
  body.springs[1].detached=true;
  assert.ok(signal()>0);
  fang.thorn=true;
  close(signal(),0);
  fang.thorn=false;
  body.springs[0].detached=true;
  close(signal(),0);
});

test('a span can cross the stroke even when both ends lie outside reach',()=>{
  const {body,signal}=fixture(599);
  const a=cell(602.2,32), b=cell(602.2,48);
  body.massPoints.splice(2,1,a,b);
  close(signal(),0);
  const edge={p1:a,p2:b,girth:.5};
  body.springs.push(edge);
  close(signal(),.5+linkRadius(edge)/2.4);
  edge.detached=true;
  close(signal(),0);
  body.filterWeb={a:2,b:3,integrity:1,bow:0};
  close(signal(),.5);
  body.filterWeb.integrity=0;
  close(signal(),0);
  edge.detached=false;
  a.pos.x=b.pos.x=599.3;
  close(signal(),1);
});

test('only strokes reaching past the measured clearance produce a real self-strike',()=>{
  for(const extension of [.49,.75]) {
    const {body,fang,folded,signal}=fixture();
    fang.fangExtension=extension;
    fang.prevPos.x-=.2;
    const clearance=1-signal(),hits=[];
    new FangPass().finish([body],config,{surfaceTick:19,observeSelfStrike:(...hit)=>hits.push(hit)});
    assert.equal(hits.length,Number(extension>clearance));
    assert.equal(!!folded.selfWound,extension>clearance);
    assert.equal(body.energyGainedFromPredation,0);
  }
});

test('reversing only the fold response changes the physical wound, and silencing it restores the unmodified stroke',()=>{
  for (const [gain,muted,expected] of [[-.75,false,.390625],[.75,false,.859375],[0,false,.625],[-.75,true,.625]]) {
    const {body,fang,folded}=fixture();
    body.surfaceGenes.retraction=.5;
    const grid=body.spatialGrid={surfaceTick:19,omitFoldSense:muted};
    fang.foldGain=gain;
    fang.currentExertionLevel=localFangTarget(body,fang,config,.125);
    close(moveFang(fang,1,.2,1),.2*expected);
    close(fang.fangExtension,expected);
    fang.prevPos.x-=.2;
    new FangPass().finish([body],config,grid);
    assert.equal(!!folded.selfWound,expected>.5);
  }
});

test('folding a limb past an idle fang cannot initiate a stroke even at full positive gain',()=>{
  const {body,fang,folded}=fixture();
  body.surfaceGenes.retraction=.75;
  fang.foldGain=1;
  folded.pos.x=83;
  body.spatialGrid={surfaceTick:12};
  close(localFangTarget(body,fang,config,0),0);
  close(localFangTarget(body,fang,config,.25),.5);
  body.spatialGrid.additiveFold=true;
  close(localFangTarget(body,fang,config,0),1);
});
