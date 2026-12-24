import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {encounter,metrics,readIntervals,reportContacts} from '../../scripts/report-arrival-contacts.mjs';

function point(t,i,prey=0){
  return {t,x:i*10,y:0,i,z:i===1?1:0,cells:3,energy:50,prey,food:10,light:20};
}
const pose=[1,'pose',2,2,1,3,5];
function fixture(){
  const parent={id:1,last:8,born:0,path:[point(0,0),point(1,1),point(2,1,4),point(3,2,4),
    point(6,2,6),point(7,2,8),point(8,1,8)],bites:[
      {t:2,i:1,contact:2,amount:4,victim:2},
      {t:6,i:2,contact:2,amount:2,victim:3},
      {t:7,i:2,contact:2,amount:2,victim:3}
    ],children:[{id:3,at:4,i:2}]};
  const resident={id:2,born:0,last:8,path:[point(0,2)],children:[],bites:[]};
  const child={id:3,born:4,last:8,path:[point(4,2)],children:[],bites:[]};
  const rows=[parent,resident,child];
  const world={map:{n:2,sx:10,sy:10,sites:[[1,0],[0,0],[2,0],[0,0]]},
    rows,lives:new Map(rows.map(b=>[b.id,b])),end:{seed:2,tick:7}};
  const observed=new Map([
    [3,{...point(3,2,4),events:[pose,[2,'bump']]}],
    [4,{...point(4,2,4),events:[pose,[2,'near',0,1,1,0],[2,'grip'],[2,'grip'],[2,'bump'],[1,'spared','self']]}],
    [5,{...point(5,2,4),events:[pose,[2,'near',0,1,1,1],[2,'contact',.2,.3,.1,0,5,10,.5],
      [2,'strike',0,3],[2,'spared','similar','cell'],[2,'contact',0,0,0,0,5,10,0]]}],
    [6,{...point(6,2,6),events:[pose,[3,'paid',2],[3,'contact',4,0,0,2,5,10,0],[3,'strike',2,2]]}],
    [7,{...point(7,2,8),events:[pose,[3,'paid',2],[3,'embedded',2],[3,'pull',1,false]]}]
  ]);
  return {world,observed,visit:{id:1,from:1,to:2,arrival:3,stay:5}};
}

test('a bump and several grips count once per pair and tick, excluding arrival and self',()=>{
  const {world,observed,visit}=fixture();
  const row=encounter(visit,world,observed);
  assert.equal(row.counts.bump,1);
  assert.equal(row.ticks.physical,1);
  assert.equal(row.ticks.physicalPowered,1);
  assert.equal(row.ticks.physicalAligned,undefined);
  assert.equal(row.ticks.aligned,1);
  assert.equal(row.ticks.armed,4);
  assert.equal(row.counts.spared,1);
  assert.equal(row.self.spared,1);
  assert.equal(row.counts.noWork,1);
  assert.equal(row.counts.blocked,1);
  assert.equal(row.counts.driveCost,.5);
  assert.equal(row.counts.potential,5);
});

test('separate a bite across the boundary, a paid bite on a descendant and embedded income',()=>{
  const {world,observed}=fixture();
  const {rows,all,shore}=reportContacts(world,new Map([[1,observed]]));
  assert.equal(shore.length,1);
  assert.equal(shore[0].amount,4);
  assert.equal(shore[0].victimOnBank,true);
  assert.equal(rows[0].pairs.find(p=>p.id===2).previousVictim,true);
  assert.equal(rows[0].pairs.find(p=>p.id===3).descendant,true);
  assert.equal(all.totals.gain,4);
  assert.equal(all.totals.heldIncome,2);
  assert.equal(all.residentPhysical,1);
  assert.equal(all.residentPaid,0);
  assert.equal(metrics([...rows,...rows]).subjects,1);
});

test('reject a missing pose, lost payment or mismatched replay',()=>{
  for(const change of [m=>m.delete(5),m=>m.get(4).events.shift(),
    m=>m.get(7).events.splice(1,1),m=>m.get(6).x++]){
    const {world,observed,visit}=fixture();
    change(observed);
    assert.throws(()=>encounter(visit,world,observed));
  }
});

test('count contact outside maximum reach only while an animal still has a feeding fang',()=>{
  const {world,observed,visit}=fixture();
  const row=encounter({...visit,stay:2},world,observed);
  assert.equal(metrics([row]).contactOutOfRange,0);
  const {events}=observed.get(4);
  events[1]=[2,'near',0,0,0,0];
  const read=()=>metrics([encounter({...visit,stay:2},world,observed)]);
  assert.equal(read().contactOutOfRange,1);
  assert.equal(read().singleFangOutOfRange,0);
  for(const t of [3,4])observed.get(t).events[0]=[1,'pose',1,1,1,3,5];
  assert.equal(read().singleFangOutOfRange,1);
  events[0]=[1,'pose',0,0,0,2,5];
  assert.equal(read().armedPhysical,0);
  assert.equal(read().contactOutOfRange,0);
});

test('reject repeated intervals, premature cutoff and seed mismatch', t=>{
  const dir=mkdtempSync(join(tmpdir(),'shores-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const {world}=fixture();
  const write=(from,tick,seed=2)=>writeFileSync(join(dir,tick+'.gz'),gzipSync(JSON.stringify({
    seed,from,tick,checks:[[from,1,0,0,2,5,0,0,0]],rows:[[from,1,...pose]]
  })));
  write(1,3);
  assert.throws(()=>readIntervals(world,[dir]));
  write(4,7);
  assert.deepEqual(readIntervals(world,[dir]).get(1).get(4).events,[pose]);
  assert.throws(()=>readIntervals(world,[dir,dir]));
  write(4,7,3);
  assert.throws(()=>readIntervals(world,[dir]));
});
