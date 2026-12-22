import test from 'node:test';
import assert from 'node:assert/strict';
import { settleLocal } from '../../sim-server/public/full-sim/js/engine/localEnergy.mjs';

// These fixtures have an exactly representable total below capacity.
// Discover each next ring by explicit scans, independently of the mask.
function reference({massPoints: cells, springs}) {
  const q = cells.map(p => p.localReserve);
  for (let i=0; i<q.length; ++i) {
    if (!(q[i] > 100)) continue;
    let left = q[i] - 100;
    q[i] = 100;
    const seen = new Set([i]);
    let current = new Set([i]);
    while (current.size) {
      const next = new Set();
      for (const { p1, p2, detached } of springs) {
        if (detached || !p1 || !p2 || p1.detached || p2.detached) continue;
        const a = cells.indexOf(p1), b = cells.indexOf(p2);
        if (a < 0 || b < 0) continue;
        if (current.has(a) && !seen.has(b)) next.add(b);
        if (current.has(b) && !seen.has(a)) next.add(a);
      }
      const ring = [...next].sort((a,b) => a-b);
      let room = 0;
      for (const k of ring) {
        seen.add(k);
        room += Math.max(0,100-q[k]);
      }
      if (room) {
        const share = Math.min(1,left/room);
        for (const k of ring) if (q[k] < 100) q[k] += share*(100-q[k]);
        if (left <= room) break;
        left -= room;
      }
      current = next;
    }
  }
  return q;
}

const bits = values => new BigUint64Array(Float64Array.from(values).buffer);
test('several spilling cells share ordered rings, including bit 31 and longer meshes', () => {
  const scratch = {};
  for (const n of [32, 7, 24, 31, 33, 66, 32]) {
    const cells = Array.from({length:n}, (_,i) => ({localReserve:i===0 || i===n-1 ? 143 : i%2 ? 100 : 23}));
    const link = (a,b) => ({p1:cells[a],p2:cells[b]});
    const springs = cells.slice(1).map((_,i) => link(i,i+1)).reverse();
    springs.push(link(0,1),link(n-1,n-1),link(1,n-2),link(n-1,2),link(n-1,4));
    const b = {massPoints:cells,springs,currentMaxEnergy:n*100,creatureEnergy:cells.reduce((s,p)=>s+p.localReserve,0)};
    const start = cells.map(p=>p.localReserve);
    for (let k=0; k<3; ++k) {
      cells.forEach((p,i)=>{p.localReserve=start[i]});
      springs.at(-1).detached = k === 1;
      springs.at(-2).p2 = k === 1 ? cells[3] : cells[2];
      const expected = bits(reference(b));
      assert.equal(settleLocal(b,scratch),true);
      assert.deepEqual(bits(cells.map(p=>p.localReserve)),expected);
    }
  }
});

test('a missing, detached or foreign endpoint never shifts into the last cell', () => {
  const scratch = {};
  for (const invalid of [undefined,null,{}, {detached:true}]) {
    const cells = Array.from({length:32}, (_,i)=>({localReserve:i===0?120:50}));
    const b = {
      massPoints:cells, creatureEnergy:1670, currentMaxEnergy:3200,
      springs:[{p1:cells[0],p2:invalid},{p1:cells[31],p2:cells[0],detached:true},{p1:cells[1],p2:cells[0]}],
    };
    assert.equal(settleLocal(b,scratch),true);
    assert.deepEqual(cells.map(p=>p.localReserve),[100,70,...Array(30).fill(50)]);
  }
});
