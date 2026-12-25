import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { activateMuscles, debitMuscleWork } from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { articulate, socketTouch, tactileExcitation } from '../../sim-server/public/full-sim/js/classes/jawDrive.mjs';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { seedMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';

const dt=1/60;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);

test('touch travels one joint, can relax or tighten and does not accumulate on a held command',()=>{
  const p={touchGain:1,reefContact:{gripped:true}}, q={touchGain:-1}, r={};
  const s={p1:p,p2:q}, body={springs:[s,{p1:q,p2:r}]};
  close(socketTouch(body,p),.5);
  close(socketTouch(body,q),.375);
  close(socketTouch(body,r),0);
  close(tactileExcitation(s,.75),1);
  close(tactileExcitation(s,.2),.7);
  q.reefContact={gripped:true};
  close(tactileExcitation(s,.2),.2);
  p.reefContact=null;
  close(tactileExcitation(s,.2),0);
  s.detached=true;
  close(socketTouch(body,p),0);
});

test('the linkage can swing either way and consumes a bounded local budget for actual travel',()=>{
  for(const sign of [-1,1]){
    const p={fangSwing:sign,fangReach:2,currentExertionLevel:1,touchTurn:-sign};
    const body={springs:[]};
    const step=(budget,power=1)=>articulate(body,p,true,power,dt,1,budget);
    close(step(.01),.01);
    close(p.fangBend,sign*.01*1.2/4.4);
    const before=p.fangBend;
    close(step(1,0),0);
    close(step(0),0);
    close(p.fangBend,before);
    for(let i=0;i<30;i++)step(1);
    close(p.fangBend,sign);
    close(step(1),0);
    p.reefContact={gripped:true};
    for(let i=0;i<20;i++)step(1);
    close(p.fangBend,sign*.5);
    p.currentExertionLevel=0;
    close(step(.2),.2);
    close(p.fangExtension,1-.2*1.2/3.4);
    close(p.fangBend,sign*.5);
    for(let i=0;i<18;i++)step(1);
    close(p.fangBend,-sign*1.2);
  }
});

// A fixed support isolates the moving arm. No fluid, prey thrust, adhesion
// on the tooth, external force or repositioning after the two cells meet.
// Only the spring and the ordinary animal clasp can draw the victim closer.
function pullTrial(gain, latch, excitation=0, draw, omit=false) {
  const cfg={EVOLUTION_RULES:config.EVOLUTION_RULES, WORLD_WIDTH:100,WORLD_HEIGHT:100,GRID_CELL_SIZE:10,
    PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:0,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:2};
  function cell(x,y,mass=1,radius=1){
    return Object.assign(new MassPoint(x,y,mass,radius),{localReserve:20,senescenceScale:1,
      policyOrigin:'p'+x,linkCount:1,reefGripOnly:true});
  }
  function animal(id,points,springs){
    return {id,massPoints:points,springs,creatureEnergy:20*points.length,currentMaxEnergy:160,
      energyGainedFromPredation:0,energyCostFromPredatorNodes:0,surfaceGenes:{hardness:.25},
      _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
  }
  const root=cell(17,40,0), fang=cell(20,40,0), hand=cell(22.1,41.32,1,.8), target=cell(23.35,40);
  Object.assign(fang,{nodeType:N.PREDATOR,predatorRadiusGene:5});
  Object.assign(hand,{touchGain:gain,canBeGrabber:true,isGrabbing:latch,adhesion:1});
  const base=cell(17,43,0);
  const muscle=Object.assign(new Spring(base,hand,200,24),{excitation,activation:0,contractility:.3});
  const a=animal(1,[root,fang,hand,base],[new Spring(root,base,220,24),new Spring(root,fang,220,24),muscle]), b=animal(2,[target],[]);
  a.motionGene={};
  a.muscles=[muscle];
  const grips=new ClaspPass(), teeth=new FangPass(), grid=a.spatialGrid={surfaceTick:0};
  let commands=0;
  if (draw !== undefined) {
    // Isolate the grip reflex from rhythmic contraction and tooth steering.
    a.motionGene={...seedMotion(...Array(10).fill(()=>.5)),pulse:0,gripDraw:draw};
    a.absoluteAgeTicks=0;
    a.numPredatorNodes=1;
    a._shouldEvaluatePointActuation=(p,channel)=>channel==='edge';
    grid.omitGripDraw=body=>body===a && omit;
    grid.observeGripDraw=(body,other,f,s,change)=>{
      assert.ok(body===a && other===b && f===fang && s===muscle);
      assert.ok(change>0 && change<=1);
      commands++;
    };
  }
  const gap=()=>target.pos.sub(fang.pos).mag();
  const before=gap();
  grips.consider(a,hand,b,target);
  grips.finish({spatialGrid:grid},cfg,dt);
  assert.equal(grips.links.length,+latch);
  let nearest=before;
  for(let i=0;i<30&&!a.energyGainedFromPredation;i++){
    grid.surfaceTick++;
    if (draw !== undefined) applyGeneticMotion(a,dt);
    a.creatureEnergy-=activateMuscles(a,dt)*dt;
    muscle.applyForce(60);
    hand.update(dt);
    target.update(dt);
    debitMuscleWork(a);
    nearest=Math.min(nearest,gap());
    teeth.finish([a,b],cfg,grid);
    grips.finish({spatialGrid:grid},cfg,dt);
  }
  close(a.energyGainedFromPredation,20-b.creatureEnergy);
  const work=a.energyCostFromMuscleWork+a.energyCostFromMuscleTension;
  close(a.creatureEnergy+b.creatureEnergy+work+a.energyCostFromPredatorNodes,100);
  return {before,nearest,work,paid:a.energyGainedFromPredation,age:grips.rows[0]?.age,commands};
}

test('a muscle can pull a held cell into an otherwise stationary fang',t=>{
  const saved={EVOLUTION_RULES:config.EVOLUTION_RULES,CONTRACTILE_SPRINGS:config.CONTRACTILE_SPRINGS};
  t.after(()=>Object.assign(config,saved));
  Object.assign(config,{EVOLUTION_RULES:200,CONTRACTILE_SPRINGS:true});
  const pull=pullTrial(1,true), slack=pullTrial(0,true), open=pullTrial(0,false,.5);
  assert.ok(pull.before>3.2 && pull.nearest<3.2 && pull.work>0 && pull.paid>0 && pull.age>1,JSON.stringify(pull));
  assert.ok(open.work>0 && !slack.work);
  for(const control of [open,slack]){
    close(control.nearest,pull.before);
    close(control.paid,0);
  }
});

test('signed draw closes a paid jaw through an actual grip with no background contraction',t=>{
  const saved={EVOLUTION_RULES:config.EVOLUTION_RULES,CONTRACTILE_SPRINGS:config.CONTRACTILE_SPRINGS};
  t.after(()=>Object.assign(config,saved));
  Object.assign(config,{EVOLUTION_RULES:219,CONTRACTILE_SPRINGS:true});
  const draw=pullTrial(0,true,0,1);
  assert.ok(draw.commands>0 && draw.nearest<3.2 && draw.work>0 && draw.paid>0 && draw.age>1,JSON.stringify(draw));
  for (const control of [pullTrial(0,false,0,1),pullTrial(0,true,0,1,true),pullTrial(0,true,0,.5),pullTrial(0,true,0,0)]) {
    close(control.commands,0);
    close(control.work,0);
    close(control.nearest,draw.before);
    close(control.paid,0);
  }
});
