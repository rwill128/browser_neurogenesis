import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { inspectFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { filterGeometry, filterMatch, filterPanel } from '../../sim-server/public/observatory/filterView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const reading = (key,value) => key+' '+value+'\n';
const span = { a:1,b:9,bow:2,rest:12,integrity:.75,load:6,caught:3,meals:7,cost:.2,tears:1,spilled:1,tornAt:0 };

test('both halves follow the physical bow and stop short of one another during repair', () => {
  const cells = [{pos:{x:0,y:1}},{pos:{x:8,y:1}}];
  const halves = (integrity,bow=2) => {
    const pieces = [];
    filterGeometry({...span, a:0,b:1,bow,integrity},cells,(...line)=>pieces.push(line));
    return pieces;
  };
  assert.deepEqual(halves(.25), [[0,1,4,3,.25,.5,.5],[8,1,4,3,.25,.5,-.5]]);
  assert.equal(halves(1,-2)[1][3],-1);
  assert.ok(halves(.24)[0][2] < halves(.24)[1][2]);
  filterGeometry({...span,a:-1,b:-1},cells,()=>assert.fail('detached'));
});

async function example(t) {
  const world = await createBasin({ seed:1321, scale:1, habitat:'archipelago', rules:152, controller:'adaptive', gpu:false });
  t.after(() => world.dispose());
  const body = world.living.get(4);
  const fang = body.massPoints[6];
  assert.equal(fang.nodeType,0);
  assert.ok(visibleFang(body,fang,world.rules));
  assert.equal(body.massPoints[1].nodeType,1);
  assert.equal(body.massPoints[9].nodeType,1);
  body.filterWeb = {...span};
  body.surfaceGenes.mucus = .7;
  fang.fouling = 1;
  return {world,body,fang};
}

test('the finder distinguishes capture, digestion, repair, loss and a fouled tooth', async t => {
  const { world,body,fang } = await example(t);
  const count = key => observeLife(world,key).count;
  assert.equal(count('filterLoaded'),1);
  assert.equal(count('filterTorn'),0);
  assert.equal(observeLife(world,'filterOpen',null,null,false,'fouled').count,1);
  assert.ok(!visibleFang(body,fang,152));
  assert.match(fangPanel(body,inspectFangs(body,152),152,reading),/Fully fouled/);
  fang.fouling = .41;
  assert.ok(visibleFang(body,fang,152));
  assert.match(filterPanel(world,body,reading).html,/Fang 7 41% fouled/);
  assert.equal(filterMatch({rules:151},body,'fouled'),false);
  Object.assign(body.filterWeb,{integrity:.1,load:0});
  assert.equal(count('filterTorn'),1);
  assert.equal(count('filterLoaded'),0);
  assert.equal(count('filterOpen'),0);
  assert.equal(count('filterFed'),1);
  Object.assign(body.filterWeb,{a:-1,b:-1,integrity:0,bow:0,rest:0});
  assert.equal(count('filterTorn'),0);
  assert.equal(count('filterFed'),1);
  assert.equal(filterPanel(world,body,reading).summary,'Detached');
});

test('worker display and recorded seeks retain the span, reject malformed records and clear stale fouling', async t => {
  const { world,body,fang } = await example(t);
  const dir = await mkdtemp(join(tmpdir(),'filter-view-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const file = join(dir,'filter.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  function check(view, present, lazy=false) {
    const b = view.living.get(body.id);
    assert.equal(filterMatch(view,b,'filterLoaded'),present);
    assert.equal(filterMatch(view,b,'fouled'),present);
    assert.deepEqual(b.filterWeb,present ? span : undefined);
    const shape = makeShapeReader()(b);
    assert.equal(!!visibleFang(shape,shape.massPoints[6],view.rules),!present);
    if (lazy) assert.ok(!b.shape);
    const panel = filterPanel(view,b,reading);
    assert.equal(panel?.summary,present ? 'Holding food' : undefined);
    if (present) {
      assert.match(panel.html,/Energy delivered 7.00/);
      assert.match(panel.html,/Fang 7 100% fouled/);
    }
  }
  const { packet,transfer } = packView(world,body.id);
  const [row] = packet.filterRows;
  const [i] = row;
  assert.deepEqual(row,[i,span,.7,6,1]);
  for (const filterRows of [[],[row,row],[[i,span,.2]],[[i,{...span,a:6},.7]],[[i,{...span,b:100},.7]],
    [[i,{...span,load:NaN},.7]],[[i,null,null,1,.2]],[[i,null,null,6,1.1]],[[...row,6,.1]]])
    assert.throws(()=>unpackRecording({...packet,filterRows}),/filter|fouled/);
  check(unpackRecording(packet),true,true);
  const display = unpackDisplay(structuredClone(packet,{transfer}));
  check(display,true);
  assert.ok(display.development.fangs.find(f=>f.cell===7).fouled);
  await writer.capture(world);
  world.step();
  delete body.filterWeb;
  fang.fouling = 0;
  check(unpackDisplay(packView(world,body.id).packet,display),false);
  await writer.capture(world);
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(file)]));
  for (const i of [0,1,0]) check((await movie.frame(i)).view,i===0,true);
});
