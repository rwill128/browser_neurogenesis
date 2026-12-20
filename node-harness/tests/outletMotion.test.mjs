import test from 'node:test';
import assert from 'node:assert/strict';
import { outletMotion } from '../../sim-server/public/observatory/outletMotion.mjs';
import { structuralView } from '../../sim-server/public/observatory/structuralView.mjs';
import { trialPage } from '../../sim-server/public/observatory/trialExport.mjs';

const pose=(x,y,entries)=>({
  outlet:{ids:entries.map(c=>c[0])},
  pose:{x,y,cells:entries.flatMap(([,u,v])=>[u,v,1,0])},
});
const trial=(a,b)=>({mode:'motor',outlet:1,width:100,height:90,arms:[{frames:a},{frames:b}]});
const base=pose(98,88,[[1,4,4],[2,-2,0],[3,2,0],[4,0,4]]);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' != '+b);

test('turn and translation of the same tissue are independent of motor loss, a new bud, slot order and wrap',()=>{
  const a=pose(2,1,[[3,0,4],[2,0,-4],[0,4,9]]);
  const b=pose(98,88,[[1,50,40],[2,-2,0],[3,2,0],[4,0,5]]);
  const m=outletMotion(trial([base,a],[base,b]));
  assert.deepEqual(m.tracked,[2,3]);
  assert.equal(m.diameter,2);
  assert.deepEqual(m.path[1],{x:4,y:3,u:0,v:0,gap:2.5,angle:90,fit:1});
  assert.deepEqual([m.last,m.gapAt,m.turnAt],[1,1,1]);
  assert.equal(outletMotion(trial([base,b],[base,a])).path[1].angle,-90);
});

test('large deformation weakens orientation fit and translation follows a continuous path across half the world',()=>{
  const e=[[2,-2,0],[3,2,0],[4,0,4]];
  const a=[base,pose(28,88,e),pose(58,88,e)];
  const b=[base,base,pose(98,88,[[2,-2,0],[3,2,0],[4,0,-4]])];
  const {path}=outletMotion(trial(a,b));
  assert.ok(path[2].fit<.3 && path[2].fit>0);
  assert.equal(path[2].x,60);
  assert.equal(path[2].u,0);
  close(path[2].gap,Math.hypot(60,8/3)/2);
  assert.ok(Math.abs(path[2].angle)===180);
});

test('a tick of death cannot create motion, a single point has no heading and a lost reference stays missing',()=>{
  const one=pose(1,88,[[3,-1,0]]);
  const death={pose:null,outlet:{ids:[]}};
  const r=trial([base,one,death],[base,base,base,base]);
  const m=outletMotion(r);
  assert.deepEqual(m.tracked,[3]);
  assert.equal(m.last,1);
  assert.equal(m.path[1].angle,null);
  assert.equal(m.turnAt,null);
  assert.equal(m.gapAt,null);
  assert.equal(m.path.length,2);
  const empty=outletMotion(trial([base,one],[base,pose(2,1,[[1,0,0],[0,-1,0]])]));
  assert.deepEqual(empty.path,[]);
  assert.equal(outletMotion({...r,outlet:undefined}),undefined);
  const html=trialPage(r,{motion:m},'');
  assert.match(html,/Widest gap/);
  assert.doesNotMatch(trialPage({...r,outlet:undefined},{},''),/Widest gap/);
});

test('only the tested motor and actual collateral motors link to a single-motor trial on comparable live meshes',()=>{
  const massPoints=[7,4,5,0,7].map((nodeType,i)=>({nodeType,radius:1,pos:{x:2*i,y:0}}));
  const springs=massPoints.slice(1).map((p2,i)=>({p1:massPoints[i],p2}));
  const render=(live=true,added=1)=>structuralView({id:4,massPoints,springs},143,{added,trialOptions:['motor']},null,null,live).html;
  assert.deepEqual([...render().matchAll(/data-test-outlet="(\d+)"/g)].map(x=>x[1]),['3','5']);
  assert.doesNotMatch(render(false),/data-test-outlet/);
  assert.doesNotMatch(render(true,null),/data-test-outlet/);
});
