import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { armOrigin } from '../../sim-server/public/observatory/armOrigins.mjs';
import { planFloorView } from '../../sim-server/public/observatory/planFloor.mjs';
import { planClass } from '../../sim-server/public/observatory/planClass.mjs';
import { regionalChange, regionalSurvey } from '../../sim-server/public/observatory/regionalSurvey.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const options = { scale:1, habitat:'tidelands', seed:17, gpu:false, controller:'adaptive' };
function using(t, w) {
  t.after(()=>w.dispose());
  return w;
}
function advance(w, tick) {
  while (w.tick < tick) w.step();
}
const encode = async w => Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
const header = raw => JSON.parse(raw.subarray(4,4+raw.readUInt32LE()));

// These two checks rely on seed 17 drawing no bilateral founders with
// the original organ pool. Extinction and restoration use the new default.
const missingBilateral = {...options,fieldOrgans:true};

test('off preserves a closed world, including legacy saves and invalid settings', async t=>{
  const w=using(t,await createBasin(missingBilateral));
  const old=using(t,await createBasin({...options,rules:185}));
  assert.equal(planFloorView(old),undefined);
  assert.throws(()=>old.setPlanFloor(true,10),RangeError);
  for(const [enabled,n] of [[1,10],[true,0],[true,51],[true,'10'],[true,1.2],[false,NaN]])
    assert.throws(()=>w.setPlanFloor(enabled,n),RangeError);
  assert.deepEqual(w.planFloor,{enabled:false,minimum:10,introduced:0});
  assert.equal(header(await encode(w)).planFloor,undefined);
  const reopened=using(t,await loadFrames(checkpointFrames(w)));
  assert.deepEqual(planFloorView(reopened),planFloorView(w));
  advance(w,26);
  assert.equal(w.planFloor.introduced,0);
  assert.equal(w.state.nextSoftBodyId,w.founders+w.births);
  assert.equal(planFloorView(w).counts.bilateral,0);
});

test('only missing plans return. Lowering a target or switching off leaves residents alone',async t=>{
  const w=using(t,await createBasin({...missingBilateral,spawnEyes:true}));
  w.setPlanFloor(true,2);
  const start=regionalSurvey(w);
  advance(w,13);
  assert.equal(w.planFloor.introduced,2);
  assert.equal(w.births,0);
  assert.equal(w.population.length,w.founders+2);
  const added=w.population.filter(b=>b.birthOrigin==='floor_spawn');
  assert.equal(added.length,2);
  for (const b of added) {
    assert.equal(planClass(b),'bilateral');
    assert.equal(b.lineageRootId,b.id);
    assert.equal(b.generation,0);
    assert.equal(b.parentBodyId,null);
    assert.equal(armOrigin(b,w.founders),null);
    assert.deepEqual(b.observation.descent.parents,[]);
    assert.ok(b.motionGene && b.dispersalGenes && b.surfaceGenes);
  }
  assert.notDeepEqual(added[0].blueprintPoints.map(p=>p.relX),added[1].blueprintPoints.map(p=>p.relX));
  const end=regionalSurvey(w);
  const changes=start.rows.map(r=>regionalChange(start,end,r.id));
  assert.ok(changes.every(Boolean));
  assert.equal(changes.reduce((n,d)=>n+(d.introduced??0),0),2);
  assert.equal(changes.reduce((n,d)=>n+d.births,0),0);
  w.setPlanFloor(true,1);
  advance(w,25);
  assert.ok(added.every(b=>w.living.has(b.id)));
  w.setPlanFloor(false,50);
  added[0].creatureEnergy=-10000;
  advance(w,38);
  assert.ok(!w.living.has(added[0].id));
  assert.deepEqual(w.planFloor,{enabled:false,minimum:50,introduced:2});
  const restored=using(t,await loadFrames(checkpointFrames(w)));
  assert.deepEqual(planFloorView(restored),planFloorView(w));
});

test('restore between introductions replays fresh whole bodies and their subsequent actions after extinction',async t=>{
  const w=using(t,await createBasin(options));
  w.pinAncestry();
  for (const b of w.population) b.creatureEnergy=-10000;
  w.step();
  assert.equal(w.population.length,0);
  w.setPlanFloor(true,10);
  advance(w,14);
  assert.equal(w.planFloor.introduced,4);
  const restored=using(t,await loadFrames(checkpointFrames(w)));
  const run=async a=>{
    advance(a,150);
    assert.deepEqual(planFloorView(a).counts,{segmented:10,radial:10,bilateral:10,free:10});
    assert.equal(a.planFloor.introduced,40);
    assert.equal(a.population.length,a.founders+a.planFloor.introduced+a.births-a.deaths);
    assert.equal(a.state.instabilityTelemetry.totalPhysicsRemoved,0);
    return digest(a);
  };
  assert.equal(await run(w),await run(restored));
});

test('a checkpoint cannot report introduced animals as births or hide introductions from the regions',async t=>{
  const w=using(t,await createBasin(options));
  w.setPlanFloor(true,10);
  w.step();
  const raw=await encode(w);
  for(const change of [
    h=>delete h.planFloor,
    h=>h.planFloor.minimum=51,
    h=>h.planFloor.enabled=1,
    h=>h.planFloor.introduced++,
    h=>h.regions.areas[0].introduced=30,
    h=>{h.planFloor.introduced--;h.world.births++;},
  ]){
    const h=header(raw);
    change(h);
    const json=Buffer.from(JSON.stringify(h)), length=Buffer.alloc(4);
    length.writeUInt32LE(json.length);
    const input=new Blob([length,json,raw.subarray(4+raw.readUInt32LE())]);
    await assert.rejects(loadFrames(input.stream()),/Invalid or incompatible/);
  }
});
