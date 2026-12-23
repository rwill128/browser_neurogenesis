// Causal test of the direct tissue-eye connection to two propulsion sites.
// Seed 1321, founder #132 has a tissue eye, a feeding fang, one jet and
// one swimmer. Neither motor anchors a muscle, so it can't receive the same
// local signal a second time through muscle contraction. Keep all ordinary
// body-wide sensory and neural paths, contact, motion and fluid physics.
import assert from 'node:assert/strict';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {NodeType as N,EyeTargetType as E} from '../sim-server/public/full-sim/js/classes/constants.js';
import {strength} from '../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import {motorFlow} from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import {bodyHeading} from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import {wrapDelta} from '../sim-server/public/full-sim/js/engine/topology.mjs';

const ticks=64;
async function trace(arm, gains, mute=false) {
  const w=await createBasin({gpu:false,scale:4,habitat:'tidelands',controller:'adaptive',seed:1321,rules:191});
  try {
    const b=w.living.get(132), grid=w.state.spatialGrid;
    const eye=b.massPoints[4], swimmer=b.massPoints[6], jet=b.massPoints[10], pair=[swimmer,jet];
    assert.equal(eye.nodeType,N.EYE);
    assert.equal(eye.eyeTargetType,E.FOREIGN_BODY_POINT);
    assert.deepEqual(pair.map(p=>p.nodeType),[N.SWIMMER,N.JET]);
    assert.ok(b.massPoints.some(p=>p.nodeType===N.PREDATOR&&!p.thorn));
    assert.ok(!b.muscles?.some(s=>pair.includes(s.p1)||pair.includes(s.p2)));
    // Intervention on living receptor expression only. Never set a sight
    // or position. Isolate this tissue-eye channel during the sign tests.
    // Then repeat in the intact population with just these two gains zeroed.
    const isolated=arm!=='intact' && arm!=='pair-off';
    gains??=pair.map(p=>p.bodyGain);
    if(isolated)for(const body of w.population)for(const p of body.massPoints)p.foodGain=p.bodyGain=0;
    if(arm!=='intact')[swimmer.bodyGain,jet.bodyGain]=gains;
    if(mute)grid.omitLocalSight=true;
    let changed=0;
    grid.observeLocalMotor=(body,p,sight)=>{
      if(!sight)return;
      if(isolated)assert.ok(body===b && pair.includes(p));
      if(pair.includes(p))changed++;
    };
    const origin=b.getAveragePosition(), heading=bodyHeading(b);
    const pose=()=>{
      const c=b.getAveragePosition();
      return [wrapDelta(c.x-origin.x,w.width),wrapDelta(c.y-origin.y,w.height),
        wrapDelta(bodyHeading(b)-heading,2*Math.PI)*180/Math.PI];
    };
    const opening=b.massPoints.map(p=>[p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y]);
    const path=[];
    for(let t=1;t<=ticks;t++){
      w.step();
      assert.ok(w.living.get(b.id)===b);
      assert.equal(b.massPoints.length,opening.length);
      assert.equal(w.births,0);
      path.push({pose:pose(),signal:strength(eye),angle:eye.nearestTargetDirection,
        effort:pair.map(p=>p.currentExertionLevel),flow:pair.map(p=>({...motorFlow(p)}))});
    }
    assert.equal(w.state.instabilityTelemetry.totalPhysicsRemoved,0);
    if(isolated)assert.equal(changed===0,mute);
    return {arm,opening,gains,path,changed};
  } finally {w.dispose()}
}
function compare(run,control) {
  const first=run.path[0], base=control.path[0];
  assert.deepEqual(run.opening,control.opening);
  assert.equal(first.signal,base.signal);
  assert.equal(first.angle,base.angle);
  assert.ok(first.signal>0);
  const errors=run.path.map(({pose:[x,y]},i)=>{
    const [a,b]=control.path[i].pose;
    return Math.hypot(x-a,y-b);
  });
  const last=run.path.at(-1).pose;
  console.log(JSON.stringify({arm:run.arm,relativeTo:control.arm,gains:run.gains,first,
    changes:run.changed,last,peak:Math.max(...errors),end:errors.at(-1)}));
  if(run===control)return;
  assert.ok(errors[0]>0 && errors.at(-1)>0);
  for(const i of [0,1]) {
    const magnitude=flow=>Math.hypot(flow.x,flow.y);
    const sign=Math.sign(run.gains[i]);
    assert.equal(Math.sign(first.effort[i]-base.effort[i]),sign);
    assert.equal(Math.sign(magnitude(first.flow[i])-magnitude(base.flow[i])),sign);
  }
  return last.map((n,i)=>n-control.path.at(-1).pose[i]);
}
const control=await trace('muted',[1,-1],true);
compare(control,control);
assert.deepEqual((await trace('swapped-muted',[-1,1],true)).path,control.path);
compare(await trace('inherited'),control);
const a=compare(await trace('opposed',[1,-1]),control);
const b=compare(await trace('swapped',[-1,1]),control);
assert.ok(a[0]*b[0]+a[1]*b[1]<0 && a[2]*b[2]<0);
const off=await trace('pair-off',[0,0]);
compare(off,off);
compare(await trace('intact'),off);
