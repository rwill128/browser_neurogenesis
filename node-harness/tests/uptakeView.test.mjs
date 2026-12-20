import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { UPTAKE_RULES, receiveMeal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { feedingRows, feedingWatch } from '../../sim-server/public/observatory/feedingWatch.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const rules = UPTAKE_RULES;
function show(w, b) {
  return feedingRows(w, b, b.massPoints.map(p => p.ageTicks), null);
}

test('two separate physical meals agree in direct, selected worker and seekable film views', async t => {
  const w = await createBasin({ rules, seed:7319, habitat:'basin', scale:1, gpu:false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(),'uptake-'));
  t.after(() => rm(dir,{ recursive:true, force:true }));
  const path = join(dir,'meals.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const id = 15, b = w.living.get(id);
  await writer.capture(w);
  assert.match(show(w,b), /Unknown/);
  w.step();
  const readings = b.massPoints.map(p => p.intakeLastTick ?? null);
  assert.ok(readings[3] > 0 && readings[5] > 0);
  const html = show(w,b);
  assert.match(html,/Tick 1 · Plankton \+49\.42 energy/);
  assert.match(html, /Cell 4[^]*?\+49\.42 · 98% signal/);
  assert.match(html, /Cell 6[^]*?\+36\.90 · 97\.4% signal/);
  const {packet,transfer} = packView(w,id);
  assert.deepEqual(packet.detail.development.uptake, readings);
  assert.equal(packet.detail.development.cellMeals[3].plankton, readings[3]);
  assert.ok(!('uptake' in packet.counts));
  const live = unpackDisplay(structuredClone(packet,{transfer}));
  const rows = v => feedingRows(v,v.living.get(id),v.development?.ages,null);
  assert.equal(rows(live),html);
  applyViewDetail(live,null);
  assert.doesNotMatch(rows(live), /49\.42|36\.90/);
  applyViewDetail(live,inspectView(w,id));
  assert.equal(rows(live),html);
  // A damaged or newer receipt cannot be attached to this older frame.
  live.development.cellMeals[3].tick = 2;
  assert.doesNotMatch(rows(live), /Plankton \+49\.42/);
  assert.equal(show(w,b),html);
  await writer.capture(w);
  await writer.finish();
  w.step();
  assert.deepEqual(live.development.uptake,readings, 'capture does not follow later meals');
  const film = await openReview(new Blob([await readFile(path)]));
  for (const n of [1,0,1]) {
    const frame = await film.frame(n);
    applyViewDetail(frame.view,await frame.detail(id));
    if (n) assert.equal(rows(frame.view),html);
    else assert.doesNotMatch(rows(frame.view), /% signal|49\.42|36\.90/);
  }
});

test('a pin keeps a dated gross total and its signal through touch without intake', () => {
  const fang = { nodeType:NodeType.PREDATOR, intakeLastTick:0, feedingContact:true, ageTicks:7 };
  const body = { id:0, absoluteAgeTicks:7, massPoints:[fang] };
  const world = { rules, tick:73 };
  receiveMeal(fang,1);
  receiveMeal(fang,2);
  const html = show(world,body);
  assert.match(html,/Fang · Cell 1/);
  assert.match(html,/\+3\.00 · 75% signal/);
  assert.match(html,/available next tick/);
  const pin = html.match(/data-feed="([^"]+)"/)[1];
  const cells = { span:{}, small:{}, b:{ dataset:{} }, output:{} };
  const update = feedingWatch({ querySelector: name => cells[name] });
  update(world,body,pin);
  assert.equal(cells.b.textContent,'+3.00 · 75% signal');
  Object.assign(fang,{ fedLastTick:false, intakeLastTick:0 });
  world.tick++;
  update(world,body,pin);
  assert.equal(cells.b.textContent,'Touch only · 0% signal');
  assert.equal(cells.output.textContent,'Tick 73 · +3.00 · 75% signal');
  fang.feedingContact = false;
  assert.match(show(world,body),/No contact · 0% signal/);
  world.tick = 72;
  update(world,body,pin);
  assert.equal(cells.output.hidden,true);
});

test('legacy, absent, unaligned or contradictory readings fall back to the contact flag', () => {
  const mouth = { nodeType:NodeType.EATER, intakeLastTick:.00001, fedLastTick:true };
  const body = { id:8, massPoints:[mouth] };
  const w = { rules, tick:7 };
  assert.match(show(w,body), /&lt;0\.01 · &lt;0\.1% signal/);
  assert.match(show({ ...w, rules:rules-1 },body), /Energy in/);
  for (const uptake of [undefined,[],[0],[1,2],[-1],[Infinity],['2']]) {
    const v = { ...w, buffers:[], selectedId:8, development:{ uptake } };
    assert.match(show(v,body), /Energy in/);
  }
  const other = { ...w, buffers:[], selectedId:9, development:{ uptake:[2] } };
  assert.match(show(other,body), /Energy in/);
});
