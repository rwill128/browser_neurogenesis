import assert from 'node:assert/strict';
import test from 'node:test';
import { debitWound, woundSupply } from '../../sim-server/public/full-sim/js/engine/woundSupply.mjs';

function cell(x,localReserve=20) {return {pos:{x,y:0},radius:1,localReserve};}
function link(p1,p2) {return {p1,p2};}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);

test('a wound draws only from direct, still-attached neighbors through the best intact path',()=>{
  const p=cell(2), q=cell(6), far=cell(7), other=cell(2), shed=cell(1);
  const s=link(p,q), broken=link(p,shed);
  const b={massPoints:[p,q,far,shed],springs:[s,link(q,far),link(other,p),broken]};
  broken.fray=1;
  near(woundSupply(b,p,20).total,25);
  s.fray=.5;
  near(woundSupply(b,p,20).total,22.5);
  s.girth=1;
  s.conductivity=1;
  near(woundSupply(b,p,20).total,20+2.5*1.5*2.25);
  const duplicate=link(q,p);
  b.springs.unshift(duplicate);
  near(woundSupply(b,p,20).total,20+2.5*1.5*2.25);
  s.detached=true;
  near(woundSupply(b,p,20).total,25);
  q.detached=true;
  assert.equal(woundSupply(b,p,20),undefined);
});

test('overlapping bites spend only remaining liquid, even with multiple links and a depleted target',()=>{
  const p=cell(0,0), q=cell(2), r=cell(4,3);
  const b={massPoints:[p,q,r],springs:[link(p,q),link(q,p),link(q,r)]};
  const first=woundSupply(b,p,0);
  near(first.total,20);
  debitWound(b,p,0,13,first);
  near(q.localReserve,7);
  const second=woundSupply(b,r,0);
  near(second.total,10);
  debitWound(b,r,0,10,second);
  for (const m of b.massPoints) near(m.localReserve,0);
  assert.equal(woundSupply(b,p,0),undefined);
});
