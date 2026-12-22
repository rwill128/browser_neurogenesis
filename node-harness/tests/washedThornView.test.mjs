import assert from 'node:assert/strict';
import test from 'node:test';
import { drawPulses } from '../../sim-server/public/observatory/surfaceDraw.mjs';
import { gripFilm } from '../../sim-server/public/observatory/claspFilm.mjs';
import { POINT } from '../../sim-server/public/observatory/displayGeometry.mjs';

const view={x:50,y:50,w:960,h:600,z:10};
function fixture(){
  const body=(id,x)=>({id,springs:[],massPoints:[{pos:{x,y:50},radius:1}],getAveragePosition:()=>({x,y:50})});
  const a=body(1,40),b=body(2,60);
  Object.assign(b.massPoints[0],{nodeType:0,thorn:true});
  const pulse={a:1,i:0,b:2,j:0,tick:74,clean:.1,sting:0,venomRemoved:0,
    wash:{dyeBefore:.2,dyeAfter:.1,toxin:0,mucus:0,cost:.2},bite:{tick:95,washed:74,removed:3,thorn:true}};
  return {tick:100,width:100,height:100,rules:161,fieldForces:[],surfacePulses:[pulse],living:new Map([[1,a],[2,b]])};
}

function trace(){
  const fills=[],labels=[],strokes=[],shifts=[];
  let diamonds=0;
  const ctx=new Proxy({
    translate:(x,y)=>shifts.push([x,y]),
    beginPath:()=>{diamonds=0},
    closePath:()=>{diamonds++},
    stroke(){strokes.push(this.strokeStyle)},
    fill(){fills.push([this.fillStyle,diamonds])},
    fillText:s=>labels.push(s),
    measureText:()=>({width:160}),
  },{get:(o,k)=>o[k]??(()=>{})});
  return {ctx,fills,labels,strokes,shifts};
}

test('four ivory diamonds follow only the paying cell after release in live and lazy replay views',()=>{
  const world=fixture();
  for(const reduced of [false,true]){
    const {ctx,fills,shifts,strokes}=trace();
    const pair={a:2,b:1};
    assert.ok(drawPulses(ctx,world,view,world.surfacePulses,pair,null,reduced));
    assert.deepEqual(shifts,[[380,300]]);
    assert.deepEqual(fills,[['#ffefcb',4]]);
    assert.ok(!strokes.includes('#ff6966'));
    // The recorded coordinates suffice for marking the cleaner.
    const points=new Float32Array(POINT);
    points.set([40,50,1]);
    world.living.set(1,{id:1,pointOffset:0,source:{points},get massPoints(){throw Error('Expanded mesh')}});
  }
  world.tick=119;
  assert.equal(drawPulses(trace().ctx,world,view,world.surfacePulses,null,null),false);
});

test('the pair film distinguishes a washed thorn from a washed fang after the grip breaks',t=>{
  const previous=globalThis.document;
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  for(const thorn of [true,false]){
    const w=fixture(),{ctx,labels,fills,strokes}=trace();
    if(!thorn){
      delete w.surfacePulses[0].bite.thorn;
      delete w.living.get(2).massPoints[0].thorn;
    }
    globalThis.document={createElement:()=>({getContext:()=>ctx})};
    const film=gripFilm({width:view.w,height:view.h},w,2,1);
    const row=film.observe();
    assert.equal(row.links.length,0);
    film.draw(view,row);
    assert.deepEqual(labels.slice(0,2),thorn?['#2  ·  Pierced its cleaner','#1  ·  Cleaner pierced']:
      ['#2  ·  Bit its cleaner','#1  ·  Cleaner bitten']);
    assert.equal(fills.some(([color,n])=>color==='#ffefcb' && n===4),thorn);
    assert.equal(strokes.includes('#ff6966'),!thorn);
  }
});

test('a low cleaner callout stays clear of the wash card when the pair also exchanged energy',t=>{
  const previous=globalThis.document;
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const w=fixture(),{ctx}=trace(),boxes=[];
  w.surfacePulses[0].tick=99;
  delete w.surfacePulses[0].bite;
  w.living.get(1).getAveragePosition=()=>({x:40,y:67});
  ctx.roundRect=(x,y,width,height)=>boxes.push({x,y,width,height});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const film=gripFilm({width:view.w,height:view.h},w,1,2);
  film.draw(view,{...film.observe(),received:1});
  const name=boxes.find(b=>b.height===32 && b.y>0);
  const wash=boxes.find(b=>b.height===44);
  assert.ok(name.y+name.height+5 < wash.y);
});

test('film labels keep the last wash separate from wash spending and transferred energy',t=>{
  const previous=globalThis.document;
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
  const w=fixture(),{ctx,labels}=trace(),r=w.surfacePulses[0];
  r.tick=w.tick;
  delete r.bite;
  r.series={start:71,first:.75,before:.9998692644549837,after:1,paid:.2969770976349648};
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const film=gripFilm({width:view.w,height:view.h},w,1,2);
  film.draw(view,{...film.observe(),received:36.77,transfer:{names:['Eye 1','Thorn 1'],forward:false}});
  assert.ok(labels.includes('>99.9%') && labels.includes('100%'));
  assert.ok(labels.includes('#1 paid 0.297 energy in 30 washes'));
  assert.ok(labels.some(text=>text.includes('Energy since first frame')));
});
