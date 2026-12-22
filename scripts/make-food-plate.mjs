// node scripts/make-food-plate.mjs REPLAY_FOLDER OUTPUT.json
// Consumes all seven checked outputs from scripts/replay-eye-meal.mjs.
// Keep the encounter in one coordinate system so trajectories can be overlaid.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {incident,verifyIncident} from './replay-eye-meal.mjs';
import {decodeFoodPlate} from '../sim-server/public/observatory/foodPlate.mjs';

const {start,end,launch,subject,partner}=incident;
const first=start+1,last=18100,eye=2,held=10,origin=[6576,3652];
const actors=['natural','early','grain','both','reverse','sham','inherited'];
const xy=p=>[Math.round((p.x-origin[0])*1e5),Math.round((p.y-origin[1])*1e5)];
const near=(a,b,eps=1e-10)=>assert(Math.abs(a-b)<eps,'Mismatched geometry');

function extract(d,radii,report) {
  const [{tick,id,slot,paid}]=d.receipts;
  const rows=[],minima=[null,null],seen=[];
  const {firstSight}=report;
  let atSight;
  assert.equal(d.contacts.length,1);
  assert.equal(d.contacts[0].tick,tick);
  for (const f of d.frames) {
    const p=f.grainAtTest;
    assert.deepEqual(p,f.particle);
    assert.equal(!!p,f.tick>=launch && f.tick<=tick);
    if (f.tick===launch) assert.deepEqual({...p,key:incident.key,tick:launch,lifeDecay:d.origin.lifeDecay},d.origin);
    else if (p) assert.deepEqual(p,d.frames[f.tick-first-1].after);
    if (p) assert.equal(p.r,radii[2]);
    if (f.tick===tick) {
      assert.equal(f.after,null);
      near(p.x,d.receipts[0].x);
      near(p.y,d.receipts[0].y);
    }
    if (f.tick<=last) assert.equal(f.sights.length,1);
    for (const s of f.sights) {
      assert(s.slot===eye && s.signal>0);
      if (s.match) { assert(p); seen.push(f.tick); }
    }
    // Check both original physical mouths, including the unsampled tail.
    // The winning mouth can differ from the one closest at first sight.
    function gaps(mouths) {
      assert.equal(mouths.length,2);
      return mouths.map((m,i)=>{
        assert(m.opening===[6,10][i] && m.slot===m.opening && m.r===radii[i]);
        assert(Number.isFinite(m.x+m.y));
        if (p) near(m.gap,Math.hypot(m.x-p.x,m.y-p.y)-m.r-p.r);
        return m.gap;
      });
    }
    if (f.tick===firstSight) atSight=gaps(f.openMouths);
    gaps(f.test).forEach((gap,i)=>{
      if (p && (!minima[i] || gap<minima[i].gap)) minima[i]={tick:f.tick,gap};
      assert.equal(gap<=0,id===subject && tick===f.tick && slot===f.test[i].slot);
    });
    if (f.tick<=last) rows.push(f.test.flatMap(xy).concat(p?xy(p):[]));
  }
  assert.deepEqual(seen,Array.from({length:report.seen},(_,i)=>firstSight+i));
  assert(minima.every(m=>m.tick<=last));
  near(Math.min(...minima.map(m=>m.gap)),report.minGap);
  return {firstSight,lastSight:seen.at(-1),atSight,minima,receipt:{tick,id,slot,paid},paid:report.paid,rows};
}

export async function makeFoodPlate(dir) {
  const runs={},arms={};
  let radii;
  for (const name of actors) {
    const d=JSON.parse(await readFile(join(dir,name+'.json'),'utf8'));
    assert.equal(d.arm,name);
    const report=verifyIncident(d,runs);
    runs[name]=d;
    radii??=[...d.opening.mouths.map(m=>m.r),d.origin.r];
    const arm=arms[name]=extract(d,radii,report);
    // Store repeated rows only once. Sharing requires exact equality.
    const from={grain:'natural',both:'early',reverse:'natural',sham:'natural'}[name];
    if (from) {
      const count=name==='sham'?arm.rows.length:arm.firstSight-first;
      assert.deepEqual(arm.rows.splice(0,count),arms[from].rows.slice(0,count));
      arm.from=from;
    }
  }
  const data={first,last,end,launch,subject,partner,eye,held,origin,radii,arms};
  for (const [name,arm] of Object.entries(decodeFoodPlate(data).arms)) {
    assert.equal(arm.frames.length,last-first+1);
    for (const frame of arm.frames) {
      const f=runs[name].frames[frame.tick-first];
      assert.equal(frame.sight,f.sights[0].match);
      const check=(p,m)=>{
        near(p.x+origin[0],m.x,5.01e-6);
        near(p.y+origin[1],m.y,5.01e-6);
      };
      if (frame.grain) check(frame.grain,f.grainAtTest);
      frame.mouths.forEach((m,i)=>{
        check(m,f.test[i]);
        if (frame.grain) near(m.gap,f.test[i].gap,1.5e-5);
        assert.equal(m.gap!==null && m.gap<=0,frame.paid>0 && m.slot===arm.receipt.slot);
      });
    }
  }
  return data;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [dir,file,...extra]=process.argv.slice(2);
  assert(dir&&file&&!extra.length,'Expected REPLAY_FOLDER OUTPUT.json');
  const json=JSON.stringify(await makeFoodPlate(dir))+'\n';
  assert(Buffer.byteLength(json)<30000);
  await writeFile(file,json,{flag:'wx'});
  console.log(Buffer.byteLength(json),'bytes');
}
