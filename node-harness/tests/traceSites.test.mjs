import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { traceAt, traceResponse, TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { siteCoat, aimTraceSites, sampleTraceSite, traceSite } from '../../sim-server/public/full-sim/js/classes/traceSites.mjs';
import { SECTOR_ANGLE, contactPatch, wearPatch } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { ORGAN_INPUTS, sampleBodySenses, sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { inspectView, packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { membraneSignals } from '../../sim-server/public/observatory/membraneSampleView.mjs';
import { siteMarks, validSites } from '../../sim-server/public/observatory/traceSiteView.mjs';
import { checkTraceReading } from '../../scripts/replay-food-trace.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const point=(x,y)=>({nodeType:N.SWIMMER,radius:1,pos:{x,y},shell:.5});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12, a+' differs from '+b);
const water=()=>({size:4,scaleX:1,scaleY:1,IX:(x,y)=>((x%4)+4)%4+4*(((y%4)+4)%4),
  foodTrace:Float32Array.from({length:16},(_,i)=>(i+1)/128)});
const sample=(b,f,p,q)=>{
  aimTraceSites(b);
  return sampleTraceSite(p,f,.25,q);
};

test('a receptor patch averages actual coating including fractional sectors, seam and rotation',()=>{
  const p=point(0,0);
  const hit=contactPatch(p,{nx:-1,ny:0,width:4*SECTOR_ANGLE});
  wearPatch(p,hit,0,4);
  const read=a=>siteCoat(p,Math.cos(a),Math.sin(a));
  near(read(0),0);
  near(read(Math.PI),.5);
  near(read(SECTOR_ANGLE/2),.0625);
  near(read(-SECTOR_ANGLE/2),.0625);
  near(read(-4*SECTOR_ANGLE),.5);
  p.ring.angle+=Math.PI;
  near(read(0),.5);
  near(read(Math.PI),0);
  near(read(-Math.PI),0);
  near(read(-Math.PI+SECTOR_ANGLE/2),.0625);
});

test('the same exposed end senses across a periodic join, rotates with its support and falls back after separation',()=>{
  const p=point(3.5,1.5), a=point(2.5,1.5), b={massPoints:[p,a],springs:[{p1:p,p2:a}]};
  const w=water();
  const distributed=traceResponse(w.foodTrace[7],.25,.5);
  const outer=traceResponse(w.foodTrace[4],.25,.5);
  const inner=traceResponse(w.foodTrace[6],.25,.5);
  assert.equal(sample(b,w,p,.5),distributed);
  assert.equal(sample(b,w,p,1),outer);
  assert.equal(sample(b,w,p,0),inner);
  near(sample(b,w,p,.75),.5*(distributed+outer));
  a.pos.x=3.5;a.pos.y=-19.5;
  assert.equal(sample(b,w,p,1),traceResponse(w.foodTrace[11],.25,.5));
  const c=point(3.5,3);
  b.massPoints.push(c);b.springs.push({p1:c,p2:p});
  assert.equal(sample(b,w,p,1),distributed);
  assert.equal(traceSite(p).share,0);
  c.pos.x+=.1;
  sample(b,w,p,1);
  assert.ok(traceSite(p).share>0 && traceSite(p).share<.07);
  b.springs[1].detached=true;
  assert.equal(sample(b,w,p,1),traceResponse(w.foodTrace[11],.25,.5));
  a.detached=true;
  assert.equal(sample(b,w,p,0),distributed);
  assert.equal(traceSite(p).share,0);
});

test('the same bite changes access on one face in uniform water without creating food or extra inputs',async t=>{
  const w=await createBasin({seed:3911,rules:132,scale:1,gpu:false});
  t.after(()=>w.dispose());
  const b=w.population[0],p=b.massPoints.find(x=>x.nodeType!==N.EYE);
  const x=p.pos.x,y=p.pos.y;
  const q=b.massPoints.find(q=>q!==p);
  q.pos.x=x-2;q.pos.y=y;
  b.springs=[{p1:q,p2:p}];
  p.shell=.5;
  const hit=contactPatch(p,{nx:-1,ny:0,width:4*SECTOR_ANGLE*p.radius});
  wearPatch(p,hit,0,1);
  const f=w.fluid;
  f.foodTrace.fill(.125);
  b.surfaceGenes.chemoreception=.3;
  const i=b.massPoints.indexOf(p),before=b.creatureEnergy;
  const read=g=>{
    b.surfaceGenes.tracePolarity=g;
    const v=[];
    assert.equal(sampleBodySenses(b,f,w.state.lightField,v,0,.2),b.massPoints.length*ORGAN_INPUTS);
    const single=sampleOrganSenses(b,p,f,w.state.lightField,[],0,.2);
    assert.deepEqual(v.slice(i*ORGAN_INPUTS,(i+1)*ORGAN_INPUTS),single);
    checkTraceReading(w,b,p,single[TRACE_SLOT]);
    return single;
  };
  const outer=read(1), inner=read(0);
  near(outer[TRACE_SLOT],traceResponse(.125,.3,0));
  near(inner[TRACE_SLOT],traceResponse(.125,.3,.5));
  assert.deepEqual(outer.map((x,i)=>i===TRACE_SLOT?null:x),inner.map((x,i)=>i===TRACE_SLOT?null:x));
  assert.equal(b.creatureEnergy,before);
  assert.equal(traceAt(f,x,y),.125);
  assert.throws(()=>checkTraceReading(w,b,p,outer[TRACE_SLOT]), /disagrees/);
});

test('recorded readings use the pre-motion ring and reject fabricated, stale and mismatched map positions',async t=>{
  const w=await createBasin({seed:5417,rules:132,scale:1,habitat:'archipelago',gpu:false});
  const other=await createBasin({seed:5417,rules:132,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>{w.dispose();other.dispose()});
  const b=w.living.get(3), k=b.massPoints.findIndex(p=>p.nodeType!==N.EYE);
  for (const world of [w,other]) {
    const p=world.living.get(3).massPoints[k];
    p.shell=.6;
    wearPatch(p,contactPatch(p,{nx:1,ny:0,width:1}),.1,0);
    world.fluid.foodTrace.fill(.0625);
  }
  packView(w,3);
  w.step();other.step();
  const packet=packView(w,3).packet, sample=packet.detail.development.membraneSample;
  assert.ok(validSites(sample.trace));
  assert.equal(sample.trace.sites[k][5].length,33);
  const view=unpackView(packet), body=view.living.get(b.id);
  const [type,x,y]=sample.cells[k];
  const camera={x:x+w.width,y:y-w.height,w:400,h:500,z:30};
  const picker={picked:String(k),sampleKey:b.id+'/'+sample.cells.map(c=>c[0]).join(',')};
  const mark=siteMarks(view,camera,body,picker).find(p=>p.selected);
  assert.ok(mark && mark.i===k && type!==N.EYE);
  near(mark.x,200);near(mark.y,250);
  const render=s=>membraneSignals(s,132,1,3).html;
  assert.match(render(sample),/sense-placement/);
  const blind=structuredClone(sample);
  blind.trace.density=0;
  for (const c of blind.trace.cells) if (c) c[0]=0;
  assert.match(render(blind),/Receptor density is zero/);
  assert.doesNotMatch(render(blind),/Receptor patch|#ffcf76/);
  assert.deepEqual(siteMarks({...view,development:{membraneSample:blind}},camera,body,picker),[]);
  for (const damage of [
    a=>a.sites[k][5][5]=NaN, a=>a.sites[k][5].pop(), a=>a.sites[k][1]='<path>',
    a=>a.sites[k][2]=2, a=>a.cells[k][0]=1, a=>a.polarity=undefined,
  ]) {
    const fake=structuredClone(sample);damage(fake.trace);
    assert.doesNotMatch(render(fake),/sense-placement|<path>/);
    assert.deepEqual(siteMarks({...view,development:{membraneSample:fake}},camera,body,picker),[]);
  }
  assert.deepEqual(siteMarks({...view,tick:2},camera,body,picker),[]);
  assert.deepEqual(siteMarks({...view,selectedId:null},camera,body,picker),[]);
  const copy=structuredClone(sample);
  for(let i=0;i<22;i++){w.step();other.step()}
  assert.deepEqual(copy,sample);
  assert.notEqual(inspectView(w,3).development.membraneSample.tick,1);
  assert.equal(await digest(w),await digest(other));
});
