import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { inspectFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { filterAvailable, filterChoices, filterMatch, filterPanel } from '../../sim-server/public/observatory/filterView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const reading = (key,value) => key+' '+value+'\n';
const span = { a:1,b:9,bow:2,rest:12,integrity:.75,load:6,caught:3,meals:7,cost:.2,tears:1,spilled:1,tornAt:0 };

test('new worlds retain the feeding links and fouled tips but never grow an extra net', async t => {
  const options = { seed:1321, scale:4, habitat:'tidelands', controller:'adaptive', gpu:false };
  const old = await createBasin({ ...options, rules:213 });
  t.after(() => old.dispose());
  const world = await createBasin({ ...options, rules:214 });
  t.after(() => world.dispose());
  old.step();
  world.step();
  const previous = old.living.get(134), body = world.living.get(134);
  assert.ok(previous.filterWeb.cost > 0);
  assert.ok(!world.population.some(b => b.filterWeb));
  assert.equal(body.surfaceGenes.mucus, previous.surfaceGenes.mucus);
  const links = w => w.population.flatMap(b => b.springs.filter(s => s.mouth > 0).map(s => [b.id,s.mouth]));
  assert.ok(links(old).length > 0);
  assert.deepEqual(links(world),links(old));
  for (const [key] of filterChoices) {
    assert.ok(filterAvailable(213,key));
    assert.equal(filterAvailable(214,key),key === 'fouled');
  }
  const bytes = encodeBody(previous);
  assert.deepEqual(decodeBody(bytes,old.state,213).filterWeb,previous.filterWeb);
  assert.throws(() => decodeBody(bytes,world.state,214),/Invalid/);

  const armed = world.population.find(b => b.massPoints.some(p => p.nodeType === 0 && !p.thorn));
  const tooth = armed.massPoints.find(p => p.nodeType === 0 && !p.thorn);
  tooth.fouling = .45;
  const {packet} = packView(world,armed.id);
  assert.ok(packet.filterRows.every(row => row[1] === null && row[2] === null));
  const display = unpackDisplay(packet);
  const tip = display.living.get(armed.id);
  assert.ok(filterMatch(display,tip,'fouled'));
  assert.match(filterPanel(display,tip,reading).html,/45% fouled/);
  const slot = world.population.indexOf(body);
  const filterRows = [[slot,previous.filterWeb,body.surfaceGenes.mucus]];
  assert.throws(() => unpackRecording({...packet,filterRows}),/filter membrane/);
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

test('a legacy net does not add pixels to either Natural renderer', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const host = await startChrome({ seed:1321, scale:1, habitat:'archipelago', rules:152, controller:'adaptive' }, {
    async intervene(world, web) {
      const { makeRenderer } = await import('./observatory/renderer.mjs');
      const body = world.living.get(4);
      const view = { ...body.getAveragePosition(), w:512, h:512, z:6 };
      const same = {};
      for (const fallback of [false,true]) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = view.w;
        if (fallback) canvas.getContext('2d');
        const renderer = makeRenderer(canvas);
        function frame() {
          renderer.draw(world,view,0);
          return canvas.toDataURL();
        }
        const plain = frame();
        body.filterWeb = web;
        same[renderer.backend] = frame() === plain;
        delete body.filterWeb;
      }
      return same;
    },
  });
  t.after(() => host.dispose());
  assert.deepEqual(await host.intervene(span), { WebGL2:true, 'Canvas 2D':true });
});
