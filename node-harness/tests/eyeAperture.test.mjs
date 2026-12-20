import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../js/config.js';
import { NodeType as N, EyeTargetType as T } from '../../js/classes/constants.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { aimEyes, angularGain } from '../../sim-server/public/full-sim/js/classes/eyeAperture.mjs';
import { sightPosition } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { adaptPigment, receptorGain } from '../../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { inspectEyes, scanRays, visionPanel } from '../../sim-server/public/observatory/receptorView.mjs';
import { compareEye } from '../../scripts/audit-vision.mjs';

const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-10, actual+' vs '+expected);
const point = (x,y=72,nodeType=N.EYE) => ({ pos:{x,y}, nodeType, eyeTargetType:T.PARTICLE, radius:2 });
const food = (x,y=72) => ({pos:{x,y}, life:1});
function scene(t, x=72) {
  const settings = { WORLD_WIDTH:144, WORLD_HEIGHT:144, GRID_COLS:6, GRID_ROWS:6, GRID_CELL_SIZE:24,
    EVOLUTION_RULES:115, EYE_DETECTION_RADIUS:52, SENSORY_CONTROL:true, globalLightMultiplier:1 };
  const previous = Object.fromEntries(Object.keys(settings).map(k=>[k,config[k]]));
  Object.assign(config,settings);
  t.after(()=>Object.assign(config,previous));
  const grid = Array.from({length:36},()=>[]);
  const eye = point(x), support = point(x-5,72,N.EATER);
  const body = {id:7, spatialGrid:grid, massPoints:[support,eye], springs:[{p1:eye,p2:support}],
    surfaceGenes:{sensitivity:0,directionality:1}};
  const fluid = {scaleX:1,scaleY:1,IX:(i,j)=>(i+144)%144+144*((j+144)%144),
    densityR:[],densityG:[],densityB:[],reefs:{rocks:[]}};
  const light = new Float64Array(144**2).fill(.1);
  function index(particles) {
    rebuildSpatialGrid({spatialGrid:grid,softBodyPopulation:[],particles},config);
    grid.stationaryFoodCellSize = 24;
  }
  function scan() { SoftBody.prototype._updateEyeNodes.call(body,fluid,light,1/60); }
  return {body,grid,eye,support,fluid,light,index,scan};
}

test('the optical budget is rotation invariant, with no preferred direction at zero separation', () => {
  for (const strength of [0,.01,.2,.5,.85,1]) for (const turn of [0,.13,2,5]) {
    let sum=0;
    const x=strength*Math.cos(turn), y=strength*Math.sin(turn);
    for (let i=0;i<720;i++) {
      const a=2*Math.PI*i/720;
      const value=angularGain(x,y,13*Math.cos(a),13*Math.sin(a));
      assert.ok(value>=0 && Number.isFinite(value));
      sum+=value;
    }
    close(sum/720,1);
    close(angularGain(x,y,0,0),1);
    close(angularGain(x,y,x,y),angularGain(strength,0,1,0));
  }
  assert.equal(angularGain(1,0,-1,0),0);
  assert.ok(angularGain(1,0,1,0)>5);
});

test('live support geometry turns neighboring eyes outward and cancellation restores all-around sensitivity', () => {
  const a=point(138), b=point(146), c=point(110,72,N.EATER);
  const body={massPoints:[a,b,c],springs:[{p1:a,p2:b},{p1:c,p2:a}]};
  aimEyes(body,.7);
  close(a.eyeAxisX,0);
  close(b.eyeAxisX,.7);
  assert.equal(c.eyeAxisX,undefined);
  c.pos.y+=.001;
  aimEyes(body,.7);
  assert.ok(Math.hypot(a.eyeAxisX,a.eyeAxisY)<.0001);
  c.detached=true;
  aimEyes(body,.7);
  close(a.eyeAxisX,-.7);
  body.springs[0].detached=true;
  aimEyes(body,.7);
  close(angularGain(a.eyeAxisX,a.eyeAxisY,1,0),1);
  close(b.eyeAxisX,0);
});

test('a nearer particle behind the eye fails the short search and the far ray succeeds without double exposure', t=>{
  const {body,eye,index,scan,light,fluid,support} = scene(t);
  index([food(70),food(117)]);
  body.surfaceGenes.sensitivity=.25;
  eye.nearestTargetMagnitude=.1;
  light[fluid.IX(117,72)]=.004;
  scan();
  close(eye.nearestTargetMagnitude,45/52);
  close(eye.nearestTargetDirection,0);
  close(eye.eyeIrradiance,.004);
  close(eye.pigmentReady,adaptPigment(1,.1,receptorGain(.25),1/60));
  assert.ok(eye.eyeTransmission>.03);
  support.pos.x=74;
  scan();
  close(eye.nearestTargetMagnitude,2/52);
  close(eye.nearestTargetDirection,Math.PI);
  body.surfaceGenes.directionality=0;
  support.pos.x=66;
  scan();
  close(eye.nearestTargetMagnitude,2/52);
  close(eye.eyeAxisX,0);
});

