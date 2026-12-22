import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { DT } from '../../sim-server/public/observatory/world.mjs';
import { followTip, supportOverlay } from '../../sim-server/public/observatory/supportFilm.mjs';

const config = {
  EVOLUTION_RULES:160, GROWTH_DISTANCE_MIN:4, GROWTH_DISTANCE_MAX:9,
  WORLD_WIDTH:600, WORLD_HEIGHT:440, GRID_CELL_SIZE:24, BODY_REPULSION_RADIUS_FACTOR:1.65,
  NEW_EDGE_STIFFNESS_MIN:60, NEW_EDGE_STIFFNESS_MAX:180, GROWTH_SIZE_COST_REFERENCE:6,
  GROWTH_SIZE_COST_EXPONENT:1, GROWTH_SIZE_COST_MAX_MULTIPLIER:3,
  GROWTH_COST_PER_EDGE:4, GROWTH_COST_PER_EDGE_LENGTH:.5, GROWTH_ENERGY_COST_SCALAR:.5,
};

function fixture(mode='support', mature=103) {
  const cell = (x,y,nodeType) => ({pos:{x,y},nodeType,radius:1,localReserve:30,tissueEnergy:1});
  const root = cell(600,104,2), side = cell(596,100,1), tip = cell(604,100,6);
  const stem = new Spring(root,tip,120,6,6), spoke = new Spring(side,root,120,6,6);
  stem.activationIntervalGene = spoke.activationIntervalGene = 3;
  const grid = {growthSpace:{clearLiveLinks:()=>true,clearNewLinks:()=>true}};
  const active = {point:tip,rods:[{s:stem,start:3,end:6}],elapsed:0,seconds:3*DT,
    startMass:.5,grownMass:1,radius:.4,grownRadius:1};
  const body = {id:11,spatialGrid:grid,massPoints:[root,side,tip],springs:[spoke,stem],
    creatureEnergy:90,currentMaxEnergy:180,totalGrowthEnergySpent:3,autonomousInvestment:12,
    maturation:{pending:[],active},_updateBlueprintRadiusFromCurrentPhenotype(){},
    getAveragePosition:()=>({x:600,y:101})};
  const world = {tick:100,width:600,height:440,population:[body],living:new Map([[body.id,body]]),
    state:{spatialGrid:grid},fluid:{config},rules:160,controller:'adaptive'};
  const trial = followTip(world,body.id,mature,mode);
  function step(move) {
    world.tick++;
    if (body.maturation) advanceMaturation(body,DT,config);
    move?.();
    trial.observe();
  }
  return {world,body,root,side,tip,stem,active,grid,trial,step};
}

test('one exposure follows the actual tip through elongation, final clearance and payment',()=>{
  for (const mode of ['original','cost','support']) {
    const {body,world,tip,side,grid,trial,step} = fixture(mode);
    const first = trial.sample();
    assert.equal(first.tip.role,'Eye');
    assert.equal(first.target,null);
    assert.equal(first.pre,null);
    step();
    assert.equal(grid.observeMature,undefined);
    step();
    assert.equal(typeof grid.observeMature,'function');
    assert.equal(trial.sample().progress,2/3);
    step(()=>{
      assert.equal(body.maturation,null);
      assert.equal(body.springs.length,2);
      assert.equal(body.creatureEnergy,90);
      tip.pos.x--;
      body.creatureEnergy--;
    });
    assert.equal(grid.observeMature,undefined);
    // The camera skips the event. It must still see the exact opening and
    // final poses from tick 103, not the latest pose or net cost of the tick.
    step(()=>tip.pos.x--);
    const row = trial.sample(), paid = mode==='original' ? 0 : 7.5;
    assert.equal(world.tick,104);
    assert.deepEqual([row.pre.tick,row.pre.code,row.pre.length,row.pre.tip.x,row.pre.energy],
      [103,'clear',8,604,90]);
    assert.deepEqual([row.post.tick,row.post.code,row.post.length,row.post.tip.x,row.post.before],
      [103,'ready',7,603,89]);
    assert.equal(row.tip.x,602);
    assert.equal(row.post.price,7.5);
    assert.equal(row.post.paid,paid);
    assert.equal(row.post.energy,89-paid);
    assert.equal(body.totalGrowthEnergySpent,3+paid);
    assert.equal(row.edge,mode==='support');
    assert.equal(row.restLength,mode==='support' ? 7 : null);
    assert.equal(body.springs.length,mode==='support' ? 3 : 2);
    if (row.edge) {
      assert.equal(body.springs[2].p1,side);
      assert.equal(body.springs[2].p2,tip);
    }
    assert.deepEqual([row.root.slot,row.target.slot,row.tip.slot],[0,1,2]);
    assert.equal(first.post,null);
    assert.deepEqual(JSON.parse(JSON.stringify(row)).pre.tip.x,604);
  }
});

