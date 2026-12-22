// Verify the two recorded worlds and two selective controls for the 1340 example.
// Only the compact opening geometry is needed alongside the raw trials by the guide.
import {readSample} from '../node-harness/siteSamples.mjs';
import {join} from 'node:path';
import {motionPhenotype} from '../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {wrapDelta as wrap} from '../sim-server/public/full-sim/js/engine/topology.mjs';
import {layerWork} from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';

const [opening,folder,light]=process.argv.slice(2);
if(!light)throw Error('Expected opening .ngz, grip replay directory and paired light directory');
const rows=[];
await readSample(opening,b=>{
 if(![4522,7005].includes(b.id))return;
 const d={id:b.id,parent:b.parentBodyId,age:b.absoluteAgeTicks,controller:motionPhenotype(b.motionGene),hardness:b.surfaceGenes.hardness,
  mod:b.modulation?.gene?.enabled&&b.modulation.gene.reliance,
  sites:b.massPoints.map((p,i)=>({i,origin:p.policyOrigin,type:p.nodeType,adhesion:p.adhesion,angle:p.fangAngle,r:p.radius,wear:p.edgeWear,foul:p.fouling})),edges:b.springs.map(s=>[b.massPoints.indexOf(s.p1),b.massPoints.indexOf(s.p2)])};
 rows.push(d);console.log(d.id,d.parent,d.controller.period,d.hardness,d.mod,d.edges,d.sites.filter(p=>p.type===0||p.type===7||p.adhesion));
});
const start=rows.sort((a,b)=>a.id-b.id);
const load=(name,root=folder)=>JSON.parse(readFileSync(join(root,name+'.json'),'utf8'));
const names=['natural','apart','slack','velocityOnly'];
const [n,o,s,v]=names.map(k=>load(k)),ref=load('costs-1340-natural',light);
for(const k of ['a','b','digest','routes','first','latest','wounds'])assert.deepEqual(n[k],ref[k]);
assert.equal(n.digest,load('costs-1340-reference',light).digest);
for(const k of ['impulses','strikes','wounds','disks','probes'])assert.deepEqual(n[k],v[k]);
const focal=c=>[4522,7005].includes(c.a)&&[4522,7005].includes(c.b);
const {hardness}=start.find(b=>b.id===7005);
function results(d){
  assert.equal(d.seed,1340);assert.equal(d.from,12365);assert.equal(d.to,12600);assert.equal(d.frames.length,236);
  assert.equal(d.frames[0].links.filter(focal).length,0);
  assert.deepEqual(d.capacityChanges,[{tick:12500,id:4522,from:300,to:200}]);
  assert.equal(d.wounds.length,1);assert.equal(d.venom.length,0);
  assert(Math.max(Math.abs(d.a.ledger.residual),Math.abs(d.b.ledger.residual))<1e-9);
  const [wound]=d.wounds;
  assert.deepEqual([wound.from,wound.to,wound.source,wound.target,wound.thorn,wound.credited],[4522,7005,'locus/297/5','locus/297/4',true,0]);
  assert.equal(wound.tick,d===n||d===v?12485:12447);
  const geometry=[],spans=[];
  for(const [i,f] of d.frames.entries()){
    assert.equal(f.tick,d.from+i);
    assert(f.links.some(c=>c.a===7005&&c.b===7284&&c.age===382+i));
    const links=f.links.filter(focal);
    if (links.length){
      assert.equal(links.length,1);
      const [c]=links;
      assert.deepEqual([c.a,d.sites[c.i].slot,c.b,d.sites[c.j].slot,c.flow],[7005,7,4522,0,0]);
      if(c.age===1)spans.push([f.tick,f.tick]);else spans.at(-1)[1]=f.tick;
    }
    if(f.tick>=12500)continue;
    const p=f.a.cells[2],q=f.b.cells[4],grip=f.a.cells[0],hold=f.b.cells[7];
    assert.equal(d.sites[p.k].origin,wound.source);assert.equal(d.sites[q.k].origin,wound.target);
    const x=wrap(q.x-p.x,d.width),y=wrap(q.y-p.y,d.height);
    const axial=x*p.ux+y*p.uy,side=y*p.ux-x*p.uy;
    const reach=Math.min(p.length,Math.max(0,axial));
    const gap=Math.hypot(axial-reach,side)-p.tip-q.r;
    const dist=Math.hypot(wrap(hold.x-grip.x,d.width),wrap(hold.y-grip.y,d.height));
    geometry.push({tick:f.tick,x,y,axial,side,gap,gripDistance:dist});
    const h=d.strikes.find(h=>h.tick===f.tick);
    if(h){
      assert(gap<=0);
      assert(Math.abs(h.x-x)+Math.abs(h.y-y)+Math.abs(h.tip-p.tip)+Math.abs(h.length-p.length)<1e-8);
      assert.equal(h.i,p.k);assert.equal(h.j,q.k);
    }
  }
  assert.equal(spans.reduce((m,[first,last])=>m+last-first+1,0),d.contacts);
  const differences={};
  for(const keys of [['x','y'],['vx','vy'],['load'],['reserve']]){
    const r=d.frames.find((f,i)=>['a','b'].some(k=>f[k].cells.some((p,j)=>keys.some(key=>n.frames[i][k].cells[j]?.[key]!==p[key]))));
    differences[keys.join('/')]=r?.tick??null;
  }
  const impacts=d.strikes.map(q=>({t:q.tick,closing:q.closing,work:q.work,normal:q.normalWork,coat:q.before,after:q.after,
    minBreakWork:q.before*layerWork(q.width,hardness),paid:q.paid}));
  const pulls=d.impulses.filter(q=>q.p.pressure||q.q.pressure);
  const activity=d.frames.filter(q=>q.tick>=wound.tick&&q.tick<=wound.tick+11).map(q=>{
    const {active,reserve}=q.b.cells[4];return {tick:q.tick,active,reserve};
  });
  assert(activity[1].active<.042&&activity[11].active===1);
  const report={spans,differences,wound,activity,attemptedPulls:pulls.length,attemptedBeforeHit:pulls.filter(q=>q.tick<wound.tick).length,
    firstPull:pulls[0]??null,selected:d.probes.map(q=>q.tick),disks:d.disks.map(q=>q.tick),impacts,geometry};
  console.log(d.mode,spans,differences,wound.tick,wound.removed,impacts.slice(0,3));
  return report;
}
for(const index of [0,1]){
  for(const key of ['tick','first','length','x','y','ux','uy','before','after','work','closing'])
    assert.equal(s.strikes[index][key],o.strikes[index][key]);
  assert(Math.abs(s.strikes[index].available-o.strikes[index].available)<1e-8);
}
const report=Object.fromEntries([n,o,s,v].map(d=>[d.mode,results(d)]));
writeFileSync(join(folder,'start.json'),JSON.stringify(start,null,2));
writeFileSync(join(folder,'evidence.json'),JSON.stringify(report,null,2));
