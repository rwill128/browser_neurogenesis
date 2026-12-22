import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { inspectSites, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { inspectRates, rateParent, checkRates, rateHistory, rateCaption } from '../../sim-server/public/observatory/siteRates.mjs';

const grow = (chanceScale, index = 0) => ({
  op: 'GROW', site: { id:'site-0-' + index }, chanceScale,
});
const make = (id, ...growthProgram) => ({
  id, absoluteAgeTicks: 34, massPoints: [], growthGenome: {growthProgram},
});
function example(frame) {
  const a = make(0, grow(2)), b = make(7, grow(0.5));
  const c = make(12, grow(2), grow(0.25, 1));
  Object.assign(c, { parentBodyId:0, pollenParentId:7, alleleSource:{frame} });
  const living = new Map([a,b,c].map(body => [body.id,body]));
  const sites = inspectSites(c);
  const rateProfile = inspectRates(163, c, sites, {growthChancePerTick:0.003}, living, true);
  const data = { sites, rateProfile, cross:{frame}, windows:[[34,60]], stage:0 };
  return { data, c, view:{ living, rules:163, buffers:[], development:data, selectedId:12 } };
}

test('a pollen child compares the same instruction with the non-frame parent, including ID zero', () => {
  for (const [frame,source,previous] of [[0,7,0.5],[7,0,2]]) {
    const { data, c, view } = example(frame);
    const [first, other] = data.sites;
    assert.equal(first.previousFactor, previous);
    assert.equal(other.previousFactor, undefined);
    assert.equal(data.rateProfile.source, source);
    checkRates(view, c, data);
    const button = rateHistory(first, data.rateProfile, c);
    assert.match(button, frame ? /Seed parent #0.*Same factor/ : /Pollen parent #7.*Child \+300%/);
    for (const w of [view, {...view,buffers:null}]) {
      assert.equal(rateParent(w,c,source,first.key), w.living.get(source));
      assert.equal(rateParent(w,c,source,other.key), undefined);
      assert.equal(rateParent(w,c,frame,first.key), undefined);
    }
    view.selectedId = source;
    assert.equal(rateParent(view,c,source,first.key), undefined);
    view.living.delete(source);
    assert.equal(rateParent({...view,buffers:null},c,source,first.key), undefined);
  }
});

test('new copies, duplicate addresses, missing parents and unverified receipts do not imply a rate change', () => {
  const { c, view } = example(0);
  const program = c.growthGenome.growthProgram;
  program[1].site.copiedFrom = program[0].site.id;
  function read(receipt=true) {
    const sites=inspectSites(c);
    inspectRates(163,c,sites,{growthChancePerTick:0.002},view.living,receipt);
    assert(sites.every(row => row.previousFactor === undefined));
  }
  read(false);
  view.living.get(7).growthGenome.growthProgram.push(grow(1));
  read();
  view.living.delete(7);
  read();
  const rows = inspectSites(c);
  assert.equal(inspectRates(162,c,rows,{growthChancePerTick:0.001},view.living,true),undefined);
  assert.equal(rateCaption(rows[0]),'');
});

test('validate rates on the correct body, at the correct age and with a unique, living source', () => {
  const { view, c, data } = example(0);
  checkRates({rules:162},c,{sites:[{key:'growth-site-0-0'}]});
  assert.throws(() => checkRates({...view,rules:162},c,data));
  for (const edit of [
    d => {d.stage = -1},
    d => {d.rateProfile.source = 0},
    d => {d.rateProfile.age++},
    d => {d.rateProfile.base = Infinity},
    d => {d.sites[0].previousFactor = 4.01},
    d => {d.sites[0].factor = '2'},
    d => {d.sites[0].factor = 0},
    d => {d.sites[0].key = 'x'},
    d => {d.sites[1].key = d.sites[0].key},
    d => {delete d.rateProfile},
    d => {delete d.cross},
  ]) {
    const bad = structuredClone(data);
    edit(bad);
    assert.throws(() => checkRates(view,c,bad),/growth rate/);
  }
  view.living.delete(7);
  assert.throws(() => checkRates(view,c,data));
});

test('a single unbuilt terminal site shows its conditional chance even for the slowest rate', () => {
  const c = make(1,grow(0.1)), sites=inspectSites(c);
  const rate = inspectRates(163,c,sites,{growthChancePerTick:0.0007},null,true);
  assert.match(sitePanel(sites,sites[0].key,c,null,rate),/0.007% per funded attempt/);
  assert.equal(sitePanel(inspectSites(c),null,c),'');
});

test('the current age window agrees with the engine and survives selection across the worker boundary', async t => {
  const w = await createBasin({rules:163, seed:1321, scale:1, habitat:'archipelago', controller:'adaptive', gpu:false});
  t.after(() => w.dispose());
  const b = w.population[0], g=b.growthGenome;
  g.growthStages=[{ startAgeTicks:2,endAgeTicks:4,profile:{...g,growthChancePerTick:0.003}}];
  g.growthChancePerTick=0.002;
  g.growthProgram[0].chanceScale=1.25;
  for (const age of [1,2,4,5]) {
    b.absoluteAgeTicks=age;
    const data=inspectDevelopment(b,163,w.fluid,w.living);
    assert.equal(data.rateProfile.base,b._resolveGrowthProfileForAge(g,age).growthChancePerTick);
    assert.equal(data.sites[0].factor,1.25);
    assert.match(rateCaption(data.sites[0],data.rateProfile),age===1||age===5 ? /0.25%/ : /0.375%/);
  }
  b.absoluteAgeTicks=0;
  const {packet}=packView(w,b.id);
  const v=unpackView(packet);
  assert.equal(v.development.sites[0].factor,1.25);
  packet.detail.development.rateProfile.age++;
  assert.throws(() => unpackView(packet),/growth rate/);
});
