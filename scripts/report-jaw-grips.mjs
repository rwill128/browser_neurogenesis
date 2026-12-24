#!/usr/bin/env node
// Summarize physical grips separately from paid ticks. Several cells can
// hold one partner. Credit each positive withdrawal only once per animal.
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const read=file=>JSON.parse(readFileSync(file,'utf8'));
const id=(a,b,start,hand)=>JSON.stringify([a,b,start,hand]);
// Check both vectors against the line joining the sockets. Opposed axes
// alone can describe two teeth pointing away from one another.
function inwardTicks(frames,hits){
  const ticks=new Map();
  for(const h of hits){
    if(!ticks.has(h.tick))ticks.set(h.tick,new Set());
    ticks.get(h.tick).add(h.fang);
  }
  let inward=0;
  for(const {tick,a} of frames){
    const keys=ticks.get(tick);
    if(!(keys?.size>=2))continue;
    const teeth=a.cells.filter(p=>keys.has(p.k)&&p.tip);
    if(teeth.some((p,i)=>teeth.slice(i+1).some(q=>{
      const [x,y]=p.tip,[u,v]=q.tip;
      const dx=q.xy[0]-p.xy[0],dy=q.xy[1]-p.xy[1];
      return x*dx+y*dy>0 && u*dx+v*dy<0 && x*u+y*v<-.5*Math.hypot(x,y)*Math.hypot(u,v);
    })))inward++;
  }
  return inward;
}
function survey(dir){
  const files=readdirSync(dir).filter(f=>/^\d+\.json$/.test(f)).sort((a,b)=>parseInt(a)-parseInt(b));
  assert.ok(files.length,dir);
  const events=new Map(),withMeal=new Set(),muscle=new Set(),switched=new Set(),pairs=new Set();
  const opposedPairs=new Set();
  let old,food=0,total=0,opposed=0;
  const receipts=[];
  for(const file of files){
    const r=read(dir+'/'+file);
    assert.equal(r.tick,parseInt(file));
    if(old){
      for(const k of ['rules','scale','seed','habitat','controller'])assert.equal(r[k],old[k]);
      assert.ok(r.tick>old.tick && r.tick-old.tick<=600);
    }else assert.ok(r.tick<=600);
    for(const e of r.events){
      const key=id(e.a,e.b,e.start,e.hand);
      assert.ok(!events.has(key));
      events.set(key,e);
    }
    for(const m of r.meals){
      receipts.push(m);
      assert.ok(m.t>(old?.tick??0)&&m.t<=r.tick&&m.paid>0);
      total+=m.paid;
      if(!m.grips)continue;
      food+=m.paid;
      pairs.add(m.a+'-'+m.b);
      for(const g of m.grips){
        const key=id(m.a,m.b,g.start,g.hand),e=events.get(key);
        assert.ok(e && e.held===g.held && m.t>g.start && g.age===m.t-g.start+e.age);
        withMeal.add(key);
        if(e.latch)switched.add(key);
        if(g.work>0)muscle.add(key);
      }
    }
    for(const [,a,b] of r.opposed){
      opposed++;
      opposedPairs.add(a+'-'+b);
    }
    assert.ok(Math.abs(r.prey-total)<1e-6*Math.max(1,total));
    old=r;
  }
  const {seed,rules,tick,bonds}=old;
  console.log({seed,rules,tick,bonds,armed:events.size,fed:withMeal.size,pairs:pairs.size,
    activeMuscle:muscle.size,switchable:switched.size,food,total,opposed,opposedPairs:opposedPairs.size});
  for(const sub of readdirSync(dir).filter(f=>/^pair-\d+-\d+-\d+$/.test(f))){
    const [a,b,first]=sub.split('-').slice(1).map(Number);
    const rows={};
    for(const name of readdirSync(dir+'/'+sub).filter(f=>f.endsWith('.json'))){
      const {info,receipts:hits,end,frames}=read(dir+'/'+sub+'/'+name);
      assert.ok(info.a.id===a&&info.b.id===b);
      const hitsBy=id=>hits.filter(m=>m.id===id);
      const paid=id=>hitsBy(id).reduce((n,m)=>n+m.paid,0);
      if(name==='normal.json'){
        const normal=receipts.filter(m=>m.t>=first&&m.t<=end&&
          ((m.a===a&&m.b===b)||(m.a===b&&m.b===a))).map(m=>[m.t,m.a,m.paid,m.fang,m.target]);
        const replay=hits.map(m=>[m.tick,m.id,m.paid,m.fang,m.target]);
        if(JSON.stringify(normal)!==JSON.stringify(replay))console.warn(sub,'differs from original survey');
      }
      rows[name.slice(0,-5)]={end,first:hitsBy(a)[0]?.tick,gained:paid(a),lost:paid(b),inward:inwardTicks(frames,hitsBy(a))};
    }
    if(rows.normal)console.log(sub,rows);
    else console.warn(sub,'No verified replay');
  }
}
if(process.argv.length<3)throw Error('Usage: node scripts/report-jaw-grips.mjs SURVEY_DIR ...');
for(const dir of process.argv.slice(2))survey(dir);
