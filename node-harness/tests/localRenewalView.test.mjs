import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { LOCAL_RENEWAL_RULES as rules, withinRenewalBudget } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import {
  checkWearDetail, inspectCellWear, inspectRenewal, renewalPanel, supportWear, wearPanel,
} from '../../sim-server/public/observatory/renewalView.mjs';
import { structuralView } from '../../sim-server/public/observatory/structuralView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function fixture(n=2) {
  const massPoints = [
    { ageTicks:1000, maxAgeTicks:1000, renewedTicks:150, renewalStep:0, renewalBias:1 },
    { ageTicks:950, maxAgeTicks:1000, renewalBias:-1 },
  ].slice(0,n).map((p,i)=>({ ...p, nodeType:2, radius:1, pos:{x:i*3,y:0} }));
  const b = { id:4, surfaceGenes:{renewal:.5}, energyCostFromRenewal:4, massPoints,
    springs:n===1 ? [] : [{p1:massPoints[0], p2:massPoints[1]}] };
  const renewal = inspectRenewal(b,rules);
  const d = { membrane:{basal:{renewal}}, ages:massPoints.map(p=>p.ageTicks), cellWear:inspectCellWear(b) };
  return { b,d,renewal };
}

test('local strength bounds paid wear even when the body base would reject it', () => {
  const {b,d,renewal} = fixture();
  assert.equal(withinRenewalBudget(1000,1000,.5,150),false);
  assert.deepEqual(renewal.biases,[1,-1]);
  b.massPoints[0].renewalBias = 0; // the old inspection must stay detached
  const rows = supportWear(rules,2,d);
  assert.deepEqual(rows.map(p=>[p.base,p.strength,p.delayed]),[[.5,1,150],[.5,0,0]]);
  const panel = structuralView(b,rules,d).html;
  assert.match(panel,/Inherited strength.*100% · base 50%/);
  assert.match(panel,/Wear 850 of 1,000 ticks. 150 ticks of wear postponed/);
  const off = wearPanel(rows[1],'Chloroplast');
  assert.match(off,/Inherited strength.*0% · base 50%/);
  assert.match(off,/0 ticks of wear postponed/);
  const summary = renewalPanel(b,renewal,rules);
  assert.match(summary,/Inherited base 50%/);
  assert.match(summary,/Living cell strength.*0%–100%/);
  assert.match(summary,/Cell 1 strength.*100%/);
  assert.match(summary,/Renewed last step.*0 of 2 cells/);
  assert.match(summary,/Lifetime renewal.*4 energy/);
});

test('the inspector rejects missing, out-of-range and impossible local payments even for one surviving cell', () => {
  for (const n of [1,2]) {
    const {b,d,renewal} = fixture(n);
    checkWearDetail({rules},b,d);
    assert.equal(renewalPanel(b,renewal,rules-1),'');
    assert.throws(()=>checkWearDetail({rules:rules-1},b,d),/Invalid cell wear/);
    assert.throws(()=>checkWearDetail({rules},b,{...d,cellWear:undefined}),/Invalid cell wear/);
    for (const biases of [undefined,null,[],Array(n+1).fill(0),Array(n),
      ...[NaN,'1',1.01,-1.01,0].map(x=>Array(n).fill(x))]) {
      renewal.biases=biases;
      assert.throws(()=>checkWearDetail({rules},b,d),/Invalid cell wear/);
      assert.equal(renewalPanel(b,renewal,rules),'');
    }
  }
  const {b,d,renewal} = fixture();
  // A tampered non-witness payment must not pass on the first cell's budget.
  d.cellWear.push(1,1e-10);
  assert.throws(()=>checkWearDetail({rules},b,d),/Invalid cell wear/);
  d.cellWear.pop();
  d.cellWear.push(25);
  renewal.biases[1]=-.9;
  assert.ok(withinRenewalBudget(950,1000,.5,25));
  assert.throws(()=>checkWearDetail({rules},b,d),/Invalid cell wear/);
  renewal.biases[1]=0;
  checkWearDetail({rules},b,d);
});

test('local readings follow selection and movie seeks without changing earlier inspector records', async t => {
  const w=await createBasin({rules,seed:1321,habitat:'archipelago',scale:1,gpu:false});
  t.after(()=>w.dispose());
  const dir=await mkdtemp(join(tmpdir(),'ng-local-renewal-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'wear.ngv'), writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  const a=w.population.find(b=>b.massPoints.length>=3);
  const b=w.population.find(other=>other!==a);
  const expected=[];
  for(let i=0;i<2;i++){
    if(i) w.step();
    for(const animal of w.population)
      for(const [j,p] of animal.massPoints.entries()) p.renewalBias=((j+(animal===a ? 0 : 1))%3)-1;
    a.surfaceGenes.renewal=.75;
    const original=inspectRenewal(a,rules-1);
    assert.equal(Object.hasOwn(original,'biases'),false);
    assert.doesNotMatch(renewalPanel(a,original,rules-1),/Living cell strength|Inherited base/);
    const {packet,transfer}=packView(w,a.id);
    const display=unpackDisplay(structuredClone(packet,{transfer}));
    const row=display.development.membrane.basal.renewal;
    assert.deepEqual(row.biases,a.massPoints.map(p=>p.renewalBias));
    const strengths=supportWear(rules,a.massPoints.length,display.development).map(r=>r.strength);
    assert.deepEqual(strengths.slice(0,3),[.5,.75,1]);
    const card=renewalPanel(a,row,rules);
    assert.match(card,/No renewal paid yet/);
    expected.push({row,ages:display.development.ages,card});
    applyViewDetail(display,inspectView(w,b.id));
    assert.deepEqual(display.development.membrane.basal.renewal.biases,b.massPoints.map(p=>p.renewalBias));
    const bad=inspectView(w,a.id);
    delete bad.development.membrane.basal.renewal.biases;
    assert.throws(()=>applyViewDetail(display,bad),/Invalid cell wear/);
    assert.equal(display.selectedId,b.id);
    await writer.capture(w);
  }
  await writer.finish();
  const film=await openReview(new Blob([await readFile(path)]));
  for(const i of [1,0,1]){
    const {view,detail}=await film.frame(i);
    applyViewDetail(view,await detail(a.id));
    assert.ok(view.population.every(p=>!p.shape));
    const row=view.development.membrane.basal.renewal;
    assert.deepEqual(row,expected[i].row);
    assert.deepEqual(view.development.ages,expected[i].ages);
    assert.equal(renewalPanel(view.living.get(a.id),row,rules),expected[i].card);
  }
});
