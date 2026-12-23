import assert from 'node:assert/strict';
import test from 'node:test';
import { senseDepth, sideDepth, validDepthSense, memoryTicks } from '../../sim-server/public/full-sim/js/classes/depthSense.mjs';
import { seedMotion, inheritMotion, validMotion, DEPTH_SENSE_RULES } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { motionPhenotype } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const pose = xy => ({absoluteAgeTicks:0, massPoints:xy.map(([x,y])=>({pos:{x,y}}))});
const tiles = {index:i=>i};
const bed = (...depthField) => ({depthField, IX:()=>assert.fail('ignored a worker tile')});

test('contrast follows tissue when rotated, reordered, stretched or straddling a world seam', () => {
  const shape = [[-4,-2], [4,-2], [-4,2], [4,2]];
  const map = bed(.1,.8,.1,.8);
  const a = senseDepth(pose(shape),map,tiles,16);
  assert.ok(a.x>.9 && !a.y && !a.trend);
  assert.ok(validDepthSense(a,0));
  const c = {x:0,y:0};
  near(sideDepth(a,c,4,2),-sideDepth(a,c,-4,2));
  assert.equal(sideDepth(a,c,0,0),0);
  const rotated = shape.map(([x,y])=>[2399-10*y,1759+10*x]);
  const b = senseDepth(pose(rotated.reverse()),bed(.8,.1,.8,.1),tiles,16);
  near(b.x,0);
  near(b.y,a.x);
  // Points remain in local mesh coordinates. Only terrain indices wrap.
  const seam = pose([[-1,0],[1,0]]);
  const f = {depthField:[.5,.8,.9,.1],scaleX:1,scaleY:1,IX:x=>(x+4)%4};
  const across = senseDepth(seam,f,null,16);
  assert.ok(across.x>.9);
  seam.massPoints[1].detached = true;
  seam.absoluteAgeTicks++;
  const alone = senseDepth(seam,f,null,16);
  assert.equal(alone.mean,.1);
  assert.equal(alone.x,0);
});

test('flat water leaves no directional signal, and sampling more limbs does not advance memory', () => {
  for (const n of [1,3,31]) {
    const b = pose(Array.from({length:n},(_,i)=>[13200+3*i,45-i]));
    const read = v=>senseDepth(b,bed(...Array(n).fill(v)),tiles,16);
    const a = read(.75);
    assert.deepEqual(a,{age:0,mean:.75,baseline:.75,trend:0,x:0,y:0});
    assert.equal(read(.1),a);
    assert.equal(a.mean,.75);
    b.absoluteAgeTicks=1;
    assert.ok(read(.25).trend<-.9);
    b.absoluteAgeTicks+=16;
    const later = read(.25);
    near(later.baseline,.25+.5/Math.E);
    assert.equal(later.x,0);
    assert.equal(later.y,0);
    b.absoluteAgeTicks++;
    assert.ok(read(.75).trend>.9);
    assert.ok(validDepthSense(later));
    assert.ok(!validDepthSense({...later,trend:0}));
    assert.ok(!validDepthSense({...later,x:1,y:.1}));
  }
});

test('opposite histories give opposite signals at the same depth, with evolvable persistence', () => {
  const read=(start,interval,memory)=>{
    const b=pose([[0,0]]);
    for(let i=0;i<=64;i+=interval) {
      b.absoluteAgeTicks=i;
      senseDepth(b,bed(i?.5:start),tiles,memory);
    }
    return b.depthSense.trend;
  };
  assert.deepEqual([0,.5,1].map(memoryTicks),[4,16,64]);
  near(read(.1,1,64),-read(.9,1,64));
  assert.ok(read(.1,1,64)>.8 && read(.1,1,4)<.001);
  assert.ok(read(.9,4,64)<0);
});

test('the new loci segregate independently and neutral responses leave no directional preference', () => {
  const mid=()=>.5, low=()=>0, high=()=>1;
  const make=s=>seedMotion(mid,mid,mid,s);
  const a=make(low), b=make(high);
  assert.ok(validMotion(a,null,DEPTH_SENSE_RULES));
  assert.ok(!validMotion(a,null,196));
  assert.ok(!validMotion(make(),null,DEPTH_SENSE_RULES));
  const {trendDrive,trendTurn,gradientDrive,gradientTurn,depthMemory}=motionPhenotype(make(mid));
  assert.deepEqual([trendDrive,trendTurn,gradientDrive,gradientTurn,depthMemory],[0,0,0,0,16]);
  let i=0;
  const c=inheritMotion(a,b,0,()=>i++%2);
  assert.deepEqual([c.trendDrive,c.trendTurn,c.gradientDrive,c.gradientTurn,c.depthMemory],[1,0,1,0,1]);
  i=0;
  const r=inheritMotion(make(mid),null,1,()=>[0,.75,.25][i++%3]);
  for(const key of ['trendDrive','trendTurn','gradientDrive','gradientTurn','depthMemory'])
    near(r[key],.59);
});
