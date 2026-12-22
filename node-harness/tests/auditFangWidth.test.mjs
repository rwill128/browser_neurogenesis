import test from 'node:test';
import assert from 'node:assert/strict';
import { compareWidths, measureFang } from '../../scripts/audit-fang-width.mjs';
import { widthReport } from '../../scripts/fang-width-report.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { startBiteFlow, snapshotBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';

async function beforeHit() {
  const w=await createBasin({rules:109,scale:1,habitat:'basin',seed:13,gpu:false});
  while (w.tick<33) w.step();
  return w;
}

test('a width replay carries moving gaps with the joints and measures only loaded patches',async()=>{
  async function open() {
    const w=await createBasin({rules:125,scale:1,habitat:'basin',seed:4093,gpu:false});
    while (w.tick<97) w.step();
    return w;
  }
  // compareWidths also requires the unchanged probe to reproduce the full
  // world's digest, including the angle of every cell's worn coating.
  const r=await compareWidths(open,25,10,[.2,7,14]);
  const [actual,narrow,wide,unloaded]=r.rows;
  assert.equal(narrow.hit,null);
  assert.deepEqual([actual.hit.victim,actual.hit.target,actual.hit.sectors],[26,6,4]);
  assert.equal(actual.hit.before,0);
  assert.ok(actual.hit.opposite>0 && actual.hit.paid>0);
  assert.deepEqual([wide.hit.victim,wide.hit.target,wide.hit.sectors],[26,6,6]);
  assert.ok(wide.hit.before>0 && wide.hit.clear>wide.hit.work && wide.hit.work>0);
  assert.equal(wide.hit.paid,0);
  assert.deepEqual(actual.rim.thickness,wide.rim.thickness);
  assert.equal(actual.rim.thickness.length,32);
  for (const {rim,hit} of [actual,wide]) {
    const patch=Array.from({length:rim.count},(_,i)=>rim.thickness[(rim.start+i)%32]);
    assert.equal(patch.reduce((a,b)=>a+b,0)/patch.length,hit.before);
  }
  assert.equal(unloaded.rim,undefined);
  assert.equal(unloaded.hit.work,0);
  assert.equal(unloaded.hit.clear,null);
  assert.equal(unloaded.hit.before,undefined);
  const html=widthReport(r);
  assert.equal(html.match(/Rim sections touched/g).length,2);
  assert.equal(html.match(/class="rim-strip"/g).length,2);
  assert.equal(html.match(/ · contacted/g).length,10);
  assert.match(html,/rounds contact width to whole sections/);
  assert.match(html,/No patch was sampled/);
  assert.doesNotMatch(html,/undefined|NaN|Infinity/);
});

test('changing the actual fang gene rechecks reach, cost and transfer from the same complete pose',async()=>{
  const r=await compareWidths(beforeHit,39,6,[.2,5,14]);
  assert.notEqual(r.initial,r.end);
  const [actual,narrow,middle,broad]=r.rows;
  for (const row of [actual,narrow,middle]) {
    const h=row.hit;
    assert.equal(row.tick,34);
    assert.deepEqual([h.victim,h.target],[26,3]);
    assert.equal(h.clear,h.before*(row.diameter*.015*(1+3*h.hardness)));
    assert.ok(h.work>h.clear && h.paid>0 && h.work>h.closingWork);
    assert.equal(h.after,0);
    assert.equal(h.pose.fang,actual.hit.pose.fang);
    assert.equal(h.pose.x,actual.hit.pose.x);
    assert.equal(h.pose.y,actual.hit.pose.y);
  }
  assert.ok(narrow.diameter<middle.diameter && middle.diameter<actual.diameter);
  assert.ok(narrow.baseSap<middle.baseSap && narrow.hit.paid<middle.hit.paid);
  assert.equal(broad.hit,null);
  const html=widthReport(r);
  assert.equal(html.match(/<button /g).length,4);
  assert.equal(html.match(/aria-pressed="true"/g).length,1);
  assert.match(html,/No exposed cell/);
  assert.doesNotMatch(html,/rim-strip|32-part rim/);
  assert.equal(html.match(/<fieldset /g).length,3);
  assert.equal(html.match(/Angle from head-on/g).length,3);
  assert.match(html,/Coating left after closing alone/);
  assert.ok(html.includes('data-low="'+actual.diameter*.015+'"'));
  assert.ok(html.includes('data-high="'+actual.diameter*.015*4+'"'));
  assert.ok(html.includes('data-price="'+actual.diameter*.015*(1+3*actual.hit.hardness)+'"'));
  assert.doesNotMatch(html,/undefined|Infinity|NaN/);
  const w=await beforeHit();
  try {
    startBiteFlow(w);
    const b=w.living.get(39), f=b.massPoints[5];
    const prior=f.predatorRadiusGene;
    const altered=await measureFang(w,39,6,5);
    assert.deepEqual(altered,middle);
    assert.equal(f.predatorRadiusGene,prior);
    w.biteFlow=snapshotBiteFlow(w);
    const panel=recentBites(w,b);
    assert.ok(panel.includes('Work to clear coating') && panel.includes('title="'+altered.hit.clear+' mass'));
    assert.ok(panel.includes('Work left after wear'));
  } finally { w.dispose(); }
});

