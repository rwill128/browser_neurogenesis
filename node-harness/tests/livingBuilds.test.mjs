import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectSites, selectSite, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { thornColor } from '../../sim-server/public/observatory/tissues.mjs';

const key = 'growth-site-824-0';
const cell = (build, slot, nodeType, mirror = 0) => ({
  policyOrigin: 'dev/site-824-0/' + [build - 1, slot, mirror, 'tip', -1].join('/'),
  nodeType,
});
function body(prior, cells, multiple = false) {
  const program = [{ op: 'GROW', attempts: 18, site: { id: 'site-824-0' } }];
  if (multiple) program.push({ op: 'GROW', site: { id: 'site-1990-1', resumeAt: 'site-824-0' } });
  return {
    growthGenome: { growthProgram: program },
    growthProgramState: { ip: 0, siteUses: new Map([['site-824-0', prior]]) },
    massPoints: cells,
  };
}
const html = (b, pin) => sitePanel(inspectSites(b), pin, b);
const text = s => s.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');

// Material from #3078 at 12,000, rearranged so point indices are not the
// order of the builds. Both eyes came from a single payment.
test('the card separates paid groups by actual material and distinguishes a thorn from a fang', () => {
  const thorn = { ...cell(1, 0, 0), thorn: true, venomStock: 1 };
  const b = body(3, [cell(2,1,6,1), cell(3,0,0), thorn, cell(3,1,9),
    cell(1,1,4), cell(2,0,2), cell(2,1,6)], true);
  const card = html(b);
  assert.match(text(card), /Living cells by build 1 Thorn Emitter 2 Chloroplast Eye × 2 3 Fang Repulsor/);
  assert.match(card, /aria-hidden="true"/);
  assert.ok(card.includes(thornColor(thorn)));
  assert.doesNotMatch(card, /build-gap/);
  const packed = structuredClone(inspectSites(b));
  const seen = { massPoints: b.massPoints.map(({policyOrigin, ...p}) => p) };
  assert.equal(sitePanel(packed, null, seen),card);
  assert.match(text(html(b, 'growth-compare')), /1 Thorn Emitter 2 Chloroplast Eye × 2/);
  const detail = html(b, key);
  assert.doesNotMatch(detail, /build-preview/);
  assert.match(text(detail), /Build 1 Thorn Emitter Build 2 Chloroplast Eye Eye \(mirror\) Build 3 Fang Repulsor/);
  assert.deepEqual(selectSite(packed, key + '/2').cells,[5,6,0]);
});

test('one remaining group keeps its number, detached histories show ranges and no cells are invented', () => {
  const b = body(6, [cell(3,0,2)]);
  assert.match(text(html(b)), /Living cells by build 3 Chloroplast No traced cells left · builds 1–2, 4–6/);
  assert.match(text(html(b,key)), /No traced cells left · builds 1–2, 4–6/);
  b.massPoints.length = 0;
  assert.match(text(html(b)), /No traced cells left · builds 1–6/);
  assert.doesNotMatch(html(b), /build-preview|Chloroplast/);
  assert.match(text(html(b,key+'/3')), /Build 3 No traced cells/);
  b.massPoints.push(cell(6,0,8));
  assert.match(text(html(b)), /6 Attractor No traced cells left · builds 1–5/);
  b.growthProgramState.siteUses.set('site-824-0', 2);
  b.massPoints = [cell(2,0,8)];
  assert.match(text(html(b)), /2 Attractor No traced cells left · build 1/);
});

test('a long payment history stays bounded and older or ambiguous traces keep a plain summary', () => {
  const b = body(1000000,[1,2,3,4,5].map(i => cell(i,0,7)),true);
  const card = html(b);
  assert.equal(card.match(/class="build-row"/g).length,3);
  assert.match(text(card), /\+2 earlier builds still traced 3 Jet 4 Jet 5 Jet No traced cells left · builds 6–1000000/);
  assert.equal(html(b,key).match(/class="site-build"/g).length,5);
  const rows = inspectSites(b);
  delete rows[0].pattern;
  const legacy = sitePanel(rows,null,b);
  assert.doesNotMatch(legacy,/build-preview|build-gap/);
  assert.match(legacy,/Jet × 5/);
  b.massPoints[0].policyOrigin = 'dev/site-824-0/unassigned';
  assert.doesNotMatch(html(b),/build-preview|build-gap/);
  assert.doesNotMatch(html(body(1,[cell(1,0,2)])),/build-preview|build-gap/);
});
