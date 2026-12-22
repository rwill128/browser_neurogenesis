import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { shedDisconnected } from '../../sim-server/public/full-sim/js/classes/connectivity.mjs';
import { prepareBrace } from '../../sim-server/public/observatory/braceExperiment.mjs';
import { braceOverlay, followBrace } from '../../sim-server/public/observatory/braceFilm.mjs';

function fixture(mode) {
  // Removing 0 isolates [2,5] unless the extra 1–2 spring is present.
  const points = [[0,0],[-3,4],[3,4],[-9,4],[-3,10],[9,4]].map(([x,y],i)=>({
    pos:{x:99+x,y:50+y}, radius:1, ageTicks:5000, maxAgeTicks:i ? 5800 : 5050,
    nodeType:3, policyOrigin:'locus/11/'+i,
  }));
  points[0].renewedTicks=40.25;
  const springs = [[0,1],[0,2],[1,3],[3,4],[2,5]].map(([i,j])=>({
    p1:points[i],p2:points[j],stiffness:1200,dampingFactor:1,activationIntervalGene:4,
  }));
  const body = {
    id:11, absoluteAgeTicks:5000, creatureEnergy:0, massPoints:points, springs,
    blueprintPoints:points.map(p=>({policyLocus:p.policyOrigin})),
    getAveragePosition(){
      const mean = axis => this.massPoints.reduce((sum,p)=>sum+p.pos[axis],0)/this.massPoints.length;
      return {x:mean('x'), y:mean('y')};
    },
  };
  const world = {
    width:100,height:100,tick:2020,rules:159,controller:'adaptive',population:[body],
    living:new Map([[body.id,body]]),reefs:{visible:()=>[]},
    fluid:{config:{EVOLUTION_RULES:159,WORLD_WIDTH:100,WORLD_HEIGHT:100,
      NEW_EDGE_STIFFNESS_MIN:900,NEW_EDGE_STIFFNESS_MAX:3600}},
  };
  const fork = prepareBrace(world,body.id,mode);
  const trial = followBrace(world,fork);
  function advance(){
    world.tick++;
    trial.observe();
  }
  return {world,body,fork,trial,advance};
}

test('a recorded branch follows the same cells through actual disconnection in each arm',()=>{
  for (const mode of ['original','support','control']) {
    const {body,fork,trial,advance}=fixture(mode);
    assert.deepEqual(trial.plan.branch,[2,5]);
    assert.deepEqual(trial.plan.endpoints,mode==='control' ? [1,4] : [1,2]);
    const first=trial.sample();
    assert.equal(first.pivot.left,90.25);
    assert.equal(first.edge,mode!=='original');
    assert.equal(first.retained,2);
    const lost=new Set([fork.pivot]);
    shedDisconnected(body,lost,100);
    for(const p of lost)p.detached=true;
    body.massPoints=body.massPoints.filter(p=>!lost.has(p));
    body.springs=body.springs.filter(s=>!lost.has(s.p1) && !lost.has(s.p2));
    advance();
    // Skip several ticks of the movie before the next frame.
    advance();advance();advance();
    const frame=trial.sample();
    assert.equal(frame.lostTick,2021);
    assert.equal(frame.sinceLoss,3);
    assert.equal(frame.pivot,null);
    assert.equal(frame.cells,mode==='support'?5:3);
    assert.equal(frame.retained,mode==='support'?2:0);
    assert.equal(frame.edge,mode!=='original');
    assert.deepEqual(frame.branch.map(p=>p?.slot),mode==='support'?[1,4]:[undefined,undefined]);
    assert.equal(first.pivot.slot,0);
    assert.equal(first.branch[0].slot,2);
    assert.deepEqual(trial.plan.branch,[2,5]);
  }
});

test('neither a new spring nor a replacement cell can stand in, even at the same index',()=>{
  const {body,fork,trial,advance}=fixture('support');
  body.springs[body.springs.indexOf(fork.edge)]={...fork.edge};
  body.massPoints[5]={...fork.branch[1]};
  advance();
  assert.equal(trial.sample().edge,false);
  assert.equal(trial.sample().retained,1);
  assert.equal(trial.sample().branch[1],null);
});

test('the camera stays in one continuous image and death alone never counts as a joint loss',()=>{
  const {body,world,trial,advance}=fixture('support');
  const at=trial.center();
  for(const p of body.massPoints)p.pos.x-=97;
  advance();
  assert.equal(trial.center().x,at.x+3);
  const before=trial.center();
  world.living.set(body.id,{...body});
  advance();
  assert.deepEqual(trial.center(),before);
  const frame=trial.sample();
  assert.equal(frame.alive,false);
  assert.equal(frame.deathTick,2022);
  assert.equal(frame.lostTick,null);
  assert.equal(frame.sinceLoss,null);
  assert.equal(frame.edge,false);
  assert.deepEqual(frame.branch,[null,null]);
  world.tick+=2;
  assert.throws(()=>trial.sample(),/Stale/);
  assert.throws(()=>trial.observe(),/Missing/);
});

test('a real brace is drawn across a seam as one short spring, with no phantom on the original',t=>{
  const moves=[],labels=[];
  const ctx={
    save(){},restore(){},translate(){},scale(){},drawImage(){},beginPath(){},arc(){},
    roundRect(){},stroke(){},fill(){},fillText(s){labels.push(s)},
    moveTo(x,y){moves.push([x,y])},lineTo(x,y){moves.at(-1).push(x,y)},
  };
  const previous=globalThis.document;
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  for (const mode of ['original','support']) {
    const {trial,world}=fixture(mode);
    const draw=braceOverlay({width:800,height:510},world,11,mode);
    draw(trial.sample(),world.tick,{x:0,y:50,z:10});
    assert.deepEqual(moves[0],mode==='support'?[360,295,420,295]:undefined);
    assert.ok(labels.includes('Branch · 2/2 attached'));
    assert.ok(labels.includes('Joint · 98% worn'));
    moves.length=labels.length=0;
  }
});

test('brace CLI rejects a runner, a new world, an unknown arm and conflicting views before launch',()=>{
  const script=fileURLToPath(new URL('../../scripts/record-basin.mjs',import.meta.url));
  const file=['--resume','private.ngz'],follow=['--camera','follow','--follow','11'];
  for(const args of [
    [...follow], [...file], [...file,...follow,'--watch'], [...file,...follow,'--bites'],
    [...file,...follow,'--partner','13'], [...file,...follow,'--joint','1'],
    [...file,...follow,'--brace','unknown'],
  ]) {
    const r=spawnSync(process.execPath,[script,'--brace','support',...args,'--span','0'],{encoding:'utf8'});
    assert.equal(r.status,1);
    assert.match(r.stderr,/Error: --brace .*requires a private --resume/);
  }
});
