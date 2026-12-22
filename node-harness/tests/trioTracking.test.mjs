import assert from 'node:assert/strict';
import test from 'node:test';
import { pairTracker } from '../../sim-server/public/observatory/pairTracker.mjs';
import { gripNetwork } from '../../sim-server/public/observatory/gripNetwork.mjs';
import { trioColors, drawGripRoutes, shadeGripSurroundings } from '../../sim-server/public/observatory/gripArrows.mjs';
import { involvesPair } from '../../sim-server/public/observatory/surfaceDraw.mjs';
import { biteLayer } from '../../sim-server/public/observatory/biteMarks.mjs';

const edge=(a,b,flow=0,i=0,j=0)=>({a,b,i,j,flow,age:7});
const triangle=[edge(0,1,.2),edge(2,0,-.3,0,1),edge(2,1,.4,1,1)];
const body=(id,x,y=115)=>({
  id, springs:[], massPoints:[x,x+1].map(u=>({pos:{x:u,y},radius:2})),
  getAveragePosition:()=>({x,y}),
});

test('the two actions share one unambiguous key per connected pair even for ID zero',()=>{
  const html=gripNetwork([...triangle,edge(2,3),edge(3,0)],2,23707,null,n=>n.toFixed(3));
  for(const key of ['0-1','0-3']){
    assert.ok(html.includes('data-grip-between="'+key+'" data-owner="2"'));
    assert.ok(html.includes('data-grip-trio="'+key+'" data-owner="2"'));
  }
  assert.match(html,/aria-label="Watch all three organisms #2, #0 and #1"/);
  assert.equal(html.match(/data-grip-trio=/g).length,2);
  assert.doesNotMatch(gripNetwork(triangle.slice(1),2,1,null,String),/data-grip-trio/);
});

function setup(t) {
  const markers=[0,1,2].map(()=>({
    style:{setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}},
    firstElementChild:{style:{},offsetWidth:64,offsetHeight:30,
      getAttribute(k){return this[k]??null;},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}},
    querySelector:()=>({setAttribute(){}}),
  }));
  const controls=[[105,0,110,48],[30,182,260,60]].map(([left,top,width,height])=>({
    getBoundingClientRect:()=>({left,top,width,height,right:left+width,bottom:top+height}),
  }));
  const root={querySelectorAll:()=>markers,ownerDocument:{querySelectorAll:()=>controls},
    getBoundingClientRect:()=>({left:0,top:0})};
  globalThis.document={getElementById:id=>id==='pairFocus'?root:{}};
  globalThis.ResizeObserver=class {observe(){} disconnect(){}};
  t.after(()=>{delete globalThis.document;delete globalThis.ResizeObserver;});
  const inspected=[],calls=[];
  const tracker=pairTracker(b=>inspected.push(b));
  const camera={view:{w:320,h:242,z:1},screenPos:p=>p,framePair(){},
    frameTrio:(a,b,c,start)=>calls.push([a.id,b.id,c.id,start])};
  const world={tick:8,version:1,living:new Map([160,90,230,231].map((x,id)=>[id,body(id,x)])),clasps:triangle};
  return {tracker,camera,world,calls,markers,inspected,root,controls};
}

