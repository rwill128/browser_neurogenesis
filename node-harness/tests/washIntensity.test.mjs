import assert from 'node:assert/strict';
import test from 'node:test';
import { drawPulses, STING_COLOR, WASH_COLOR } from '../../sim-server/public/observatory/surfaceDraw.mjs';
import { TRACE_WASH } from '../../sim-server/public/observatory/washDye.mjs';
import { gripNetwork } from '../../sim-server/public/observatory/gripNetwork.mjs';

// Two held chloroplasts straddling the world seam. No mesh or clock state
// is shared across drawings. Keep the two actual R168 drops at 23,720.
const large=.0014057180766717376, trace=1.12960338187727e-7;
const pulse=(clean,a=0)=>({tick:23720,a,i:0,b:1-a,j:0,sting:0,clean,venomRemoved:0,
  wash:{dyeBefore:clean,dyeAfter:0,cost:8*clean},series:{start:23702,after:.7}});
const site=x=>({source:{points:Float32Array.of(x,50,2,2<<2,0,0)},pointOffset:0,
  get massPoints(){throw Error('unpacked unrelated cells');}});

function draw(rows,{tick=23720,reduced=false}={}) {
  const state=[],strokes=[],drops=[];
  let angle=0,path=[];
  const ctx={
    globalAlpha:1,
    save(){state.push([angle,this.globalAlpha]);},restore(){[angle,this.globalAlpha]=state.pop();},
    translate(){},rotate(r){angle+=r;},beginPath(){path=[];},
    moveTo(x,y){path.push({x,y});},lineTo(x,y){path.push({x,y});},
    arc(x,y,r,start,end){path.push({x,y,r,start,end});},
    stroke(){strokes.push({color:this.strokeStyle,width:this.lineWidth,path,angle});},
    fill(){drops.push({color:this.fillStyle,opacity:this.globalAlpha,path});}
  };
  const world={width:100,height:100,rules:168,tick,living:new Map([[0,site(98)],[1,site(2)]])};
  drawPulses(ctx,world,{x:0,y:50,z:10,w:200,h:200},rows,{a:0,b:1},null,reduced);
  assert.equal(state.length,0);
  return {drops,strokes,
    rims:strokes.filter(s=>s.color===WASH_COLOR && s.path[0].x===0),
    darts:strokes.filter(s=>s.color==='#fff' && s.path.length===3)};
}

test('the trace stays visible beside a stronger wash on the same grip, with the energy axis clear',()=>{
  const tiny=draw([pulse(trace)]), heavy=draw([pulse(large)]);
  assert.equal(tiny.drops.length,1);
  assert.ok(tiny.drops[0].opacity>0 && tiny.drops[0].path[0].r>0);
  assert.equal(heavy.drops.length,4);
  const {rims,darts}=draw([pulse(large),pulse(trace,1)]);
  assert.equal(rims.length,8);
  assert.ok(rims[0].width>2*rims[4].width);
  assert.ok(rims[4].width>0);
  assert.equal(darts.length,2);
  for(const [i,{angle,path}] of darts.entries()){
    const sign=i===0?-1:1;
    // The chevrons occupy opposite sides of a horizontal grip.
    assert.ok(path.every(p=>sign*Math.cos(angle)*p.y>9));
    assert.ok((path[1].x-path[0].x)*Math.cos(angle)*sign<0);
  }
  const original=pulse(trace);
  const expensive={...original,wash:{...original.wash,cost:4},series:{...original.series,paid:10}};
  assert.deepEqual(draw([expensive]),tiny);
});

test('trace labeling has an exact threshold while width and moving trail opacity change smoothly',()=>{
  for(const scale of [.99999999,1,1.00000001]){
    const amount=scale*TRACE_WASH;
    const links=[{a:0,b:1,scrubB:amount},{a:0,b:2}];
    assert.equal(gripNetwork(links,0,1,null,String).includes('Trace wash'),scale<1);
  }
  const values=[trace,TRACE_WASH*(1-1e-8),TRACE_WASH,TRACE_WASH*(1+1e-8),large,1];
  const samples=values.map(n=>draw([pulse(n)]));
  const widths=samples.map(s=>s.rims[0].width);
  assert.ok(widths.every((w,i)=>!i || w>widths[i-1]));
  assert.ok(widths[3]-widths[1]<1e-6);
  assert.ok(Math.abs(samples[3].drops[1].opacity-samples[1].drops[1].opacity)<1e-6);
});

test('the measured activity, unblock, venom and aging cues remain distinct from the drop',()=>{
  const rows=[{...pulse(trace),lift:23719}], stronger=[{...pulse(large),lift:23719}];
  const fixed=draw(rows,{reduced:true}), bold=draw(stronger,{reduced:true});
  assert.equal(fixed.drops.length,0);
  assert.ok(fixed.rims[0].width<bold.rims[0].width);
  const indicators=frame=>frame.strokes.filter(s=>s.color==='#ffdb83' || s.color==='#fff' && s.path.length===1);
  assert.equal(indicators(fixed).length,5);
  assert.deepEqual(indicators(fixed),indicators(bold));
  assert.equal(indicators(fixed)[0].path[0].end,2*Math.PI*.7);
  const mixed=draw([{...pulse(trace),venomRemoved:trace/2,wash:{...pulse(trace).wash,dyeBefore:trace/2}}]);
  assert.deepEqual(mixed.drops.map(d=>d.color),[STING_COLOR,'#ff8582']);
  const legacy={...pulse(trace),wash:undefined,series:undefined};
  assert.equal(indicators(draw([legacy])).length,0);
  const original=draw(rows);
  assert.notDeepEqual(draw(rows,{tick:23721}).drops,original.drops);
  assert.equal(draw(rows,{tick:23721}).darts.length,0);
  assert.equal(draw(rows,{tick:23737}).drops.length,0);
  assert.equal(draw(rows,{tick:23744}).strokes.length,0);
  assert.deepEqual(draw(rows),original);
});
