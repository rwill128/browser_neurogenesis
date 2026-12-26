import test from 'node:test';
import assert from 'node:assert/strict';
import { meshCensus } from '../../sim-server/public/observatory/gpuMeshCensus.mjs';

function snapshot(rows) {
  // Repack every time. Slot and address changes must not become births.
  const records=new Float32Array(32*(rows.length+1)).subarray(32);
  const words=new Uint32Array(records.buffer,records.byteOffset,records.length);
  const live=[],edges=[],pattern=[],plan=Array(12).fill(0);
  for(const [i,{id,core,links,parent=0xffffffff,original=core,groups,
    generation=0,stages=[],born=0,dead=false,active=core}] of rows.entries()){
    const start=live.length/4,n=stages.at(-1)??core;
    words.set([start,n,edges.length/4,links.length,id,parent,generation,0,
      born,0,0,plan.length/12,core,active,n,original],i*32);
    for(const [a,b] of links)edges.push(a+start,b+start,2,1);
    for(let j=0;j<n;j++) {
      live.push(5,10,+(!dead&&j<active),.5);
      pattern.push(0,0,0,groups?.[j-original]??0);
      const cell=Array(12).fill(0);
      if(j>=core)cell[10]=stages.find(end=>end>j);
      plan.push(...cell);
    }
  }
  return {records,live:new Float32Array(live),edges:new Float32Array(edges),
    plan:new Float32Array(plan),pattern:new Float32Array(pattern)};
}

const chain=n=>Array.from({length:n-1},(_,i)=>[i,i+1]);
const relabel=(links,map)=>links.map(([a,b])=>[map[b],map[a]]).reverse();
const root={id:0,core:2,links:[[0,1]]};

test('mesh census excludes all opening stage boundaries, but no partial purchase',()=>{
  // Same injection path as an isolated browser benchmark.
  const census=Function('return ('+meshCensus.toString()+')()')();
  const scheduled={id:10,core:3,stages:[5,6],links:chain(6)};
  census.sample(snapshot([root,scheduled]),0);
  const rows=census.sample(snapshot([
    {...scheduled,active:6},
    {id:11,core:5,links:relabel(chain(5),[2,4,0,1,3]),generation:1,parent:0},
    {id:12,core:6,links:chain(6),generation:1,parent:0},
    {id:13,core:4,links:chain(4),generation:1,parent:0,stages:[5]},
    {id:14,core:4,links:chain(4),generation:1,parent:0,dead:true},
  ]),100);
  assert.deepEqual(rows,{tick:100,population:4,novelLiving:1,novelShapes:1,novelIds:[13]});
  const report=census.report();
  assert.equal(report.openingShapes,4);
  assert.equal(report.parentComparisons,3);
  assert.equal(report.changed,3);
  assert.equal(report.observed,5);
  assert.equal(report.novelIndividuals,1);
});

test('isomorphism distinguishes regular graphs even when all local degrees match',()=>{
  const prism=[[0,1],[1,2],[2,0],[3,4],[4,5],[5,3],[0,3],[1,4],[2,5]];
  const bipartite=[0,1,2].flatMap(i=>[3,4,5].map(j=>[i,j]));
  const shuffle=[3,1,4,0,5,2];
  const census=meshCensus();
  census.sample(snapshot([{id:3,core:6,links:prism}]),0);
  const now=census.sample(snapshot([
    {id:4,core:6,links:relabel(prism,shuffle)},
    {id:5,core:6,links:bipartite},
    {id:6,core:6,links:[...relabel(bipartite,shuffle),[3,0],[0,3],[0,0]]},
  ]),100);
  assert.deepEqual(now.novelIds,[5,6]);
  assert.equal(now.novelShapes,1);
});

test('track lifetime ids, inherited plans, and branches on earlier branches separately from new pairs',()=>{
  const census=meshCensus();
  census.sample(snapshot([root]),0);
  const a={id:1,parent:0,generation:1,core:4,original:2,groups:[2,2],links:chain(4),born:50};
  const b={...a,id:2,parent:1,links:relabel(a.links,[1,0,2,3]),generation:2,born:140};
  const c={...b,id:3,parent:2,generation:3,born:225};
  const d={...c,id:4,parent:3,generation:4,born:300,core:5,groups:[2,2,4],links:[...c.links,[3,4]]};
  census.sample(snapshot([a]),75);
  census.sample(snapshot([b,a]),150);
  census.sample(snapshot([c]),250);
  census.sample(snapshot([d,c]),350);
  const report=census.report();
  assert.equal(report.observed,5);
  assert.equal(report.novelIndividuals,4);
  assert.equal(report.novelShapes,2);
  assert.equal(report.transmitted,2);
  assert.equal(report.transmittingParents,2);
  assert.equal(report.maxTransmissionDepth,2);
  assert.equal(report.novelToNovel,1);
  assert.equal(report.recursive,1);
  assert.equal(report.extendedParentBranch,1);
  assert.equal(report.withinGroupLinks,4);
  assert.equal(report.firstNovelTick,75);
  assert.equal(report.earliestNovelBirth,50);
  assert.equal(report.examples.find(e=>e.reason==='recursive').id,4);
  assert.equal(report.examples.find(e=>e.reason==='longestInheritance').id,3);
  assert.equal(report.examples.find(e=>e.reason==='first').living,false);
  assert.deepEqual(report.latest.novelIds,[3,4]);
  assert.deepEqual(report,census.report());
});

