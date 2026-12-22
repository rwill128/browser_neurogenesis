import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {decodeBirthPlate} from '../../sim-server/public/observatory/birthPlate.mjs';
import {birthReading} from '../../sim-server/public/observatory/birthReplay.mjs';
import {makeBirthPlate,encodeBirth,read,controls} from '../../scripts/make-birth-plate.mjs';
const data=JSON.parse(await readFile(new URL('../../sim-server/public/observatory/birthPlate.json',import.meta.url),'utf8'));
const plate=decodeBirthPlate(data), at=t=>plate.frames[t-plate.first];

test('scrubbing through birth in either direction updates the arrow, retains each tissue and clears the child',()=>{
  for(const t of [6513,6514,6555,6513,6484]) {
    const {f,parent,downstream}=birthReading(plate,t);
    const born=t>=6514;
    assert.deepEqual([parent.from,parent.to],born?[9124,6965]:[6965,9124]);
    assert.deepEqual([downstream.from,downstream.to],[9124,9037]);
    assert.equal(parent.amount,Math.abs(f.parent.flow).toFixed(4));
    assert.equal(f.energy.length,born?4:3);
    assert.deepEqual([parent.left,parent.right],['Swimmer 1','Mouth 11']);
    assert.equal(parent.leftFill>parent.rightFill,born);
  }
  for(const t of [6483,6556,6513.5,NaN])assert.throws(()=>birthReading(plate,t));
});

test('only the newborn appears at 6514 and all 51 joints have both endpoints',()=>{
  assert.deepEqual(plate.ids,[6965,9124,9037,10673]);
  assert.equal(plate.frames.length,72);
  const [before,birth]=[at(6513),at(6514)];
  assert.deepEqual([before.xy.length,before.links.length,before.energy.length],[27,42,3]);
  assert.deepEqual([birth.xy.length,birth.links.length,birth.energy.length],[33,51,4]);
  assert.equal(birth.energy[3],507);
  for(const f of plate.frames){
    for(const [i,j] of f.links)assert(f.xy[i]&&f.xy[j]&&plate.cells[i].body===plate.cells[j].body);
    assert.equal(f.xy.length,f.tick<6514?27:33);
  }
});
test('two independent routes touch four physical cells and switch only on one route',()=>{
  for(const f of plate.frames){
    const [x,y]=[f.parent,f.downstream];
    assert.deepEqual([x.a,x.b,y.a,y.b].map(i=>{
      const c=plate.cells[i];return [c.body,c.slot,c.role];
    }),[[9124,0,5],[6965,10,1],[9124,4,2],[9037,0,5]]);
    assert.equal(x.flow>0,f.tick>=6514);
    assert(y.flow>0);
    assert.equal(x.age,749+f.tick-6514);
    assert.equal(y.age,956+f.tick-6514);
    for(const g of [x,y])assert.deepEqual([g.paidA,g.paidB,g.washA,g.washB],[0,0,0,0]);
  }
  assert.equal(at(6513).parent.flow,-.08149245760489737);
  assert.equal(at(6514).parent.flow,.04643868119671721);
  assert.equal(at(6514).downstream.flow,.1408883654603353);
  assert.equal(at(6514).parent.fromFill,.6562217159525647);
  assert.equal(at(6514).parent.toFill,.3830497405782464);
});
test('deferred costs use only birth-tick evidence and retain the grant',()=>{
  const p=plate.payment;
  assert.equal(p.grant,507);assert.equal(p.overhead,61.53949119666606);
  assert.equal(p.provisions,4.2090459795655875);
  assert.equal(p.arms.late.flow,-.08134936636490443);
  assert.equal(p.arms.actual.gate,.25083694979548454);
  assert.equal(p.arms.late.gate,1);
  assert.equal(p.arms.lateGrant.paid,p.overhead);
  assert.equal(p.arms.lateOverhead.paid,p.grant);
  assert.ok(p.arms.lateGrant.flow<0&&p.arms.lateOverhead.flow>0);
  assert.equal(p.after+p.arms.actual.flow,at(6514).energy[0]);
});
test('invalid positions, routes, transfer signs, clearance, grant and timing are rejected',()=>{
  for(const alter of [
    z=>z.track=z.track.slice(4),z=>z.events[28][0].push(507),z=>z.cells[20].role=3,
    z=>z.links[0]=[0,32],z=>z.events[30][1][0]*=-1,z=>z.events[30][2][0]=0,
    z=>z.payment.grant++,z=>z.washes.push([0,1,1,0,1,0]),z=>z.birth++,
    z=>z.payment.arms.late.flow+=.0002,z=>z.payment.arms.actual.gate=1
  ]){
    const z=structuredClone(data);alter(z);
    assert.throws(()=>decodeBirthPlate(z),/Invalid birth recording/);
  }
});
const dir=process.env.BIRTH_REPLAY;
test('every displayed position and receipt regenerates from the original evidence',{skip:!dir},async()=>{
  const file=join(dir,'grips427/replay/source.json.gz');
  const study=join(dir,'grips426/birth/tracked');
  assert.deepEqual(await makeBirthPlate(file,join(dir,'grips419/big/world'),9000,study),data);
  const r=await read(file),summary=await controls(r,study);
  for(const alter of [
    z=>z.rows[31].bodies[3].cells[0].site++,
    z=>z.rows[31].bodies[1].springs.pop(),
    z=>z.rows[32].receipts[1].row.flow*=2,
    z=>z.rows[34].receipts[2].balance.paidA+=.01,
  ]){
    const z=structuredClone(r);alter(z);
    assert.throws(()=>encodeBirth(z,summary));
  }
});
