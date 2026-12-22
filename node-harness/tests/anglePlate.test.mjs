import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {decodeAnglePlate} from '../../sim-server/public/observatory/anglePlate.mjs';
import {angleCaption,drawSocket} from '../../sim-server/public/observatory/angleReplay.mjs';

const bytes=readFileSync(new URL('../../sim-server/public/observatory/anglePlate.json',import.meta.url));
const data=JSON.parse(bytes);
const {first,last,arms,sites,links}=decodeAnglePlate(data);
const expected={
  original:[375,248,205,474.3352131348013,18014,18179,18151,57],
  observed:[351,180,137,451.185737899063,18012,18162,18239,37],
  minus:[56,13,7,27.020432050526974,18211,null,18226,0],
  plus:[46,8,7,81.63643285679527,18288,null,18288,0],
};

test('the recordings align every tick and distinguish touch from a loss of energy',()=>{
  assert(bytes.length<100000);
  assert.deepEqual([first,last],[18001,18375]);
  assert.deepEqual(links,[[4,5],[5,6],[5,7]]);
  assert.deepEqual(sites.map(s=>[s.slot,s.role]),[[4,'Eye'],[5,'Fang'],[6,'Thorn'],[7,'Repulsor']]);
  assert.deepEqual(Object.keys(arms),Object.keys(expected));
  for(const [name,{frames,firstHit,minimum,peak}] of Object.entries(arms)){
    assert.equal(frames.length,375);
    let n=0,total=0,touches=0,loads=0,reduced=0;
    for(const [i,f] of frames.entries()){
      assert.equal(f.tick,first+i);
      assert.equal(f.contact,!!f.stop&&!!f.hit);
      assert(!f.loaded||f.contact);
      assert(f.loss===0||(f.loss>0&&f.loaded));
      assert(f.activity>0&&f.activity<=1&&f.reserve>=0);
      if(f.contact)touches++;
      if(f.loaded)loads++;
      if(f.loss>0)n++;
      if(f.activity<1)reduced++;
      total+=f.loss;
      assert.equal(f.total,total);
      assert.equal(f.count,n);
    }
    assert.deepEqual([touches,loads,n,total,firstHit,minimum,peak,reduced],expected[name]);
    assert.equal(frames[peak-first].loss,Math.max(...frames.map(f=>f.loss)));
    if(minimum)assert.equal(frames[minimum-first].activity,Math.min(...frames.map(f=>f.activity)));
  }
});

test('the drawing stops the fang at contact and marks only real injuries',()=>{
  const plate={first,last,arms,sites,links},strokes=[];
  const c=new Proxy({
    measureText:text=>({width:text.length*7}),
    createRadialGradient:()=>({addColorStop(){}}),
    lineTo(x,y){this.end=[x,y]},
    stroke(){strokes.push([this.strokeStyle,this.end])},
  },{get:(obj,k)=>obj[k]??(()=>{})});
  for(const arm of Object.values(arms)){
    for(const f of arm.frames){
      strokes.length=0;
      drawSocket(c,plate,f,f.tick%2===1);
      const end=f.stop??f.tip;
      assert.deepEqual(strokes.find(([color])=>color==='#e94461')[1],[178+14*end.x,112+14*end.y]);
      assert.equal(strokes.some(([color])=>color==='#ff526d'),f.loss>0);
    }
  }
  assert.match(angleCaption(plate,'observed',last),/205 injuries.+137/);
  assert.match(angleCaption(plate,'minus',last),/205 injuries.+7/);
  assert.match(angleCaption(plate,'plus',arms.original.minimum),/weakest/);
});

test('the rounded tip stops tangent to the eye within the precision of the stored positions',()=>{
  for(const {frames} of Object.values(arms))for(const {cells,tip,stop,hit} of frames){
    assert.deepEqual(cells[1],[0,0]);
    assert(tip.r>0&&Number.isFinite(tip.x+tip.y));
    if(!stop)continue;
    assert(Math.hypot(stop.x,stop.y)<=Math.hypot(tip.x,tip.y)+.002);
    assert(Math.abs(Math.hypot(hit.x-stop.x,hit.y-stop.y)-tip.r)<.002);
    assert(Math.abs(Math.hypot(hit.x-cells[0][0],hit.y-cells[0][1])-sites[0].r)<.002);
  }
});

const source=process.env.ANGLE_REPLAY;
test('optional receipt-level parity with all four private replays',{skip:!source},async()=>{
  const {makeAnglePlate}=await import('../../scripts/make-angle-plate.mjs');
  assert.deepEqual(await makeAnglePlate(source),data);
  for(const [name,run] of Object.entries(arms)){
    const path=join(source,name,'events.json.gz');
    const {frames,contacts,wounds,summary}=JSON.parse(gunzipSync(readFileSync(path)));
    const byTick=new Map(contacts.map(c=>[c.tick,c]));
    const losses=new Map(wounds.filter(w=>w.from===5035&&w.to===5035&&w.i===4&&w.j===3&&!w.thorn)
      .map(w=>[w.tick,w.removed]));
    const least=Math.min(...frames.slice(1).map(f=>f.cells[3][5]));
    assert.equal(run.minimum,least<1?frames.slice(1).find(f=>f.cells[3][5]===least).tick:null);
    assert.equal(run.angle,summary.used);
    for(const f of run.frames){
      const {cells,pass:p}=frames[f.tick-18000],c=byTick.get(f.tick);
      assert.equal(f.contact,!!c);
      assert.equal(f.loaded,!!c?.loaded);
      assert.equal(f.loss,losses.get(f.tick)??0);
      assert(Math.abs(f.reserve-cells[3][3])<.000501);
      assert(Math.abs(f.activity-cells[3][5])<.000000501);
      for(let k=0;k<4;k++){
        const [,x,y]=cells[k+3];
        assert(Math.hypot(f.cells[k][0]-(x-p.x),f.cells[k][1]-(y-p.y))<.00071);
      }
      assert.equal(f.tip.r,p.tip);
      assert(Math.hypot(f.tip.x-p.ux*p.length,f.tip.y-p.uy*p.length)<.00071);
      if(!c?.loaded)continue;
      assert(Math.hypot(f.stop.x-p.ux*c.first,f.stop.y-p.uy*c.first)<.001);
      assert(Math.hypot(f.hit.x-p.ux*c.first-p.tip*c.nx,f.hit.y-p.uy*c.first-p.tip*c.ny)<.001);
    }
  }
});
