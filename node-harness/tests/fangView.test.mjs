import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { inspectFangs, drawFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function jaw() {
  const a = { pos: { x: 99, y: 18 }, radius: 2, nodeType: NodeType.PREDATOR,
    predatorRadiusGene: config.PREDATOR_RADIUS_GENE_MAX/2 };
  const b = { pos: { x: 95, y: 18 } };
  return { id: 0, massPoints: [a,b], springs: [{ p1: a, p2: b }], _sanitizePredatorRadiusGene: x => x };
}
const view = { w: 200, h: 100, z: 4, x: 1, y: 18 };
const scene = body => ({ rules: 111, width: 100, height: 100, living: new Map([[0,body]]) });
const row = (key,value) => key + ' ' + value;
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-9);
function paint(w, v=view) {
  const circles = [], labels = [], noop = () => {};
  const ctx = { save: noop, restore: noop, moveTo: noop, lineTo: noop, beginPath: noop,
    stroke: noop, fill: noop, strokeText: noop, arc(x,y,r) { circles.push([x,y,r]); },
    fillText(s) { labels.push(s); } };
  const drawn = drawFangs(ctx,w,v,0);
  return { circles, labels, drawn };
}

test('an inactive fang loses its projected bite ring until the tissue can feed again', () => {
  const body = jaw(), w = { ...scene(body), rules: 149 };
  body.massPoints[0].dyeLoad = .8;
  assert.deepEqual(paint(w).circles, []);
  assert.match(fangPanel(body, inspectFangs(body,149),149,row), /Cell 1 Disabled by cyan/);
  body.massPoints[0].dyeLoad = .79;
  assert.equal(paint(w).circles.length, 1);
});

test('the rounded tip has its physical width, projects through a seam and retracts at opposing joints', () => {
  const body = jaw(), w = scene(body), [fang] = body.massPoints;
  const [t] = inspectFangs(body,111);
  close(t.tip,.98);
  close(t.dx,3.42);
  close(t.dy,0);
  const world = paint(w);
  assert.ok(world.drawn);
  close(world.circles[0][0], 100 + 4*(3.42-2));
  close(world.circles[0][1],50);
  close(world.circles[0][2],3.92);
  assert.match(fangPanel(body,[t],111,row),/1.96 wide · 2.40 beyond rim/);
  const other = { pos:{x:102,y:22} };
  body.springs.push({p1:other,p2:fang});
  const [u] = inspectFangs(body,111);
  assert.equal(u.tip,t.tip);
  assert.ok(Math.hypot(u.dx,u.dy) < t.dx);
  assert.ok(u.dy < 0);
  other.pos.y = 18;
  const folded = inspectFangs(body,111);
  assert.match(fangPanel(body,folded,111,row),/Cell 1 Cell only/);
  assert.deepEqual(paint(w).circles,[]);
  assert.deepEqual(paint(w,{...view,z:8}).labels,['1']);
  body.springs[1].detached=true;
  assert.deepEqual(inspectFangs(body,111),[t]);
  fang.detached = true;
  assert.equal(inspectFangs(body,111),undefined);
});

test('missing, stale or impossible measurements cannot draw reach on another cell', () => {
  const body = jaw(), w = scene(body), [t] = inspectFangs(body,111);
  assert.equal(inspectFangs(body,108),undefined);
  Object.assign(w,{buffers:[], selectedId:0, development:{}});
  for (const fangs of [undefined, [], [null], [t,t], [{...t,cell:2}], [{...t,cell:'<svg>'}],
    [{...t,dx:9}], [{...t,dy:NaN}], [{...t,tip:0}], [{...t,tip:-.5}]]) {
    w.development.fangs=fangs;
    assert.equal(fangPanel(body,fangs,111,row),'');
    assert.equal(paint(w).drawn,false);
  }
  w.development.fangs=[t];
  assert.equal(paint(w).drawn,true);
  assert.equal(paint(w,{...view,z:1}).drawn,false);
  w.selectedId=1;
  assert.equal(paint(w).drawn,false);
  w.selectedId=0;
  w.rules=108;
  assert.equal(paint(w).drawn,false);
});

test('worker and recorded inspection preserve the measured pose and leave the solver untouched', async t => {
  const w = await createBasin({seed:1321,scale:1,gpu:false,rules:111});
  t.after(()=>w.dispose());
  const dir = await mkdtemp(join(tmpdir(),'fang-view-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'tips.ngv'), writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  const b=w.population.find(b=>inspectFangs(b,111)?.some(f=>f.tip));
  const first=inspectFangs(b,111);
  const before=await digest(w);
  const { packet, transfer }=packView(w,b.id);
  const live=unpackDisplay(structuredClone(packet,{transfer}));
  assert.deepEqual(live.development.fangs, first);
  await writer.capture(w);
  assert.equal(await digest(w),before);
  for(let i=0;i<6;i++) w.step();
  const second=inspectFangs(b,111);
  assert.notDeepEqual(second,first);
  await writer.capture(w);
  await writer.finish();
  const movie=await openReview(new Blob([await readFile(file)]));
  for(const index of [1,0,1]) {
    const {view,detail}=await movie.frame(index);
    applyViewDetail(view,await detail(b.id));
    assert.deepEqual(view.development.fangs,index?second:first);
    assert.match(fangPanel(view.living.get(b.id),view.development.fangs,111,row),/Fang reach/);
  }
});
