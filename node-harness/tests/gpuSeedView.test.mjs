import test from 'node:test';
import assert from 'node:assert/strict';
import { dormantSeeds, openingStatus } from '../../sim-server/public/observatory/gpuSeedView.mjs';

test('Seed finder orders dormant embryos by displacement across both map seams',()=>{
  const data = new Float32Array(16*6).subarray(16);
  const u = new Uint32Array(data.buffer,data.byteOffset,data.length);
  function put(slot,state,x,y,fromX,fromY) {
    const at = slot*16;
    data.set([x,y,.18,.08,fromX,fromY],at+4);
    u[at+10] = 0xabcdef12;
    u[at+11] = state;
  }
  put(0,1,2,99,199,3);
  put(1,0,100,50,0,0); // already sprouted
  put(2,1,85,0,15,0);
  put(3,2,100,50,0,0); // eaten and pending retirement
  put(4,1,0,5,0,0);
  assert.deepEqual(dormantSeeds(data,{width:200,height:100}),[
    {slot:2,x:85,y:0,distance:70,released:0xabcdef12,timer:0,reserve:0},
    {slot:0,x:2,y:99,distance:5,released:0xabcdef12,timer:0,reserve:0},
    {slot:4,x:0,y:5,distance:5,released:0xabcdef12,timer:0,reserve:0},
  ]);
});

test('Seed opening status distinguishes maturation from a failed habitat or clearance check',()=>{
  assert.match(openingStatus(0x80000080,107),/21 ticks/);
  assert.match(openingStatus(0x80000081,107),/29 ticks/);
  assert.match(openingStatus(0x80010080,500),/light/);
  assert.match(openingStatus(0x20080,500),/nutrients/);
  assert.match(openingStatus(0x30080,500),/space/);
});