test('without group markers require a sampled parent for proof of repeated extension',()=>{
  const census=meshCensus();
  const a={id:2,parent:1,core:4,original:2,links:chain(4),generation:2};
  const b={...a,id:3,parent:2,core:5,links:chain(5),generation:3};
  const sample=(rows,tick)=>census.sample({...snapshot(rows),pattern:undefined},tick);
  sample([root],0);
  sample([a],10);
  assert.equal(census.report().recursive,0);
  assert.equal(census.report().unresolvedGroups,1);
  sample([b],20);
  sample([],30);
  const end=census.report();
  assert.equal(end.parentComparisons,1);
  assert.equal(end.recursive,1);
  assert.equal(end.extendedParentBranch,1);
  assert.equal(end.latest.novelLiving,0);
});

test('malformed opening instructions and cross-body edges fail instead of inflating novelty',()=>{
  const opening=snapshot([{...root,stages:[4],links:chain(4)}]);
  opening.plan.fill(0);
  assert.throws(()=>meshCensus().sample(opening,0),/opening stage/);
  const malformed=snapshot([{...root,links:[[0,2]]}]);
  assert.throws(()=>meshCensus().sample(malformed,0),/Invalid spring/);
});

test('partition all five-cell graphs against independent enumeration of label permutations',()=>{
  const cells=[0,1,2,3,4];
  const possible=cells.flatMap(a=>cells.slice(a+1).map(b=>[a,b]));
  const rows=Array.from({length:2**possible.length},(_,id)=>({
    id,core:5,links:possible.filter((_,i)=>id&(1<<i))
  }));
  // Each orbit can be reached by composing adjacent transpositions.
  const seen=new Set();
  let orbits=0;
  for(const {id} of rows){
    if(seen.has(id))continue;
    orbits++;
    const pending=[id];
    while(pending.length){
      const mask=pending.pop();
      if(seen.has(mask))continue;
      seen.add(mask);
      for(let i=0;i<4;i++){
        const swap=x=>x===i?i+1:x===i+1?i:x;
        let next=0;
        for(const [a,b] of rows[mask].links){
          const u=swap(a),v=swap(b);
          next|=1<<possible.findIndex(([x,y])=>x===Math.min(u,v)&&y===Math.max(u,v));
        }
        pending.push(next);
      }
    }
  }
  const census=meshCensus();
  census.sample(snapshot(rows),0);
  assert.equal(census.report().openingShapes,orbits);
});

function openingScene(rows) {
  const links=[];
  let start=0;
  const bodies=rows.map(({id,core,links:pairs,stages=[]})=>{
    const massPoints=Array(stages.at(-1)??core);
    for(const [a,b] of pairs)links.push({a:start+a,b:start+b});
    start+=massPoints.length;
    return {id,core,massPoints,springs:Array(pairs.length),
      stages:stages.map((end,i)=>({first:stages[i-1]??core,end}))};
  });
  return {bodies,links};
}

test('pause lookup agrees with sampled novelty for complete and partial stages, relabeling, and deaths',()=>{
  const prism=[[0,1],[1,2],[2,0],[3,4],[4,5],[5,3],[0,3],[1,4],[2,5]];
  const bipartite=[0,1,2].flatMap(i=>[3,4,5].map(j=>[i,j]));
  const founders=[root,{id:1,core:3,links:chain(6),stages:[5,6]},{id:2,core:6,links:prism}];
  const history=meshCensus(),ui=meshCensus();
  const match=ui.compareOpening(openingScene(founders));
  const base=snapshot(founders);
  history.sample(base,0);
  assert.deepEqual(match(base),new Map());
  const permutation=[3,1,4,0,5,2];
  const snap=snapshot([
    {id:3,core:6,links:relabel(prism,permutation)},
    {id:4,core:5,links:relabel(chain(5),[2,3,4,1,0])},
    {id:5,core:4,active:6,links:chain(6),stages:[6]},
    {id:6,core:6,links:bipartite},
    {id:7,core:6,links:relabel(bipartite,permutation)},
    {id:8,core:4,links:chain(4),dead:true},
  ]);
  const expected=history.sample(snap,1);
  const actual=match({records:snap.records,live:snap.live,edges:snap.edges});
  assert.deepEqual([...actual.keys()],expected.novelIds);
  assert.deepEqual([...actual.keys()],[5,6,7]);
  assert.equal(new Set(actual.values()).size,expected.novelShapes);
  assert.equal(actual.get(6),actual.get(7));
  assert.notEqual(actual.get(5),actual.get(6));
  assert.equal(ui.report().observed,0);
  assert.equal(ui.report().samples,0);
});

test('a pause shares only its fixed catalog, even after a restore reuses lifetime ids',()=>{
  const scene=openingScene([root]);
  const match=meshCensus().compareOpening(scene);
  scene.links.length=scene.bodies.length=0;
  const one=snapshot([{id:17,core:3,links:chain(3)}]);
  const two=snapshot([{id:17,core:4,links:chain(4)}]);
  const before=match(one);
  assert.ok(before.has(17));
  assert.deepEqual(match(two),before,'fresh shape numbers for each new query');
  assert.deepEqual(match(snapshot([{...root,id:17}])),new Map());
  before.clear();
  assert.ok(match(one).has(17));
  assert.deepEqual(match(snapshot([])),new Map());
});
