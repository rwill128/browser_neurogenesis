import test from 'node:test';
import assert from 'node:assert/strict';
import { RECORD_WORDS } from '../../sim-server/public/observatory/gpuLifecycle.mjs';
import { indexCellTypes } from '../../sim-server/public/observatory/gpuAnatomy.mjs';
import { DIGESTER } from '../../sim-server/public/observatory/gpuDigestion.mjs';
import { matchesCreatureType, startingPlanLabel } from '../../sim-server/public/observatory/gpuCreatureTypes.mjs';

function snapshot(specimens) {
  const records = new Uint32Array(specimens.length*RECORD_WORDS);
  const cells = specimens.reduce((sum,b)=>sum+b.roles.length,0);
  const live = new Float32Array(4*cells), pattern = live.slice(), positions = live.slice();
  let cursor = 0;
  for (const [slot,{id,roles,alive=roles.length,founder=0,children=0}] of specimens.entries()) {
    const offset = slot*RECORD_WORDS;
    records.set([cursor,roles.length,0,0,id,0,12,founder],offset);
    records[offset+24] = children;
    for (const [j,role] of roles.entries()) {
      live[4*cursor+2] = Number(j<alive);
      pattern[4*cursor+2] = role;
      cursor++;
    }
  }
  return indexCellTypes({records,live,pattern,positions},cells);
}

test('GPU finder uses exact live feeding combinations and shares the cell index',()=>{
  const search = snapshot([
    {id:10,roles:[-1]}, {id:11,roles:[2,0],alive:1}, {id:12,roles:[1]},
    {id:13,roles:[1,2]}, {id:14,roles:[0,DIGESTER],alive:1},
    {id:15,roles:[0,2]}, {id:16,roles:[0,1]}, {id:17,roles:[0,1,2,DIGESTER],children:2},
    {id:18,roles:[0],alive:0,children:1}
  ]);
  const find = value=>search(body=>matchesCreatureType(value,body));
  for (const [i,value] of ['none','leaves','mouths','mouths-leaves','fangs','fangs-leaves','mouths-fangs','all-three'].entries()) {
    assert.deepEqual(find(value).map(b=>b.id),[10+i]);
  }
  assert.deepEqual(find('all').map(b=>b.id),[17,13,15,16,10,11,12,14]);
  assert.deepEqual(find('parents').map(b=>b.id),[17]);
  assert.deepEqual(find('hunters').map(b=>b.id),[17]);
  assert.equal(find('hunters')[0],search(DIGESTER)[0]);
});

test('GPU starting plan follows the original slot across generations and injuries',()=>{
  const population = [
    {blueprintPoints:[8,16,24].map(segmentSite=>({segmentSite})),
      blueprintSprings:[{p1Index:0,p2Index:1},{p1Index:1,p2Index:2}]},
    {blueprintPoints:[0,17,33].map(frameSite=>({frameSite}))},
    {blueprintPoints:[0,17,-33].map(frameSite=>({frameSite}))},
    {blueprintPoints:[{}]}
  ];
  const search = snapshot([1,2,0,3,9].map((founder,i)=>({id:100+i,founder,roles:[0]})));
  const find = value=>search(body=>matchesCreatureType(value,body,population));
  assert.deepEqual(find('segmented').map(b=>b.id),[102]);
  assert.deepEqual(find('radial').map(b=>b.id),[100]);
  assert.deepEqual(find('bilateral').map(b=>b.id),[101]);
  assert.deepEqual(find('free').map(b=>b.id),[103]);
  assert.equal(startingPlanLabel(find('all').at(-1),population),'Unknown');
  assert.deepEqual(find('hunters'),[]);
});
