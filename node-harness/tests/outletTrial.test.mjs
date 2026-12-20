import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { pairedTrial, runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t) {
  const w=await createBasin({seed:7319,rules:143,scale:1,habitat:'basin',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

// This founder's jet and swimmer both discharge on the first step.
const run=(w,mode,outlet,ticks=1,capture=true)=>runArm(w,38,ticks,mode,undefined,capture,{outlet});
const bills=b=>[b.energyCostFromJetNodes,b.energyCostFromSwimmerNodes];

test('ordinary outlet observation is byte-neutral and reports physical impulses before shedding',async t=>{
  const reference=await basin(t), b=reference.living.get(38), impulses=new Map();
  reference.state.spatialGrid.observeRecoil=(body,p,x,y)=>{
    if (body===b) impulses.set(b.massPoints.indexOf(p)+1,{x,y});
  };
  reference.step();
  delete reference.state.spatialGrid.observeRecoil;
  const expected=await digest(reference);
  assert.deepEqual([...impulses.keys()],[4,9]);
  assert.ok(bills(b).every(v=>v>0));
  for (const number of [4,9]) {
    const w=await basin(t);
    const {frames,changed,first}=await run(w,'ordinary',number);
    assert.equal(await digest(w),expected);
    assert.deepEqual([changed,first],[0,null]);
    const ids=b.massPoints.map((_,i)=>i+1);
    assert.deepEqual(frames[0].outlet,{cell:number,pushes:0,x:0,y:0,ids});
    assert.deepEqual(frames[1].outlet,{cell:number,pushes:1,...impulses.get(number),ids});
    const masked=await basin(t), other=masked.living.get(38);
    const arm=await run(masked,'motor',number,1,false);
    assert.deepEqual([arm.first,arm.changed],[1,1]);
    assert.deepEqual(arm.frames[1].outlet,{cell:number,pushes:0,x:0,y:0});
    assert.equal(arm.frames[1].wake,true); // The unselected outlet still fires.
    assert.deepEqual(bills(other),bills(b));
    assert.equal(other.creatureEnergy,b.creatureEnergy);
    assert.deepEqual(other.brain.brainNode.neuronData.commandFeedback,b.brain.brainNode.neuronData.commandFeedback);
  }
  const all=await run(await basin(t),'motor',undefined);
  assert.equal(all.changed,2);
  assert.equal(all.frames[1].wake,false);
  for (const key of ['outlet','grip','gripped']) assert.ok(!(key in all.frames[1]));
});

test('a two-copy comparison leaves idle requests alone and retains matched food surveys',async t=>{
  const w=await basin(t), file=await new Response(saveStream(w)).blob();
  // This animal has a mouth and a jet whose first discharge is delayed.
  const result=await pairedTrial(file,{id:31,start:0,ticks:120,mode:'motor',outlet:6},undefined,false);
  const [ordinary,blocked]=result.arms;
  assert.equal(result.outlet,6);
  assert.equal(blocked.first,10);
  assert.deepEqual(blocked.frames.slice(0,10),ordinary.frames.slice(0,10));
  assert.equal(ordinary.frames[10].outlet.pushes,1);
  assert.equal(blocked.frames[10].changed,1);
  assert.ok(blocked.frames.every(f=>f.outlet.pushes===0 && f.outlet.x===0 && f.outlet.y===0));
  // A real bud appears during this interval. It has no opening identity.
  for (const arm of result.arms) {
    assert.deepEqual(arm.frames[0].outlet.ids,[1,2,3,4,5,6,7]);
    assert.deepEqual(arm.frames.at(-1).outlet.ids,[1,2,3,4,5,6,7,0]);
  }
  assert.equal(result.supply.samples,120);
  assert.deepEqual(blocked.route.samples[1].cross.stock,ordinary.route.samples[1].stock);
});

test('shedding keeps the last impulse and opening identities, even when cell numbers shift',async t=>{
  const drop=async (mode,number)=>{
    const w=await basin(t);
    w.living.get(38).massPoints[3].maxAgeTicks=1;
    return run(w,mode,number,3);
  };
  const ordinary=await drop('ordinary',4), [start,last,next]=ordinary.frames.map(f=>f.outlet);
  assert.equal(start.cell,4);
  assert.equal(last.cell,0);
  assert.equal(last.pushes,1);
  assert.ok(Math.hypot(last.x,last.y)>0);
  assert.deepEqual(next,{...last,x:0,y:0});
  assert.deepEqual(last.ids,[1,2,3,5,6,7,8,9,10]);
  const lost=await drop('motor',4);
  assert.deepEqual(lost.frames.map(f=>f.changed),[0,1,1,1]);
  assert.ok(lost.frames[2].wake);
  const survivor=await drop('motor',9);
  assert.deepEqual(survivor.frames.map(f=>f.outlet.cell),[9,8,8,8]);
  assert.deepEqual(survivor.frames.map(f=>f.changed),[0,1,2,3]);
  for (const f of survivor.frames) {
    assert.equal(f.outlet.ids.length,f.pose.cells.length/4);
    assert.equal(f.outlet.ids[f.outlet.cell-1],9);
    assert.equal(f.outlet.pushes,0);
  }
  const w=await basin(t);
  w.living.get(38).creatureEnergy=-50;
  const end=(await run(w,'ordinary',9)).frames.at(-1);
  assert.equal(end.pose,null);
  assert.deepEqual(end.outlet.ids,[]);
  assert.deepEqual([end.outlet.cell,end.grip,end.gripped],[0,0,0]);
});

test('only physical holds count, with the rock drawn across the periodic seam in both copies',async t=>{
  for (const mode of ['ordinary','motor']) {
    const w=await basin(t), b=w.living.get(38), p=b.massPoints[5], rock=w.rocks[6];
    assert.ok(p.canBeGrabber);
    const dx=rock.x-p.pos.x, dy=rock.y+w.height-rock.radius-p.radius+.2-p.pos.y;
    for (const q of b.massPoints) {
      q.pos.x+=dx; q.pos.y+=dy;
      q.prevPos.x=q.pos.x; q.prevPos.y=q.pos.y;
    }
    p.isGrabbing=true;
    const {frames}=await run(w,mode,4,3);
    assert.deepEqual(frames.map(f=>f.grip),[0,1,1,1]);
    assert.deepEqual(frames.map(f=>f.gripped),[0,1,2,3]);
    assert.ok(!('holds' in frames[0].outlet));
    const {pose,outlet}=frames.at(-1);
    assert.deepEqual(outlet.holds,[6]);
    const i=outlet.rocks.findIndex((v,j)=>j%4===3 && v===rock.id);
    assert.ok(i>=3 && pose.y>rock.y+w.height/2);
    assert.deepEqual(outlet.rocks.slice(i-3,i),[rock.x-pose.x,rock.y-pose.y+w.height,rock.radius]);
  }
});

test('stale or invalid cells and conflicting treatments fail before installing any hooks',async t=>{
  const w=await basin(t), b=w.living.get(38);
  for (const value of [null,0,-1,1,4.5,'4',b.massPoints.length+1]) {
    await assert.rejects(run(w,'motor',value),/jet or swimmer/);
    await assert.rejects(run(w,'ordinary',value),/jet or swimmer/);
  }
  for (const mode of ['vision','history','learning','bearing','receipt']) {
    await assert.rejects(run(w,mode,4),/outlet/);
    await assert.rejects(pairedTrial(null,{id:38,start:0,ticks:120,mode,outlet:4}),/outlet/);
  }
  await assert.rejects(runArm(w,38,1,'ordinary',undefined,true,{cue:'touch',outlet:4}),/outlet/);
  assert.equal(w.tick,0);
  assert.ok(!(TRIAL in b));
  assert.ok(!('observeRecoil' in w.state.spatialGrid));
});
