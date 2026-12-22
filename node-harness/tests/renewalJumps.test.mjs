import assert from 'node:assert/strict';
import test from 'node:test';
import { LOCAL_RENEWAL_RULES as rules, renewalLimit } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import { checkWearDetail, inspectCellWear, inspectRenewal } from '../../sim-server/public/observatory/renewalView.mjs';
import { markSupport, structuralView } from '../../sim-server/public/observatory/structuralView.mjs';

function line(biases, paid, base=.5, version=rules) {
  const points = biases.map((renewalBias,i) => ({
    pos: { x:i*3, y:0 }, radius:1, nodeType:2, ageTicks:950, maxAgeTicks:1000,
    renewalBias, renewedTicks:paid[i],
  }));
  const body = {
    id:0, massPoints:points, surfaceGenes:{renewal:base}, energyCostFromRenewal:paid.some(Boolean) ? 2 : 0,
    springs:points.slice(1).map((p2,i)=>({p1:points[i],p2})),
  };
  const data = {
    ages:points.map(p=>p.ageTicks), added:0, cellWear:inspectCellWear(body),
    membrane:{basal:{renewal:inspectRenewal(body,version)}},
  };
  const world = {rules:version,living:new Map([[0,body]])};
  const view = structuralView(body,version,data);
  return { view, body, data, world };
}

function controls(view) {
  let focused;
  const result = {innerHTML:view.html};
  const section = {
    dataset:{supportKey:view.html.match(/data-support-key="([^"]+)"/)[1],tested:view.html.match(/data-tested="(\d+)"/)[1]},
    querySelector(selector) {
      if (selector==='.support-result') return result;
      if (selector==='.sense-picker span') return {};
      if (selector==='[data-support-reset]') return {setAttribute(){}};
      if (selector.startsWith('[data-wear-jump=')) return {focus(){focused=selector}};
    },
  };
  view.bind(section);
  function jump(key, expected) {
    const match=result.innerHTML.match(new RegExp('data-wear-jump="'+key+'" data-support-cell="([0-9]+)"'));
    assert.equal(Number(match?.[1]),expected);
    const dataset={wearJump:key,supportCell:match[1]};
    section.onclick({target:{closest:()=>({dataset})}});
    assert.equal(section.dataset.tested,String(expected));
    assert.equal(focused,'[data-wear-jump="'+key+'"]');
  }
  return {section,result,jump};
}

test('renewal jumps keep the maximum-loss default, cycle ties and mark the tested cell in water', () => {
  const {view,body,data,world}=line([1,.5,0,-1,1],[0,100,70,0,110]);
  assert.equal(view.summary,'#3 · 2 at risk');
  assert.match(view.html,/data-picked="-1" data-tested="2"/);
  assert.match(view.html,/aria-label="Find cells by renewal"/);
  assert.match(view.html,/Strongest<span>2 cells/);
  assert.match(view.html,/Weakest<span>Cell #4/);
  assert.match(view.html,/Beyond base<span>2 cells/);
  const {section,jump,result}=controls(view);
  data.membrane.basal.renewal.biases.fill(0);
  data.cellWear.length=0; // selection still describes the drawn frame
  jump('high',0);
  assert.doesNotMatch(result.innerHTML,/even with unlimited supplies/);
  jump('high',4);
  assert.match(result.innerHTML,/even with unlimited supplies/);
  jump('high',0);
  jump('low',3);
  assert.match(result.innerHTML,/Inherited strength.*0% · base 50%/);
  jump('paid',1);
  assert.match(result.innerHTML,/100 ticks of wear postponed/);
  assert.match(result.innerHTML,/Beyond base<span>1 of 2/);
  assert.equal(markSupport(world,body,section).index,1);
  jump('paid',4);
  assert.match(result.innerHTML,/Beyond base<span>2 of 2/);
  jump('paid',1);
});

test('only actual payments beyond the age-specific base ceiling qualify, even with identical settings', () => {
  let bound=0;
  for(let t=0;t<950;t++) bound+=renewalLimit(t,1000,.5);
  const {view}=line([.5,.5,.5],[bound,bound+1e-10,bound+1]);
  assert.doesNotMatch(view.html,/data-wear-jump="(low|high)"/);
  assert.match(view.html,/Beyond base<span>Cell #3/);
  const {jump,result}=controls(view);
  jump('paid',2);
  assert.match(result.innerHTML,/At base strength the cell could have postponed at most/);
  assert.doesNotMatch(result.innerHTML,/benefit|success|adapt/i);
  assert.doesNotMatch(line([1,0],[]).view.html,/data-wear-jump="paid"/);
});

test('neutral, latent and older renewal records have no jump controls', () => {
  for (const fixture of [line([0,0],[]),line([-1,1],[],0),line([1,-1],[],1),
    line([-1,1],[5,10],.5,rules-1)]) {
    assert.doesNotMatch(fixture.view.html,/wear-jumps|data-wear-jump|Beyond base/);
  }
});

test('the packed finder flag must agree with the selected payments without expanding a recorded mesh', () => {
  const view = { rules, hasExtraRenewal:true, hasRenewalCounts:true };
  const proxy = { cellCount:2, pastLifespan:0, get massPoints() { throw Error('Expanded mesh'); } };
  for (const [paid,expected] of [[100,true],[70,false]]) {
    const {data}=line([1,0],[paid,0]);
    proxy.extraRenewal=expected;
    checkWearDetail(view,proxy,data);
    proxy.extraRenewal=!expected;
    assert.throws(()=>checkWearDetail(view,proxy,data),/Invalid cell wear/);
    checkWearDetail({...view,hasExtraRenewal:false},proxy,data);
  }
  assert.throws(()=>checkWearDetail(view,proxy,{}),/Invalid cell wear/);
});
