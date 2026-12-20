import assert from 'node:assert/strict';
import test from 'node:test';
import { ARC_RULES, SECTOR_ANGLE, arcMean, breached, contactPatch, diluteShell, renewRing,
  validArcs, validRing, wearPatch } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { MAX_ARCS } from '../../sim-server/public/full-sim/js/classes/coatingArcs.mjs';
import { layerWork } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { siteCoat } from '../../sim-server/public/full-sim/js/classes/traceSites.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { packView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { validSites, placement } from '../../sim-server/public/observatory/traceSiteView.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { checkTraceReading } from '../../scripts/replay-food-trace.mjs';
const near=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const point=()=>({radius:2,shell:.5});
const patch=(p,offset,width,rules=ARC_RULES)=>{
  const angle=offset*SECTOR_ANGLE;
  return contactPatch(p,{nx:-Math.cos(angle),ny:-Math.sin(angle),width:p.radius*SECTOR_ANGLE*width},rules);
};

test('half the diameter halves clearance work only at equal contact thickness and hardness',()=>{
  const p=point();
  const d=p.radius*SECTOR_ANGLE;
  const cost=(span,h)=>layerWork(d*span,h)*patch(p,0,span).before;
  for (const h of [0,.25,.5,1]) {
    near(cost(2,h),.015*2*d*(1+3*h)*.5);
    assert.equal(cost(2,h),cost(4,h)/2);
  }
  // Both widths span the same bare gap. The wider patch now includes
  // three times as much intact coating, even though its diameter doubled.
  wearPatch(p,patch(p,0,1),0,1);
  near(cost(1,.5),0);
  near(cost(2,.5),.015*d*2.5*.5);
  near(cost(4,.5),3*cost(2,.5));
});

test('a narrow grazing hit exposes only its own arc, even inside one map pixel',()=>{
  const p=point();
  const opening=patch(p,0,.25);
  wearPatch(p,opening,0,1);
  assert.equal(opening.count,.25);
  assert.equal(opening.after,0);
  assert.equal(p.ring.thickness[0],.375);
  assert.ok(p.ring.thickness.every(v=>v>0));
  assert.ok(breached(p));
  assert.equal(patch(p,0,.25).before,0);
  assert.equal(patch(p,.125,.25).before,.25);
  assert.equal(patch(p,.25,.25).before,.5);
  near(siteCoat(p,1,0),.5*(4-.25)/4);
  for(const a of [-15.9375,-.333,0,5.22,15.995]){
    p.ring.angle=a*SECTOR_ANGLE;
    assert.equal(patch(p,a,.25).before,0);
    assert.equal(patch(p,a,.25).opposite,.5);
    near(patch(p,a+.01,.25).before,.02,3e-12);
    assert.equal(patch(p,a,20).count,16);
    assert.ok(validRing(p,133));
  }
  assert.ok(!validRing(p,132));
});

test('expanding a footprint across a previously rounded boundary changes clearance continuously',()=>{
  const p=point(), legacy=point();
  for (const [q,rules] of [[p,133],[legacy,132]]) wearPatch(q,patch(q,0,6,rules),0,1);
  const cost=(q,w,rules)=>w*patch(q,0,w,rules).before;
  for (let j=0;j<=600;j++) {
    const width=4+j*.01;
    near(cost(p,width,133),Math.max(0,width-6)*.5,2e-12);
  }
  assert.ok(cost(legacy,6.500001,132)-cost(legacy,6.499999,132)>.4);
  near(cost(p,6.500001,133)-cost(p,6.499999,133),1e-6,2e-12);
  assert.equal(patch(p,0,6).before,0);
});

test('partial wear, growth and delayed repair conserve area across a seam',()=>{
  const p=point(), q=patch(p,15.91,5.25);
  wearPatch(p,q,.1,2);
  assert.ok(q.start+q.count>32);
  near(p.shell,.5-.4*5.25/32);
  const overlapping=patch(p,16.91,5.25);
  near(overlapping.before,(4.25*.1+.5)/5.25);
  const amount=p.shell;
  wearPatch(p,overlapping,0,3);
  near(amount-p.shell,overlapping.before*5.25/32);
  const previous=p.shell;
  diluteShell(p,.25);
  near(p.shell,previous*.25);
  assert.equal(patch(p,16.91,5.25).before,0);
  const cost=renewRing(p,.02,.1,.01,14);
  // Unworn .125 and previously thinned .025 regions both shed material.
  near(cost,14*.01*5.25/32);
  near(patch(p,16.91,5.25).before,.01);
  assert.ok(!breached(p));
  renewRing(p,.02,.1,.01,14);
  assert.equal(p.ring,undefined);
  near(p.shell,.02);
});