test('an earlier bud and other animals do not trigger the trial, even with no matching maturation',()=>{
  const {grid,step,trial,active,body} = fixture('support',104);
  assert.equal(trial.sample().tip,null);
  step(); step(); step();
  assert.equal(trial.sample().tip,null);
  assert.equal(trial.sample().post,null);
  step(()=>grid.observeMature({...body,id:98},active,config));
  assert.equal(trial.sample().post.code,'missing');
  assert.equal(trial.sample().pre,null);
  assert.equal(grid.observeMature,undefined);
  assert.equal(body.creatureEnergy,90);
  assert.equal(body.springs.length,2);
});

test('a trial cannot attach to a linked world, replace an observer or target the past',()=>{
  const {world,body,grid}=fixture();
  assert.throws(()=>followTip({...world,buffers:{}},11,101,'support'),/private/);
  assert.throws(()=>followTip(world,11,100,'support'),/future/);
  assert.throws(()=>followTip(world,12,101,'cost'),/Missing opening/);
  const observer=grid.observeMature=()=>{};
  assert.throws(()=>followTip(world,11,101,'support'),/already active/);
  assert.equal(grid.observeMature,observer);
  assert.equal(body.creatureEnergy,90);
  assert.equal(body.springs.length,2);
});

test('blocked proposals, changed final geometry and insufficient energy leave no spring or charge',()=>{
  for (const reason of ['pending','range','unfunded','gone']) {
    const {world,body,grid,trial,step,tip} = fixture();
    if (reason==='pending') grid.growthSpace.clearNewLinks = ()=>false;
    step(); step(); step(()=>{
      if (reason==='range') tip.pos.x+=4;
      if (reason==='unfunded') body.creatureEnergy=1;
      if (reason==='gone') world.living.delete(11);
    });
    const {pre,post,edge} = trial.sample();
    assert.equal(pre.code,reason==='pending'?'pending':'clear');
    assert.equal(post.code,reason);
    assert.equal(post.paid,0);
    assert.equal(post.edge,false);
    assert.equal(edge,false);
    assert.equal(body.springs.length,2);
  }
});

test('reused slots and new springs do not stand in for lost material',()=>{
  const {body,world,grid,trial,step} = fixture();
  step(); step(); step();
  const center = trial.center();
  step(()=>{
    for (const p of body.massPoints) p.pos.x -= world.width-1;
    body.massPoints.reverse();
    body.springs[2] = {...body.springs[2]};
  });
  assert.equal(trial.center().x,center.x+1);
  const row = trial.sample();
  assert.deepEqual([row.tip.slot,row.root.slot,row.target.slot],[0,2,1]);
  assert.equal(row.post.edge,true);
  assert.equal(row.edge,false);
  step(()=>body.massPoints[0]={...body.massPoints[0]});
  assert.equal(trial.sample().tip,null);
  assert.equal(trial.sample().post.tip.slot,2);
  step(()=>world.living.set(11,{...body}));
  assert.equal(trial.sample().alive,false);
  assert.equal(trial.sample().deathTick,106);
  assert.equal(trial.sample().root,null);
  assert.equal(grid.observeMature,undefined);
  world.tick+=2;
  assert.throws(()=>trial.sample(),/Stale/);
  assert.throws(()=>trial.observe(),/Missing/);
});

test('film marks only a real spring, in a single local image of the seam',t=>{
  const moves=[],labels=[];
  const ctx={drawImage(){},save(){},restore(){},scale(){},translate(){},beginPath(){},
    arc(){},stroke(){},fill(){},roundRect(){},fillText(s){labels.push(s)},
    moveTo(x,y){moves.push([x,y])},lineTo(x,y){moves.at(-1).push(x,y)}};
  const previous=globalThis.document;
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  for (const mode of ['original','cost','support']) {
    const {trial,world,step}=fixture(mode);
    const draw=supportOverlay({width:800,height:510},world,11,mode);
    step(); step(); step();
    draw(trial.sample(),world.tick,{x:0,y:100,z:10});
    assert.deepEqual(moves,mode==='support'?[[427,255,373,255]]:[]);
    assert.ok(labels.includes('Eye tip'));
    assert.ok(labels.includes(mode==='original'?'0.00 energy spent':'8.00 energy spent'));
    moves.length=labels.length=0;
  }
});

test('tip CLI requires a private save, one subject, one overlay and an absolute maturation tick',()=>{
  const script=fileURLToPath(new URL('../../scripts/record-basin.mjs',import.meta.url));
  const file=['--resume','private.ngz'],follow=['--camera','follow','--follow','11'];
  const selected=['--tip','support','--mature','103'];
  for (const args of [
    [...selected,...follow], [...selected,...file], [...file,...follow,'--tip','cost'],
    [...file,...follow,'--mature','103'], [...file,...follow,'--tip','other','--mature','103'],
    ...[['--watch'],['--brace','original'],['--bites'],['--partner','9'],['--shell','locus/8']]
      .map(extra=>[...selected,...file,...follow,...extra]),
  ]) {
    const r=spawnSync(process.execPath,[script,...args,'--span','0'],{encoding:'utf8'});
    assert.equal(r.status,1);
    assert.match(r.stderr,/Error: --tip .*requires a private --resume/);
  }
});
