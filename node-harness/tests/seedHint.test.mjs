import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { MIN_RESPONSE, adaptPigment } from '../../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';

// Compare the real bounded index with an unmarked one-shot callback to
// the same index. Capture every optical output including ties and zeros.
function compare(t, {
  rules = 168, x = 120, previous = 5, directional = 1, sensitivity = 0, ready = 1,
  loose = [], seeds = [], rocks = [], light = 1, dye = 0, stationary = true,
  observe = true, target = EyeTargetType.PARTICLE,
}) {
  const settings = {
    EVOLUTION_RULES: rules, globalLightMultiplier: 1, SENSORY_CONTROL: true,
    WORLD_WIDTH: 240, WORLD_HEIGHT: 240, GRID_COLS: 10, GRID_ROWS: 10,
    GRID_CELL_SIZE: 24, EYE_DETECTION_RADIUS: 52,
  };
  const prior = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  t.after(() => Object.assign(config, prior));
  Object.assign(config, settings);
  const particles = loose.map(([x,y=120]) => ({pos:{x,y},life:1}));
  const motes = seeds.map(([x,y=120,coat=.5,consumed=false]) => ({
    x,y,coat,consumed,kind:'seed',get embryo(){throw Error('Woke a seed during sight')},
  }));
  const meals = seedMeals(motes, {}, config);
  meals.reset(1/60, motes.length, 1);
  motes.forEach((m,i) => meals.index(i,m,m.x,m.y));
  const grid = Array.from({length:100}, () => []);
  rebuildSpatialGrid({spatialGrid:grid,softBodyPopulation:[],particles},config);
  if (stationary) grid.stationaryFoodCellSize = 24;
  const scan = bounded => {
    const eye = { pos:{x,y:120}, nodeType:NodeType.EYE, eyeTargetType:target,
      nearestTargetMagnitude:previous/52, pigmentReady:ready };
    const support = {pos:{x:x-5,y:120}, nodeType:NodeType.PHOTOSYNTHETIC};
    const b = { massPoints:[eye,support], springs:[{p1:eye,p2:support}], spatialGrid:grid,
      surfaceGenes:{directionality:directional,sensitivity} };
    const queries = [], boxes = [], seen = [];
    // Reuse a single borrowed result so a fallback must reacquire
    // its full rock list even if a failed probe reused the shorter one.
    const buffer = [];
    const water = {scaleX:240,scaleY:240,IX:()=>0,densityR:[dye],densityG:[0],densityB:[0],
      reefs:{visible(left,top,right,bottom){
        boxes.push(right-x);
        buffer.length = 0;
        for (const r of rocks) if (r.x-r.radius<=right && r.x+r.radius>=left &&
          r.y-r.radius<=bottom && r.y+r.radius>=top) buffer.push(r);
        return buffer;
      }}};
    grid.observeFood = { sight(body,p,obj){seen.push(particles.indexOf(obj))} };
    grid.seedSight = meals.sight && ((...args) => {
      queries.push(args[1]);
      return meals.sight(...args);
    });
    if (bounded && grid.seedSight) grid.seedSight.acceptsEyeHint = meals.sight.acceptsEyeHint;
    SoftBody.prototype._updateEyeNodes.call(b,water,[light],1/60,observe);
    return {eye,seen,boxes,queries};
  };
  const plain = scan(false), actual = scan(true);
  assert(plain.queries.length<=1);
  assert.deepEqual(actual.eye,plain.eye);
  assert.deepEqual(actual.seen,plain.seen);
  return {...actual,plain};
}

test('the visible seed wins before a full retry, without publishing farther loose food', t => {
  const r = compare(t,{loose:[[118],[150]],seeds:[[126,120,0]],sensitivity:1,ready:.75,dye:35});
  assert.deepEqual(r.plain.queries,[900]);
  assert.deepEqual(r.queries,[64]);
  assert.deepEqual(r.boxes,[9,8]);
  assert(r.plain.boxes.includes(52));
  assert.deepEqual(r.seen,[]);
  assert.equal(r.eye.eyeSeedCoat,0);
  assert.equal(r.eye.pigmentReady,adaptPigment(.75,1,128,1/60));
});

test('a failed seed probe rechecks distant blockers and publishes just the visible particle', t => {
  const r = compare(t,{loose:[[150],[152,132]],seeds:[[126],[125,120,.9,true]],
    rocks:[{x:123,y:120,radius:.4},{x:144,y:120,radius:2}]});
  assert.deepEqual(r.seen,[1]);
  assert.deepEqual(r.queries,[64,32*32+12*12]);
  assert.deepEqual(r.boxes.slice(0,3),[9,8,52]);
  assert.equal(r.eye.eyeSeedCoat,-1);
});

test('strict hint boundary and a tie inside it preserve particle priority', t => {
  for (const dx of [8,7]) {
    const r = compare(t,{loose:[[120+dx]],seeds:[[120+dx]]});
    assert.deepEqual(r.queries,dx===8?[64,64]:[49]);
    assert.deepEqual(r.seen,[0]);
    assert.equal(r.eye.eyeSeedCoat,-1);
  }
});

test('a seed on the hint boundary remains eligible on the full retry', t => {
  const r = compare(t,{loose:[[160]],seeds:[[128,120,.81]]});
  assert.deepEqual(r.queries,[64,1600]);
  assert.equal(r.eye.eyeSeedCoat,.81);
});

test('seed ties keep row order, then the existing reverse insertion order', t => {
  const r = compare(t,{seeds:[[126,122,.1],[126,118,.2],[126,118,.3]]});
  assert.deepEqual(r.queries,[64]);
  assert.equal(r.eye.eyeSeedCoat,.3);
  assert.equal(r.eye.nearestTargetDirection,Math.atan2(-2,6));
});

test('the exact receptor threshold is visible and the next lower illumination stays dark', t => {
  for (const light of [MIN_RESPONSE,MIN_RESPONSE*(1-Number.EPSILON)]) {
    const r = compare(t,{light,directional:0,seeds:[[123]]});
    assert.equal(r.eye.seesTarget,light===MIN_RESPONSE);
    assert.deepEqual(r.queries,light===MIN_RESPONSE?[64]:[64,52*52]);
  }
});

test('unhinted, nonstationary, seam and other eye paths retain the one-shot search', t => {
  for (const options of [{previous:0},{stationary:false},{x:2},{target:EyeTargetType.FOREIGN_BODY_POINT}]) {
    const r = compare(t,{...options,loose:[[150]],seeds:[[126],[239]]});
    assert.deepEqual(r.queries,r.plain.queries);
    assert.deepEqual(r.boxes,r.plain.boxes);
  }
});

test('old rules, dark eyes, inactive probes and coincident objects retain their observations', t => {
  for (const rules of [84,85,86,110,111,115,166,168]) {
    const r = compare(t,{rules,seeds:[[120,120,1]],loose:[[159]],observe:false});
    assert.deepEqual(r.seen,[]);
    assert.equal(r.eye.nearestTargetMagnitude,rules<85?39/52:0);
    assert.equal(r.queries.length,rules<85?0:1);
  }
  assert.deepEqual(compare(t,{ready:0,seeds:[[122]]}).queries,[]);
});