// Independent unwrapped overlap integral, using periodic images of the arc.
function reference(a,start,width) {
  let mass=0;
  for (let i=0;i<a.length;i+=2) for (let j=-1;j<=1;j++) {
    const x=start+j*32, l=Math.max(x,i?a[i-2]:0), r=Math.min(x+width,a[i]);
    mass+=Math.max(0,r-l)*a[i+1];
  }
  return mass/width;
}
test('bounded adaptive profile preserves integrated material and the current contact under repeated wear',()=>{
  const p=point();
  let merged=0;
  for(let i=1;i<=1600;i++) {
    const angle=15.8*Math.sin(i*.027), hit=patch(p,angle,1.81+.74*Math.sin(i*.327));
    const mean=p.shell, old=p.ring?.arcs ?? [32,mean];
    near(reference(old,hit.start,hit.count),hit.before);
    near(reference(old,(hit.start+16)%32,hit.count),hit.opposite);
    const remaining=i%119===0 ? 0 : hit.before*.987;
    wearPatch(p,hit,remaining,i);
    if (hit.mergeError!==undefined) merged++;
    near(arcMean(p.ring.arcs,hit.start,hit.count),remaining);
    near(mean-p.shell,(hit.before-remaining)*hit.count/32);
    assert.ok(validRing(p,133) && p.ring.arcs.length<=2*MAX_ARCS);
    if(i%41===0) {
      const before=p.shell, price=renewRing(p,.5,0,.01,13);
      near((p.shell-before)*13,price);
    }
  }
  assert.ok(merged>100);
  assert.ok(!validArcs([1,.1,1,.8,32,.5]));
  assert.ok(!validArcs([1,.1,32,.1]));
});

test('an exact wound survives a full restart, is private to one cell and supplies the actual neural sample',async t=>{
  const w=await createBasin({rules:133,seed:5417,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  const b=w.living.get(3), i=b.massPoints.findIndex(p=>p.nodeType!==N.EYE), p=b.massPoints[i];
  p.shell=.6;
  wearPatch(p,patch(p,-1.2,2.37),0,w.tick);
  const bytes=encodeBody(b);
  for(const corrupt of [
    p=>p.ring.arcs[1]=NaN, p=>p.ring.arcs.pop(), p=>p.ring.arcs[0]=0,
    p=>p.ring.thickness[1]=.351, p=>delete p.ring.arcs,
    (p,q)=>Object.assign(q,{shell:p.shell,shellHit:p.shellHit,ring:{...p.ring,thickness:p.ring.thickness.slice()}}),
  ]) {
    const copy=decodeBody(bytes,w.state,133), pts=copy.massPoints;
    corrupt(pts[i],pts[(i+1)%pts.length]);
    assert.throws(()=>decodeBody(encodeBody(copy),w.state,133),/Invalid/);
  }
  const v=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>v.dispose());
  assert.deepEqual(v.living.get(3).massPoints[i].ring,p.ring);
  assert.notEqual(v.living.get(3).massPoints[i].ring.arcs,p.ring.arcs);
  assert.equal(await digest(v),await digest(w));
  let checks=0;
  Object.defineProperty(w.state.spatialGrid,'observeTraceInputs',{configurable:true,value(body,input,j,stride){
    if(body===b){checkTraceReading(w,b,p,input[j+stride*i+4]);checks++}
  }});
  packView(w,3);
  w.step();v.step();
  const sample=packView(w,3).packet.detail.development.membraneSample.trace;
  assert.ok(validSites(sample,133));
  assert.ok(!validSites(sample,132));
  assert.equal(sample.sites[i][5].length,2);
  assert.match(placement(sample,i),/#bbddf5/);
  const saved=structuredClone(sample);
  for(let k=0;k<48;k++){w.step();v.step()}
  assert.ok(checks>0);
  assert.deepEqual(sample,saved);
  assert.equal(await digest(v),await digest(w));
});

test('the measured contact arc belongs to the actual target radius, including a half-turn cap',async()=>{
  const {contactDiagram}=await import('../../sim-server/public/observatory/contactDiagram.mjs');
  const c={pose:{fang:2,target:3,x:7,y:0,first:3,signed:.05},tipRatio:.5,load:{width:2}};
  assert.match(contactDiagram(c,133),/Copper marks the contact arc \(38.2°\)/);
  assert.doesNotMatch(contactDiagram(c,132),/Copper marks/);
  assert.doesNotMatch(contactDiagram({...c,load:undefined},133),/Copper marks/);
  c.pose.target=.5;c.pose.first=5.5;
  assert.match(contactDiagram(c,133),/180.0°/);
});
