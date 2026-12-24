import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { SweepSamples, searchSweeps } from '../../sim-server/public/observatory/sweepSampling.mjs';
import { HEADER, POINT, EDGE } from '../../sim-server/public/observatory/meshSampling.mjs';

const config = { EVOLUTION_RULES:204, WORLD_WIDTH:256, WORLD_HEIGHT:256, GRID_CELL_SIZE:24 };
const stride = 17, bodyStride = 4;
const body = (id, poses, link=false) => {
  const massPoints = poses.map(([x,y,u,v]) => ({
    pos:{x:u,y:v},prevPos:{x,y},radius:1,mass:1,invMass:1,isFixed:false,
  }));
  const springs = link ? [{ p1:massPoints[0],p2:massPoints[1],girth:.5 }] : [];
  return { id, massPoints, springs };
};
function fixture(population) {
  const scratch = { points:[],starts:[] }, pass = new CollisionPass();
  pass.begin(population,scratch,true);
  const data=new Float64Array(2048), offsets=[], status=new Int32Array(population.length);
  const mesh={data,offsets,status}, values=[], meta=[], owners=[];
  const stats = { sweepReady:0,sweepLate:0,sweepOverflow:0,sweepPairs:0,sweepUsed:0,sweepHits:0 };
  const batch={ mesh, values, meta, owners, stats, stride, starts:[] };
  let start=0;
  for(const [i,b] of population.entries()) {
    scratch.starts.push(scratch.points.length);
    batch.starts[i]=meta[i*bodyStride]=stride*scratch.points.length;
    const box=[Infinity,-Infinity,Infinity,-Infinity];
    offsets.push(start);
    const points=b.massPoints, springs=b.springs;
    owners.push({body:b,n:points.length,m:springs.length,integrated:true,accepted:true,start});
    let j=start+HEADER;
    for (const [h,p] of points.entries()) {
      const {pos:{x,y},prevPos:{x:x0,y:y0},radius}=p;
      const k=stride*scratch.points.length;
      values[k]=x0; values[k+1]=y0;
      scratch.points.push({pointRef:p,x,y,x0,y0,radius,originalIndex:h});
      data[j]=radius; data[j+2]=x; data[j+3]=y;
      data[j+4]=x0; data[j+5]=y0;
      j+=POINT;
      box[0]=Math.min(box[0],Math.min(x,x0)-radius);
      box[1]=Math.max(box[1],Math.max(x,x0)+radius);
      box[2]=Math.min(box[2],Math.min(y,y0)-radius);
      box[3]=Math.max(box[3],Math.max(y,y0)+radius);
    }
    data[start]=springs.length;
    for(const s of springs) {
      data[j]=points.indexOf(s.p1); data[j+1]=points.indexOf(s.p2);
      data[j+6]=s.girth;
      j+=EDGE;
    }
    pass.boxes.set(box,4*i); data.set(box,start+16);
    start=j;
  }
  scratch.starts.push(scratch.points.length);
  meta[bodyStride*population.length]=stride*scratch.points.length;
  const samples=new SweepSamples();
  const job=samples.begin(config,population,batch);
  const search=()=>searchSweeps({},batch,structuredClone(job),stride,bodyStride);
  function finish(packet) {
    const pairs=[], clasps=[];
    pass.finish(population,config,(a,b)=>pairs.push([a.id,b.id]),
      {consider(a,p,b,q){clasps.push([a.id,a.massPoints.indexOf(p),b.id,b.massPoints.indexOf(q)]);}},packet);
    return {hits:pass.hits,pairs,clasps,population};
  }
  return {pass,samples,stats,batch,job,search,finish};
}

for(const reverse of [false,true]) test('swept cell and link contacts match across a seam, reversed='+reverse,()=>{
  const bodies = [
    body(3,[[253,124,259,124]]),body(7,[[0,118,0,118],[0,130,0,130]],true),
    body(5,[[40,37,48,37]]),body(1,[[43,37,43,37]]),
    body(9,[[20,0,23,2]]),body(2,[[19,2,19,4]]),
  ];
  if(reverse) bodies.reverse();
  const expected=fixture(structuredClone(bodies)).finish();
  const f=fixture(bodies);
  f.search();
  const result=f.finish(f.samples.collect());
  assert.deepEqual(result,expected);
  assert.ok(result.hits>=2 && result.clasps.length);
  assert.equal(f.stats.sweepHits,result.hits);
  assert.equal(f.stats.sweepUsed,f.stats.sweepPairs);
});

const pair=()=>[body(1,[[50,52,53,52]]),body(2,[[53,52,54,52]])];
for(const reason of ['late','overflow','changed','unfinished','new tissue','changed origin'])
test('local collision recovery for '+reason,()=>{
  const bodies=pair(), expected=fixture(structuredClone(bodies)).finish(), f=fixture(bodies);
  if(reason==='overflow') f.job.rows=new Float64Array(new SharedArrayBuffer(8));
  if(reason==='unfinished') f.batch.mesh.status[0]=1;
  if(reason==='changed') f.batch.mesh.data[HEADER+2] -= 1;
  if(reason==='new tissue') f.batch.owners[0].n++;
  if(reason==='changed origin') f.batch.values[0] -= 1;
  if(reason!=='late') f.search();
  assert.deepEqual(f.finish(f.samples.collect()),expected);
  assert.equal(f.stats.sweepUsed,0);
  if(reason==='late') f.search();
  if(reason==='overflow') assert.equal(f.stats.sweepOverflow,1);
});
