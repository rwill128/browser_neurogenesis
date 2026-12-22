import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {washFrame} from '../../sim-server/public/observatory/washStory.mjs';
import {sequence} from '../../sim-server/public/observatory/washing.mjs';

test('one measured row per full-size capture, including both sites in each frame',async()=>{
  const image=await readFile(new URL('../../sim-server/public/observatory/washing.webp',import.meta.url));
  assert.equal(image.toString('ascii',8,12),'WEBP');
  assert.equal(image.toString('ascii',12,15),'VP8');
  const x=image.toString('ascii',15,16)==='X';
  const w=x?1+image.readUIntLE(24,3):image.readUInt16LE(26)&16383;
  const h=x?1+image.readUIntLE(27,3):image.readUInt16LE(28)&16383;
  assert.deepEqual([w,h],[6*600,7*272]);
  assert.equal(sequence.length,42);
  for(let i=0;i<sequence.length;i++){
    const frame=washFrame(i);
    assert.equal(frame.tick,13288+i);
    for(const p of [frame.cleaner,frame.mouth])assert.ok(p.x>p.r && p.y>p.r && p.x+p.r<600 && p.y+p.r<272);
    assert.ok(frame.cleaner.x<frame.mouth.x);
    assert.equal(sequence[i].length,17);
    assert.ok(sequence[i].every(Number.isFinite));
    if(i){
      assert.ok(frame.cost>washFrame(i-1).cost);
      assert.ok(frame.flow>washFrame(i-1).flow);
    }
  }
  for(const i of [NaN,Infinity,-1,2.5,42])assert.throws(()=>washFrame(i),/Missing/);
});

test('recorded comparison separates dye removal, work, earned food, transfer and later clipping',()=>{
  const frames=sequence.map((_,i)=>washFrame(i));
  assert.equal(frames.find(f=>f.rows[1][0]>0).tick,13296);
  assert.equal(frames.find(f=>f.rows[2][0]>0).tick,13325);
  assert.ok(frames.every(f=>f.rows[1][1]===0 && f.rows[2][1]===0));
  assert.ok(frames[7].rows[0][0]>.8 && frames[8].rows[0][0]<.8);
  const meal=frames[38],loss=frames[40];
  assert.equal(meal.rows[2][0].toFixed(2),'4.89');
  assert.equal(meal.flow.toFixed(2),'12.55');
  assert.equal(meal.cost.toFixed(2),'1.89');
  assert.ok(meal.rows[3][0]-meal.rows[3][1]>4.8);
  assert.ok(loss.rows[3].every(n=>n<400) && Math.abs(loss.rows[3][0]-loss.rows[3][1])<.002);
  assert.deepEqual([0,8,38,40].map(i=>frames[i].phase),[0,1,2,3]);
});
