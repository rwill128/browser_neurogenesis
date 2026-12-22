import assert from 'node:assert/strict';
import test from 'node:test';
import { drawGripRoutes, gripColors, shadeGripSurroundings } from '../../sim-server/public/observatory/gripArrows.mjs';
import { gripMeter } from '../../sim-server/public/observatory/claspFilm.mjs';
import { POINT } from '../../sim-server/public/observatory/displayGeometry.mjs';

function fixture(){
  const body=(...xs)=>({massPoints:xs.map(x=>({pos:{x,y:20},radius:1})),springs:[]});
  const living=new Map([[0,body(99,96)],[1,body(1,94)],[2,body(3)]]);
  const first={a:0,b:1,i:0,j:0,flow:.1,age:1};
  const second={a:1,b:0,i:1,j:1,flow:.07,age:26};
  const other={a:2,b:1,i:0,j:0,flow:2,age:5};
  const world={living,rules:158,tick:90,width:100,height:60,state:{nextSoftBodyId:3},clasps:[first,second,other]};
  const calls=[];
  const ctx=new Proxy({}, {get:(_,k)=>(...args)=>calls.push([k,...args]),set:(_,k,v)=>!!calls.push([k,v])});
  return {ctx,world,calls,view:{x:0,y:20,z:10,w:300,h:300},pair:{a:0,b:1}};
}

test('tracked arrows take the short periodic route with stable animal colors, independent of initiating cell',()=>{
  const {ctx,world,calls,view,pair}=fixture();
  const values=k=>calls.filter(r=>r[0]===k).map(r=>r.slice(1));
  assert.ok(drawGripRoutes(ctx,world,view,pair));
  assert.deepEqual(values('translate'),[[140,150],[90,150]]);
  assert.deepEqual(values('rotate'),[[0],[0]]);
  assert.equal(values('fill').length,2);
  const strokes=values('strokeStyle').flat().filter(s=>gripColors.includes(s));
  assert.deepEqual(strokes,[0,1,0,0,1,0,1,1].map(i=>gripColors[i]));
  const original=calls.splice(0);
  // Replay in reverse storage order and with a cold, packed geometry.
  world.clasps=world.clasps.map(r=>({...r,a:r.b,b:r.a,i:r.j,j:r.i,flow:-r.flow}));
  for(const b of world.living.values()){
    b.source={points:b.massPoints.flatMap(p=>[p.pos.x,p.pos.y,p.radius,...Array(POINT-3).fill(0)])};
    b.pointOffset=0;
    Object.defineProperty(b,'massPoints',{get(){throw Error('unnecessary mesh read')}});
  }
  drawGripRoutes(ctx,world,view,pair);
  assert.deepEqual(calls,original);
  calls.length=0;
  drawGripRoutes(ctx,world,view,pair,true);
  assert.equal(values('fill').length,0);
  assert.equal(values('translate').length,2);
  calls.length=0;
  assert.equal(drawGripRoutes(ctx,world,view,{a:0,b:2}),false);
  assert.deepEqual(calls,[]);
});

test('closed grips have ownership rims but no travelling parcel or arrow',()=>{
  const {world,view,ctx,calls,pair}=fixture();
  world.clasps[0].flow=0;
  world.clasps.length=1;
  drawGripRoutes(ctx,world,view,pair);
  assert.equal(calls.filter(([k])=>k==='arc').length,2);
  assert.ok(!calls.some(([k])=>k==='fill'||k==='lineTo'));
});

test('a newborn on multiple reversed grips gets one broken outline and disappears on seek or death',()=>{
  const {world,view,ctx,calls,pair}=fixture();
  pair.links=world.clasps.slice(0,2);
  pair.links[0].birthTurn={a:[2]};
  pair.links[1].birthTurn={b:[2]};
  const count=()=>{
    calls.length=0;
    shadeGripSurroundings(ctx,world,view,pair);
    return ['setLineDash','clearRect'].map(key=>calls.filter(([k])=>k===key).length);
  };
  assert.deepEqual(count(),[1,3]);
  const saved=pair.links;
  pair.links=[];
  assert.deepEqual(count(),[0,2]);
  pair.links=saved;
  world.living.delete(2);
  assert.deepEqual(count(),[0,2]);
});

test('only the two highlighted meshes and their actual bridges clear the background shade',()=>{
  const {world,view,ctx,calls,pair}=fixture();
  const [p1,p2]=world.living.get(0).massPoints;
  world.living.get(0).springs.push({p1,p2});
  shadeGripSurroundings(ctx,world,view,pair);
  assert.equal(calls.filter(([k])=>k==='arc').length,4);
  assert.equal(calls.filter(([k])=>k==='closePath').length,1);
  assert.equal(calls.filter(([k])=>k==='clearRect').length,2);
  assert.deepEqual(calls.filter(([k,v])=>k==='strokeStyle'&&gripColors.includes(v)).map(([,v])=>v),gripColors);
  calls.length=0;
  shadeGripSurroundings(ctx,world,view,pair,{});
  assert.equal(calls.filter(([k])=>k==='drawImage').length,2);
});

test('a single grip keeps both outlines across flow reversal without drawing detached springs or tinting children',()=>{
  const {world,view,ctx,calls,pair}=fixture();
  const [p1,p2]=world.living.get(0).massPoints;
  world.living.get(0).springs.push({p1,p2,detached:true});
  pair.children=[{id:2}];
  pair.links=world.clasps.slice(0,1);
  assert.ok(shadeGripSurroundings(ctx,world,view,pair));
  assert.equal(calls.filter(([k])=>k==='closePath').length,0);
  assert.equal(calls.filter(([k])=>k==='clearRect').length,3);
  assert.deepEqual(calls.filter(([k,v])=>k==='strokeStyle'&&gripColors.includes(v)).map(([,v])=>v),gripColors);
  const before=calls.splice(0);
  pair.links[0].flow*=-1;
  shadeGripSurroundings(ctx,world,view,pair);
  assert.deepEqual(before,calls);
  world.living.delete(0);
  calls.length=0;
  assert.equal(shadeGripSurroundings(ctx,world,view,pair),false);
  assert.equal(calls.length,0);
});

test('a private grip film labels new direct births separately from sprouting and pre-existing children',()=>{
  const {world}=fixture();
  const meter=gripMeter(world,0,1);
  const child=(parent,journey)=>world.living.set(world.state.nextSoftBodyId++,{parentBodyId:parent,
    observation:{journey,tick:world.tick}});
  child(0);
  assert.equal(meter.observe().children,undefined);
  world.tick++;
  child(0,[1,2]);child(2);child(1);
  const current=meter.observe();
  assert.deepEqual(current.children,[{parent:1,id:6,tick:91}]);
  world.tick++;
  child(0);
  assert.equal(meter.observe().children.length,2);
  assert.equal(current.children.length,1);
  world.living.delete(7);
  for(let i=1;i<=47;i++){
    world.tick++;
    assert.equal(meter.observe().children?.length,i<47?1:undefined);
  }
});