test('tracking survives any missing side, quiet grips and changes in the middle animal',t=>{
  const {tracker,camera,world,calls,markers,inspected,root}=setup(t);
  tracker.startTrio(2,0,1);
  assert.equal(tracker.bitePair,null);
  assert.equal(tracker.chemistryPair,null);
  let passes=0;
  world.clasps={*[Symbol.iterator](){passes++;yield* triangle;}};
  assert.ok(tracker.update(world,camera));
  assert.ok(tracker.update(world,camera));
  assert.equal(passes,1);
  assert.deepEqual(calls.slice(0,2),[[2,0,1,true],[2,0,1,false]]);
  assert.match(markers[0].firstElementChild['aria-label'],/receives energy from #0, sends energy to #1/);
  for(const missing of [0,1,2]) {
    world.version++;
    world.clasps=triangle.filter((_,i)=>i!==missing).map(r=>({...r,flow:0}));
    world.clasps.push(edge(3,2,9));
    assert.ok(tracker.update(world,camera));
    assert.equal(tracker.trio.links.length,2);
    assert.deepEqual(markers.map(m=>m.firstElementChild.textContent),['#2','#0','#1']);
    assert.deepEqual(markers.map(m=>m.style['--tone']),trioColors);
    assert.doesNotMatch(markers[0].firstElementChild.title,/#3|energy/);
  }
  // Seeking to another sample can replace all proxies, even on a paused tick.
  const current=body(0,159);
  world.living.set(0,current);
  tracker.update(world,camera);
  markers[1].firstElementChild.onclick();
  assert.equal(inspected[0],current);
  tracker.startTrio(...tracker.trio.trioIds,true);
  tracker.update(world,camera);
  assert.deepEqual(calls.at(-1),[2,0,1,false]);
  // Two grips on one pair plus an outsider cannot hold a three-body camera.
  world.clasps=[edge(0,1),edge(1,0,0,1,1),edge(2,3)];
  assert.equal(tracker.update(world,camera),false);
  assert.ok(!tracker.active && root.hidden);
  assert.ok(markers.every(m=>!m.firstElementChild.onclick));
});

test('narrow tags avoid the controls and one another, then clear on a different watch or death',t=>{
  const {tracker,camera,world,markers,controls}=setup(t);
  tracker.startTrio(0,1,2);
  tracker.update(world,camera);
  const boxes=controls.map(b=>b.getBoundingClientRect());
  for(const {firstElementChild:b} of markers){
    const x=parseFloat(b.style.left), y=parseFloat(b.style.top);
    assert.ok(x>=32 && x<=288 && y>=15 && y<=227);
    assert.ok(!boxes.some(r=>x+32>r.left && x-32<r.right && y+15>r.top && y-15<r.bottom));
    boxes.push({left:x-32,right:x+32,top:y-15,bottom:y+15});
  }
  tracker.start(0,1);
  tracker.update(world,camera);
  assert.ok(markers[2].hidden);
  assert.equal(markers[0].firstElementChild['aria-label'],'Inspect organism #0');
  assert.equal(tracker.trio,null);
  assert.ok(tracker.bitePair);
  tracker.startTrio(0,1,2);
  world.living.delete(2);
  assert.equal(tracker.update(world,camera),false);
  assert.equal(tracker.active,false);
});

test('wrapped per-cell arrows keep endpoint colors through reversal and omit outsiders',()=>{
  const world={width:100,height:60,rules:168,living:new Map([[0,body(0,98,20)],[1,body(1,1,20)],
    [2,body(2,4,20)],[3,{get massPoints(){throw Error('unrelated mesh');}}]]),
    clasps:[...triangle,edge(1,3,9)]};
  const view={x:0,y:20,w:240,h:180,z:10};
  const group={trioIds:[2,0,1],grip:true};
  const calls=[],ctx=new Proxy({}, {get:(_,k)=>(...args)=>calls.push([k,...args]),
    set:(_,k,v)=>!!calls.push([k,v])});
  const values=k=>calls.filter(([op])=>op===k).map(([,v])=>v);
  const colors=()=>values('strokeStyle').filter(s=>trioColors.includes(s));
  assert.ok(shadeGripSurroundings(ctx,world,view,group));
  assert.deepEqual(colors(),trioColors);
  assert.equal(values('clearRect').length,3);
  assert.ok(involvesPair({a:1,b:2},group));
  assert.ok(!involvesPair({a:2,b:3},group));
  calls.length=0;
  assert.ok(drawGripRoutes(ctx,world,view,group,true));
  assert.deepEqual(values('translate'),[100,110,170]);
  assert.deepEqual(values('rotate'),[0,0,Math.PI]);
  assert.deepEqual(colors(),[1,2,1,1, 1,0,1,1, 0,2,0,0].map(i=>trioColors[i]));
  assert.equal(values('fill').length,0);
  calls.length=0;
  world.clasps=world.clasps.map(r=>({...r,flow:-r.flow}));
  drawGripRoutes(ctx,world,view,group);
  assert.deepEqual(colors(),[2,1,2,2, 0,1,0,0, 2,0,2,2].map(i=>trioColors[i]));
  assert.equal(values('fill').length,3);
  // Even below the arrow cutoff, all three outlines still show.
  calls.length=0;
  const canvas={getContext:()=>ctx};
  const layer=biteLayer(canvas,{matches:true});
  try {
    globalThis.devicePixelRatio=1;
    layer(world,{...view,z:.25},false,0,null,true,group);
    assert.equal(canvas.hidden,false);
    assert.deepEqual(colors(),trioColors);
  } finally {delete globalThis.devicePixelRatio;}
});

test('switching inspector tags preserves ID and sender colors across all three edges',t=>{
  const {tracker,camera,world,markers,inspected}=setup(t);
  const ids=[2,0,1];
  tracker.startTrio(...ids);
  for(const reverse of [false,true]){
    world.clasps=triangle.map(r=>({...r,flow:reverse?-r.flow:r.flow}));
    world.version++;
    for(const marker of markers){
      tracker.update(world,camera);
      marker.firstElementChild.onclick();
      const id=inspected.at(-1).id;
      // Opening a new inspector closes the camera, then restores its locked order.
      const locked=tracker.trio.trioIds;
      tracker.stop();
      tracker.startTrio(...locked,true);
      const html=gripNetwork(world.clasps,id,8,null,String,world.clasps,tracker.trio.trioTones);
      assert.ok(html.includes('<b style="color:'+marker.style['--tone']+'">#'+id+'</b>'));
      const peers=ids.filter(n=>n!==id).sort();
      for(const peer of peers){
        const pill='class="gn-peer" style="color:'+markers[ids.indexOf(peer)].style['--tone']+'">#'+peer;
        assert.equal(html.split(pill).length-1,2);
      }
      assert.ok(html.includes('data-grip-trio="'+peers.join('-')+'" data-owner="'+id+'" aria-current="true"'));
      assert.equal(html.match(/aria-current=/g).length,1);
      for(const {a,b,flow} of world.clasps){
        const sender=flow>0?a:b;
        assert.ok(html.includes('style="color:'+trioColors[ids.indexOf(sender)]+'">'+Math.abs(flow)+' energy'));
      }
    }
  }
});

test('other neighbors, wash marks and later sessions cannot inherit the current trio',t=>{
  const {tracker,camera,world}=setup(t);
  const rows=[...triangle,edge(1,0,.2,1,1),edge(3,2,.9),{...edge(3,0),scrubA:.00001,scrubB:.002}];
  const diagram=(owner=2)=>gripNetwork(rows,owner,8,null,String,rows,tracker.trio?.trioTones);
  const ordinary=diagram(), outsider=diagram(3);
  tracker.startTrio(2,0,1);
  const html=diagram();
  assert.equal(diagram(3),outsider);
  assert.equal(html.match(/aria-current=/g).length,1);
  assert.match(html,/data-grip-trio="0-3" data-owner="2" aria-label="Watch all three/);
  assert.match(html,/Watching all three organisms #2, #0 and #1/);
  assert.match(html,/gn-wire gn-wash gn-trace">Trace wash/);
  assert.match(html,/gn-wire gn-wash gn-in">Wash 0.0020/);
  assert.match(html,/style="color:#c4d4e4">#3/);
  assert.match(html,/style="color:#c4d4e4">0.9 energy/);
  // Same amount in opposite directions on different cells.
  assert.match(html,/grip-sent" style="color:#76f3ce">0.2 energy/);
  assert.match(html,/grip-received gn-in" style="color:#d8bbff">0.2 energy/);
  tracker.stop();
  assert.equal(diagram(),ordinary);
  tracker.startTrio(2,0,3);
  assert.match(diagram(),/Watching all three organisms #2, #0 and #3/);
  assert.match(diagram(),/style="color:#c4d4e4">#1/);
  tracker.startChemistry(1,2);
  assert.equal(diagram(),ordinary);
  tracker.startTrio(0,1,2);
  world.clasps=[edge(0,1),edge(0,3)];
  assert.equal(tracker.update(world,camera),false);
  assert.equal(diagram(),ordinary);
});

test('birth marks follow individual grips across a paused seek, tag switch and return to pair',t=>{
  const {tracker,camera,markers,world}=setup(t);
  const tag=i=>markers[i].firstElementChild;
  const event={tick:7,a:[4]};
  const first={...edge(0,1,.2),birthTurn:event},second={...edge(2,0,.2,0,1),birthTurn:{tick:7,b:[4]}};
  world.clasps=[first,second,edge(1,2,.4),{...edge(0,3,.2),birthTurn:event}];
  tracker.startTrio(0,1,2);
  tracker.update(world,camera);
  assert.equal(tag(0)['data-birth-turn'],'#4 born · 2 flows reversed');
  assert.match(tag(0)['aria-label'],/Cell 1 reversed at tick 7 and still sends to #1.*Cell 2 reversed at tick 7 and still receives from #2/);
  assert.equal(tag(1)['data-birth-turn'],undefined);
  tracker.startTrio(...tracker.trio.trioIds,true);
  tracker.update(world,camera);
  assert.equal(tag(0)['data-birth-turn'],'#4 born · 2 flows reversed');
  world.clasps=[first,edge(2,0,-.2,0,1),edge(1,2,.4)];
  tracker.update(world,camera);
  assert.equal(tag(0)['data-birth-turn'],'#4 born · 1 flow reversed');
  tracker.start(1,0,null,null,true);
  tracker.update(world,camera);
  assert.equal(tag(0)['data-birth-turn'],undefined);
  assert.equal(tag(1)['data-birth-turn'],'#4 born · 1 flow reversed');
  const recorded=world.clasps;
  world.clasps=triangle;
  tracker.update(world,camera);
  assert.equal(tag(1)['data-birth-turn'],undefined);
  assert.doesNotMatch(tag(1)['aria-label'],/birth|reversed/);
  world.clasps=recorded;
  tracker.update(world,camera);
  assert.equal(tag(1)['data-birth-turn'],'#4 born · 1 flow reversed');
  tracker.stop();
  assert.equal(tag(1)['data-birth-turn'],undefined);
  tracker.start(1,0);
  assert.equal(tag(1)['data-birth-turn'],undefined);
});

test('each reversal gets one static bracket under reduced motion without changing sender hues',()=>{
  const rows=triangle.map(r=>({...r})),view={x:0,y:20,w:240,h:180,z:10};
  const world={tick:8,width:100,height:60,living:new Map([[0,body(0,98,20)],[1,body(1,1,20)],
    [2,body(2,4,20)]]),clasps:rows};
  function render(tick){
    world.tick=tick;
    const calls=[],ctx=new Proxy({}, {get:(_,k)=>(...args)=>calls.push([k,...args]),
      set:(_,k,v)=>!!calls.push([k,v])});
    drawGripRoutes(ctx,world,view,{trioIds:[0,1,2]},true);
    return calls;
  }
  const ink=commands=>commands.filter(([op,c])=>op==='strokeStyle'&&trioColors.includes(c));
  const original=render(7);
  rows[0].birthTurn={tick:8,a:[4]};
  rows[1].birthTurn={tick:8,b:[4]};
  const shown=render(8);
  assert.deepEqual(ink(shown),ink(original));
  assert.deepEqual(shown,render(9));
  assert.equal(shown.filter(([k,c])=>k==='strokeStyle'&&c==='#fff1a6').length,2);
});
