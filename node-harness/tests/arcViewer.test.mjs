import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { ARC_RULES, SECTOR_ANGLE, contactPatch, wearPatch } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { REPAIR_DELAY, depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording, validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { inspectSurface } from '../../sim-server/public/observatory/surfaceView.mjs';
import { displayedPatchMean, packShellFlash } from '../../sim-server/public/observatory/shellPacket.mjs';
import { footprintHistory } from '../../sim-server/public/observatory/surfaceFilm.mjs';
import { rimDiagram } from '../../sim-server/public/observatory/rimDiagram.mjs';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';

async function basin(t) {
  const w = await createBasin({ seed:1321, scale:1, rules:ARC_RULES, gpu:false });
  t.after(() => w.dispose());
  return w;
}

// A quarter-bin opening, then one crossing the material seam. Neither
// removes a complete display band, even after both hits on the same cell.
function wear(p, tick, left = 0) {
  const angle = .34 + left * SECTOR_ANGLE;
  const patch = contactPatch(p, { nx:-Math.cos(angle), ny:-Math.sin(angle),
    width:.25 * p.radius * SECTOR_ANGLE }, ARC_RULES);
  wearPatch(p, patch, 0, tick);
  return patch;
}

test('map packets keep a sub-bin breach, exact contact footprint and a detached inspector through NGV seeks', async t => {
  const w = await basin(t);
  const dir = await mkdtemp(join(tmpdir(),'ng-arc-')), path = join(dir, 'arcs.ngv');
  const writer = await openReviewWriter(path);
  t.after(async () => { await writer.abort(); await rm(dir,{recursive:true,force:true}); });
  await writer.capture(w);
  const blank = packView(w).packet;
  w.step();
  const b = w.population[1], p = b.massPoints[0];
  p.shell = .5;
  wear(p,w.tick);
  const patch = wear(p,w.tick,-.5);
  assert.equal(patch.start,31.875);
  assert.equal(patch.count,.25);
  assert.ok(p.ring.thickness.every(x => x > 0));
  const attacker = w.population.find(a => a !== b && a.massPoints.some(c => c.nodeType === 0));
  const fang = attacker.massPoints.find(c => c.nodeType === 0);
  w.state.spatialGrid.observeBiteFlow(attacker,b,fang,p,0,patch.before,0,0,0,0,0,undefined,undefined,0,{patch});
  const { packet, transfer } = packView(w,b.id);
  const wire = structuredClone(packet,{transfer});
  const live = unpackDisplay(wire), film = unpackRecording(wire);
  const exact = inspectSurface(b,w.rules).profile;
  assert.notEqual(exact.ring.arcs,p.ring.arcs);
  assert.equal(exact.cell,1);
  assert.deepEqual(live.development.surface.profile,exact);
  assert.equal(wire.rings[0][5],true);
  assert.equal(wire.rings[0][6],0);
  assert.ok(!validBiteFlow(wire.biteFlow,{...wire.meta,rules:132}));
  assert.ok(validBiteFlow(wire.biteFlow,wire.meta));
  for (const view of [w,live,film]) {
    assert.equal(observeLife(view,'shellBreach').body.id,b.id);
    assert.equal(displayedPatchMean(view.living.get(b.id).massPoints[0].ring),0);
    if (view === w) continue;
    assert.deepEqual(view.biteFlow.rows.find(q => q.b===b.id).footprint,[31.875,.25]);
    const projected = view.living.get(b.id).massPoints[0].ring;
    assert.equal(projected.arcs,undefined);
    assert.equal(projected.breached,true);
    assert.deepEqual([projected.angle,projected.start,projected.count],[p.ring.angle,31.875,.25]);
  }
  unpackDisplay(blank,live);
  assert.equal(observeLife(live,'shellBreach').count,0);
  await writer.capture(w);
  await writer.finish();
  p.ring.arcs.fill(0);
  const file = await openReview(new Blob([await readFile(path)]));
  for (const i of [1,0,1]) {
    const {view,detail} = await file.frame(i);
    assert.equal(observeLife(view,'shellBreach').count,i);
    assert.equal(view.living.get(b.id).shape,null);
    assert.equal(displayedPatchMean(view.living.get(b.id).massPoints[0].ring),i ? 0 : undefined);
    assert.deepEqual((await detail(b.id)).development.surface.profile,i ? exact : undefined);
  }
  const diagram = rimDiagram(exact.ring,1,ARC_RULES);
  assert.match(diagram,/Last worn arc now 0.0%. Opposite arc 50.0%/);
  assert.match(diagram,/49.2%/);
  assert.match(diagram,/32 bands/);
  for (const arcs of [null,undefined,[.1,.1,.1,.2,32,.3],[32,0],[1,NaN,32,.5]])
    assert.equal(rimDiagram({...exact.ring,arcs},1,ARC_RULES),'');
  assert.equal(rimDiagram(exact.ring,1,132),'');
});

test('the projected breach flag is versioned and consistent with completely bare map bands', async t => {
  const w = await basin(t), p = w.population[0].massPoints[0];
  p.shell = .5;
  wear(p,0);
  const {packet} = packView(w);
  const [slot,angle,start,count,samples] = packet.rings[0];
  const legacy = [slot,angle,1,1,samples];
  const read = (row,rules = ARC_RULES) => unpackDisplay({...packet,rings:[row],meta:{...packet.meta,rules}});
  for (const row of [legacy,[...legacy,1],[slot,angle,32,count,samples,true],
    [slot,angle,start,0,samples,true],[slot,angle,start,16.1,samples,true],
    [slot,angle,start,count,'00'+samples.slice(2),false]])
    assert.throws(() => read(row),/shell/);
  assert.throws(() => read([...legacy,false],132),/shell/);
  assert.throws(() => read([slot,angle,start,count,samples],132),/shell/);
  const partial = read([...legacy,false]);
  assert.equal(observeLife(partial,'shellBreach').count,0);
  assert.equal(displayedPatchMean(partial.population[0].massPoints[0].ring),undefined);
  const old = [slot,angle,start,count,samples,true];
  assert.equal(displayedPatchMean(read(old).population[0].massPoints[0].ring),undefined);
  for (const mean of [undefined,null,false,NaN,Infinity,-.001,1.001])
    assert.throws(() => read([...old,mean]),/shell/);
  assert.throws(() => read([...legacy,false,0]),/shell/);
  assert.throws(() => read([...old,0,0]),/shell/);
  assert.throws(() => read([...legacy,true,.1],132),/shell/);
});

test('a worn patch can have coating left beside an older gap and refills only when the animal repairs it', async t => {
  const w = await basin(t), b = w.population[0], p = b.massPoints[0];
  p.shell = .5;
  wear(p,0);
  const patch = contactPatch(p, { nx:1, ny:0, width:.25*p.radius*SECTOR_ANGLE }, ARC_RULES);
  wearPatch(p,patch,.125,0);
  const sample = () => {
    const ring = structuredClone(p.ring);
    const view = unpackDisplay(packView(w).packet);
    const image = view.living.get(b.id).massPoints[0].ring;
    assert.deepEqual(p.ring,ring);
    assert.equal(image.patchMean,displayedPatchMean(p.ring));
    return image;
  };
  const worn = sample();
  assert.equal(worn.breached,true);
  assert.equal(worn.patchMean,.125);
  const body = { massPoints:[p], creatureEnergy:100, energyCostFromBaseNodes:0,
    surfaceGenes:{ coat:1, bias:1, hardness:.5 } };
  p.linkCount = 1;
  depositShell(body,1/60,REPAIR_DELAY);
  assert.equal(sample().patchMean,.125);
  depositShell(body,1/60,REPAIR_DELAY+1);
  const repaired = sample();
  assert.equal(repaired.patchMean,.13);
  assert.equal(repaired.breached,false);
  assert.equal(worn.patchMean,.125);
});

test('the float shell texture distinguishes unknown, bare and newly repaired patches throughout the flash', () => {
  for (let k=0; k<=255; k++) {
    const flash = k/255;
    assert.equal(packShellFlash(flash),flash);
    assert.equal(packShellFlash(flash,{}),flash);
    for (const patchMean of [0,1e-14,.123456,1]) {
      const g = Math.fround(packShellFlash(flash,{patchMean}));
      assert.ok(g >= 2);
      assert.equal((Math.floor(g*.5)-1)/255,flash);
      assert.equal(g%2 === 0,patchMean === 0);
      assert.ok(Math.abs(g%2 - patchMean) < 1/16384);
    }
  }
});

test('the Canvas wear marker follows a fractional arc in the same orientation as its map ring', async t => {
  const w = await basin(t), b = w.population[1], p = b.massPoints[0];
  p.shell = .5;
  wear(p,0);
  wear(p,0,-.5);
  const marks = [], ctx = new Proxy({
    arc(x,y,r,a,z) {
      if (x === p.pos.x && y === p.pos.y && Math.abs(r-.925*p.radius) < 1e-10) marks.push([a,z]);
    },
  }, { get: (obj,key) => obj[key] ?? (() => {}) });
  const renderer = makeRenderer({width:600,height:440,getContext:k => k === '2d' ? ctx : null});
  renderer.draw(w,{...p.pos,w:600,h:440,z:8},0,b);
  const a = p.ring.angle + (p.ring.start - .5)*SECTOR_ANGLE;
  assert.deepEqual(marks[0],[a,a+.25*SECTOR_ANGLE]);
});

test('footprint evidence requires an identical pair of edges even when the old numeric keys collide', () => {
  const record = footprintHistory(), p = {ring:{}};
  const a = {start:1,count:1,before:.5}, b = {start:1+1/64,count:.5,before:0};
  assert.equal(a.start*32+a.count,b.start*32+b.count);
  const entry = record(p,a,10);
  entry.opening = true;
  assert.equal(record(p,b,11).opening,undefined);
  assert.equal(record(p,{...a,before:0},10+REPAIR_DELAY).opening,true);
  assert.equal(record(p,{...a,before:0},11+REPAIR_DELAY).opening,undefined);
  record(p,a,50).opening = true;
  assert.equal(record({ring:{}},a,50).opening,undefined);
});
