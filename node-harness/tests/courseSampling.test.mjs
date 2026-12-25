import assert from 'node:assert/strict';
import test from 'node:test';
import { CourseBatch, searchCourses } from '../../sim-server/public/observatory/courseSampling.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { spacingCourse } from '../../sim-server/public/full-sim/js/classes/spacingCourse.mjs';
import { preyCourse } from '../../sim-server/public/full-sim/js/classes/preyCourse.mjs';
import { markers } from '../../sim-server/public/full-sim/js/engine/kinRecognition.mjs';

const cfg={GRID_CELL_SIZE:24,WORLD_WIDTH:247,WORLD_HEIGHT:259,EVOLUTION_RULES:221};
const g={preySense:true,preyApproach:.75,preyCross:0,preyLead:1,targetFidelity:1,
  spacingSense:true,spacingSimilar:false,spacingWeight:.8,spacingGap:12};

function fixture({empty=false,fangs=1}={}) {
  const grid=Array.from({length:121},()=>[]);
  grid.contactBounds=new Float64Array(grid.length*5);
  grid.pointCounts=new Uint32Array(grid.length);
  grid.openingRadius=2;
  const scratch={points:[],cells:[],contactGrid:grid,starts:[0]};
  const population=[];
  function add(x,hardness,role=N.EATER) {
    const i=population.length, bin=Math.floor(x/24);
    const b={id:i,spatialGrid:grid,numPredatorNodes:role===N.PREDATOR ? fangs : 0,
      motionGene:g,massPoints:[],surfaceGenes:{...Object.fromEntries(markers.map(k=>[k,.1])),hardness}};
    for (let j=0;j<(b.numPredatorNodes || 1);j++) {
      const point={nodeType:role,pos:{x,y:4},radius:2,spareKin:true};
      b.massPoints.push(point);
      const entry={pointRef:point,bodyRef:b,x0:x,y0:4,radius0:2,preyVX:1,preyVY:0};
      grid[bin].push(entry);
      grid.pointCounts[bin]++;
      scratch.points.push(entry);
      scratch.cells.push(bin*5);
    }
    population.push(b);
    scratch.starts.push(scratch.points.length);
    return b;
  }
  const hunter=add(3,.1,N.PREDATOR);
  add(6,.1).parentBodyId=0;
  const closer=add(empty ? 120 : 242,.9), remembered=add(empty ? 130 : 16,.85);
  hunter.preyTargetId=remembered.id;
  const jobs=[],stats={};
  const workers=[{},{}].map(field=>({postMessage(message) {
    const job=structuredClone(message);
    jobs.push(()=>searchCourses(field,job));
  }}));
  const pool={stats:{workers:2},retainBuffers:true};
  const courses=new CourseBatch(pool,workers,stats);
  const launch=()=>courses.launch(scratch,population,cfg);
  const cells={courses,slot:0};
  return {cells,stats,jobs,hunter,closer,remembered,launch};
}

test('opening searches keep seam order, kin filters, target memory and the live motor observer',()=>{
  const {cells,stats,jobs,hunter,closer,remembered,launch}=fixture();
  for (let turn=0; turn<2; turn++) {
    launch();
    jobs.pop()();
    jobs.pop()();
    let observed=0;
    hunter.spatialGrid.observePrey={course:(b,p)=>{observed++; assert.equal(p.owner,remembered);}};
    const space=spacingCourse(hunter,g,cfg,cells);
    assert.deepEqual(space,spacingCourse(hunter,g,cfg));
    assert.equal(space.owner,closer);
    const prey=preyCourse(hunter,g,cfg,cells);
    assert.equal(prey.preferred,true);
    assert.equal(prey.owner,remembered);
    assert.deepEqual(prey,preyCourse(hunter,g,cfg));
    assert.equal(observed,2);
    assert.equal(stats.spacingSearches,turn+1);
    assert.equal(stats.preySearches,turn+1);
    // Chemically disabled or drained sensors must use their live state.
    hunter.massPoints[0].localPower=0;
    assert.equal(spacingCourse(hunter,g,cfg,cells),null);
    assert.equal(preyCourse(hunter,g,cfg,cells),null);
    assert.equal(hunter.preyTargetId,undefined);
    assert.equal(stats.spacingSearches,turn+1);
    assert.equal(stats.preySearches,turn+1);
    hunter.massPoints[0].localPower=1;
    hunter.preyTargetId=remembered.id;
  }
});

test('a full-outline miss stays valid when sensors lose or regain power',()=>{
  const {cells,jobs,hunter,remembered,launch}=fixture({empty:true});
  for (const power of [0,1]) {
    launch();
    hunter.massPoints[0].localPower=power;
    jobs.pop()();
    jobs.pop()();
    assert.equal(cells.courses.spacing(0,hunter,false),null);
    assert.equal(cells.courses.prey(0,hunter,remembered.id,4),null);
  }
});

test('a miss due to impaired receptors expires when they recover',()=>{
  const {cells,jobs,hunter,remembered,launch}=fixture();
  hunter.massPoints[0].localPower=0;
  launch();
  jobs.pop()();
  jobs.pop()();
  assert.equal(cells.courses.spacing(0,hunter,false),null);
  assert.equal(cells.courses.prey(0,hunter,remembered.id,4),null);
  hunter.massPoints[0].localPower=1;
  assert.equal(cells.courses.spacing(0,hunter,false),undefined);
  assert.equal(cells.courses.prey(0,hunter,remembered.id,4),undefined);
});

test('unchanged impairment preserves the first working receptor in ties on both selectors',()=>{
  const {cells,stats,jobs,hunter,remembered,launch}=fixture({fangs:4});
  const [drained,poisoned,working]=hunter.massPoints;
  drained.localPower=0;
  poisoned.dyeLoad=1;
  launch();
  jobs.pop()();
  jobs.pop()();
  const space=spacingCourse(hunter,g,cfg,cells), prey=preyCourse(hunter,g,cfg,cells);
  assert.equal(space.point,poisoned);
  assert.equal(prey.fang,working);
  assert.deepEqual(space,spacingCourse(hunter,g,cfg));
  assert.deepEqual(prey,preyCourse(hunter,g,cfg));
  assert.equal(stats.spacingSearches,1);
  assert.equal(stats.preySearches,1);
  poisoned.dyeLoad=0;
  assert.equal(cells.courses.prey(0,hunter,remembered.id,4),undefined);
  drained.localPower=1;
  assert.equal(cells.courses.spacing(0,hunter,false),undefined);
  launch();
  jobs.pop()();
  jobs.pop()();
  assert.equal(cells.courses.prey(0,hunter,remembered.id,4).fang,drained);
  assert.equal(cells.courses.spacing(0,hunter,false).point,drained);
});

test('a late lane keeps a private lease and its results cannot affect the following turn',()=>{
  const {cells,stats,jobs,hunter,closer,launch}=fixture();
  launch();
  jobs.pop()();
  assert.deepEqual(spacingCourse(hunter,g,cfg,cells),spacingCourse(hunter,g,cfg));
  assert.equal(stats.courseLate,1);
  hunter.preyTargetId=undefined;
  launch();
  assert.equal(jobs.length,1);
  jobs.pop()();
  assert.equal(preyCourse(hunter,g,cfg,cells).owner,closer);
  assert.equal(stats.preySearches,0);
  launch();
  jobs.pop()();
  jobs.pop()();
  assert.equal(preyCourse(hunter,g,cfg,cells).owner,closer);
  assert.equal(stats.preySearches,1);
});