test('a rejected gene leaves the contact solver and observers intact',async()=>{
  const w=await beforeHit(), finish=FangPass.prototype.finish;
  try {
    const f=w.living.get(39).massPoints[5], prior=f.predatorRadiusGene;
    await assert.rejects(measureFang(w,39,6,15),/Outside the gene range/);
    assert.equal(f.predatorRadiusGene,prior);
    assert.equal(FangPass.prototype.finish,finish);
    assert.equal('observeLoad' in w.state.spatialGrid,false);
  } finally { w.dispose(); }
});


test('width reports and the live inspector price the coating with the same pre-impact edge',async t=>{
  const w=await createBasin({rules:177,scale:1,habitat:'basin',seed:13,gpu:false});
  t.after(()=>w.dispose());
  startBiteFlow(w);
  while (w.tick<39) w.step();
  const row=await measureFang(w,39,6), {hit}=row;
  w.biteFlow=snapshotBiteFlow(w);
  const c=w.biteFlow.rows.find(r=>r.a===39 && r.b===26).contact;
  assert.ok(hit.sharpness>0 && hit.sharpness<1);
  assert.equal(hit.sharpness,c.load.sharpness);
  const price=row.diameter*.015*(1+3*hit.hardness)/hit.sharpness;
  assert.equal(hit.clear,hit.before*price);
  assert.ok(recentBites(w,w.living.get(39)).includes('title="'+hit.clear+' mass'));
  const report=()=>widthReport({seed:w.seed,scale:w.scale,rules:w.rules,rows:[row]});
  assert.ok(report().includes('data-price="'+price+'"'));
  Object.assign(hit,{sharpness:0,clear:null,paid:0,after:hit.before});
  assert.match(report(),/no cutting edge/);
  assert.doesNotMatch(report(),/No closing load|<fieldset |Infinity|NaN/);
});

test('a retracted fang reports core diameter, with no tip angle or material calculator on bare tissue',()=>{
  const hit={victim:3,target:2,hardness:.7,before:0,after:0,paid:2,work:.01,closingWork:.01,clear:0,
    tipRatio:0,normal:1,slip:.5,friction:0,pose:{fang:1,target:2,x:2.9,y:0,first:0,signed:.5}};
  const html=widthReport({seed:8,scale:4,rules:113,rows:[{id:1,cell:1,tick:5,gene:4,core:true,diameter:2,hit}]});
  assert.match(html,/2 <sup>core/);
  assert.match(html,/Core contact/);
  assert.doesNotMatch(html,/<fieldset |Angle from head-on|Gold ring shows|NaN|undefined/);
});

test('paired impact uses identical live geometry and material, continuous worlds replay their own arcs',async()=>{
  const open=async rules=>{
    const w=await createBasin({rules,scale:1,habitat:'basin',seed:4093,gpu:false});
    while(w.tick<87)w.step();
    return w;
  };
  const result=await compareWidths(()=>open(132),25,10,[6,7],true);
  const [old]=result.rows, [arc]=result.continuous;
  assert.ok(old.hit.paid>7.70 && old.hit.paid<7.71);
  assert.equal(arc.hit.victim,26);
  assert.equal(arc.hit.target,6);
  assert.deepEqual(arc.hit.pose,old.hit.pose);
  assert.deepEqual(arc.rim.thickness,old.rim.thickness);
  assert.equal(arc.hit.work,old.hit.work);
  assert.notEqual(arc.hit.clear,old.hit.clear);
  assert.ok(!Number.isInteger(arc.rim.count));
  const native=await compareWidths(()=>open(133),25,10,[]);
  assert.ok(native.rows[0].rim.arcs.length>2);
  const report=widthReport(native);
  assert.match(report,/Contact arc/);
  assert.doesNotMatch(report,/Rim sections touched|rounds contact width|undefined|NaN|Infinity/);
  await assert.rejects(compareWidths(()=>open(133),25,10,[],true),/rules 132/);
});