test('a bleached eye still turns and recovers before it resumes searching', t=>{
  const {eye,grid,scan,light,fluid,support,index} = scene(t,141);
  index([food(3)]);
  light.fill(1);
  eye.pigmentReady=0;
  eye.seesTarget=true;
  eye.eyeTransmission=1;
  eye.eyeSeedCoat=.5;
  let searches=0;
  grid.seedSight=()=>{ searches++; };
  support.pos.x=144;
  scan();
  assert.equal(searches,0);
  close(eye.eyeAxisX,-1);
  close(eye.eyeScanX,141);
  close(eye.eyeTransmission,0);
  close(eye.eyeSeedCoat,-1);
  assert.equal(eye.seesTarget,false);
  support.pos.x=137;
  light[fluid.IX(141,72)]=0;
  scan(); scan();
  assert.equal(searches,0);
  scan();
  assert.equal(searches,1);
  close(eye.eyeAxisX,1);
  assert.equal(eye.seesTarget,true);
  close(eye.eyeTransmission,eye.pigmentReady);
});

test('body rays and competing seeds use their nearest periodic image and the recorded facing',t=>{
  const {eye,grid,scan,body,fluid,light} = scene(t,141);
  eye.eyeTargetType=T.FOREIGN_BODY_POINT;
  const ref={id:2};
  for(const x of [3,139]) grid[18+Math.floor(x/24)].push({type:'softbody_point',bodyRef:ref,pointRef:point(x)});
  scan();
  close(eye.nearestTargetDirection,0);
  close(eye.nearestTargetMagnitude,6/52);
  eye.eyeTargetType=T.PARTICLE;
  const motes=[139,5].map(x=>({kind:'seed',x,y:72,coat:x/144,get embryo(){throw Error('woke a seed');}}));
  const meals=seedMeals(motes,{},config);
  meals.reset(1/60,motes.length,10);
  motes.forEach((m,i)=>meals.index(i,m,m.x,m.y));
  grid.seedSight=meals.sight;
  scan();
  close(eye.eyeSeedCoat,5/144);
  close(eye.nearestTargetMagnitude,8/52);
  const seen=inspectEyes(body,115);
  eye.pos.x=133;
  eye.eyeAxisX=-1;
  const view={rules:115,width:144,height:144,living:new Map([[7,body]]),buffers:[],selectedId:7,development:{vision:seen}};
  const [ray]=scanRays(view,{x:0,y:72,z:3,w:500,h:500},body);
  close(ray.x,241);
  close(ray.x+ray.length,265);
  assert.equal(ray.axisX,1);
  const show=()=>visionPanel(body,seen,(name,value)=>name+' '+value,115,view);
  assert.match(show(),/Peak collection 5.09×/);
  assert.match(show(),/Seed at/);
  seen.eyes[0].axisX=1.1;
  assert.equal(show(),'');
});

test('a rejected rear ray and an opaque reef preserve the accepted ray, and dye attenuates before clipping',t=>{
  const {eye,light,fluid}=scene(t);
  Object.assign(eye,{eyeAxisX:1,eyeAxisY:0,pigmentReady:1});
  light.fill(.3);
  const forward={x:80,y:72};
  for(let x=72;x<80;x++) fluid.densityG[fluid.IX(x,72)]=255;
  assert.ok(sightPosition(eye,forward,fluid,[],light,1));
  close(eye.eyeIrradiance,.3*Math.exp(-.135*8));
  close(eye.eyeTransmission,eye.eyeIrradiance*angularGain(1,0,1,0));
  const before=structuredClone(eye);
  assert.ok(!sightPosition(eye,{x:70,y:72},fluid,[],light,1));
  assert.ok(!sightPosition(eye,forward,fluid,[{x:75,y:72,radius:1}],light,1));
  assert.deepEqual(eye,before);
});

test('a blank eye keeps its own facing and is not falsely diagnosed as pigment depleted',t=>{
  const {body,eye,scan,index,fluid,light}=scene(t);
  body.surfaceGenes.sensitivity=1;
  index([food(69)]);
  scan();
  assert.ok(eye.pigmentReady<1 && !eye.seesTarget);
  const pair=compareEye(body,eye,fluid,light);
  assert.equal(pair.from,'loose');
  assert.equal(pair.to,'blank');
  assert.equal(pair.depleted,false);
  const w={rules:115,width:144,height:144,living:new Map([[7,body]])},v={x:72,y:72,z:4,w:500,h:500};
  assert.deepEqual(scanRays(w,v,body),[]);
  const [p]=scanRays(w,v,body,true);
  assert.ok(p.blank && p.axisX===1 && p.length===0);
});
