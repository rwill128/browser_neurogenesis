import assert from 'node:assert/strict';
import test from 'node:test';
import { CIRCULATION_RULES as rules, circulate, debitCell } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { measureDrains, validDrains } from '../../sim-server/public/observatory/drainView.mjs';
import { packView, unpackDisplay, unpackRecording, validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const mesh = (...levels) => ({
  massPoints: levels.map((localReserve,i) => ({ localReserve, radius: 1, pos: { x: 2*i, y: 0 } })),
});
const strike = (a,b,gain) => ({ a, b, gain, paid: gain });

test('several withdrawals use current cells once per payer, including a later block and a return bite', () => {
  const rows = [
    { ...strike(0,5,2), paid: 0, target: -1 },
    strike(1,5,1), strike(5,0,3), strike(1,4,0), strike(1,9,3),
  ];
  const living = new Map([[0,mesh(5,10)],[1,mesh(0,1)],[4,mesh(0,1)],[5,mesh(0,2,8)]]);
  const measured = measureDrains(rows,living,rules);
  assert.deepEqual(measured,[{ id:0, levels:[.5,1] },{ id:5, levels:[0,.25,1] }]);
  assert.ok(validDrains({rows,drains:measured},rules,living));
  assert.equal(measureDrains(rows,living,rules-1),undefined);
  living.get(5).massPoints.shift();
  living.delete(0);
  assert.deepEqual(measureDrains(rows,living,rules),[{ id:5, levels:[.25,1] }]);
  assert.deepEqual(measured[1].levels,[0,.25,1]);
  assert.ok(!validDrains({rows,drains:measured},rules,living));
});

test('a debit and live circulation progressively refill a struck cell without changing either snapshot', () => {
  const body = mesh(undefined,undefined);
  const [p,q] = body.massPoints;
  Object.assign(body,{ creatureEnergy:10, currentMaxEnergy:50, springs:[{p1:p,p2:q}] });
  const rows = [strike(0,1,10)], living = new Map([[1,body]]);
  const sample = () => measureDrains(rows,living,rules)?.[0].levels;
  assert.equal(sample(),undefined);
  debitCell(body,p,10,10);
  const drained = sample();
  circulate(body);
  const sharing = sample();
  for (let i=0; i<24; i++) circulate(body);
  assert.equal(sample(),undefined);
  assert.deepEqual(drained,[0,1]);
  assert.deepEqual(sharing,[1/7,1]);
  assert.equal(p.localReserve + q.localReserve,10);
});

test('implicit, missing, invalid, single and nearly uniform reserves are omitted', () => {
  const rows = [strike(0,1,4)];
  for (const body of [
    undefined, mesh(0), mesh(0,0), mesh(2,2), mesh(99,100), mesh(1,undefined),
    mesh(1,NaN), mesh(1,Infinity), mesh(false,1), mesh(-.01,1), mesh(null,1),
  ]) assert.equal(measureDrains(rows,new Map([[1,body]]),rules),undefined);
  assert.deepEqual(measureDrains(rows,new Map([[1,mesh(.0098,.01)]]),rules),[{id:1,levels:[.98,1]}]);
});

test('a legacy film omits drains and a new film verifies cell counts without borrowing a shape', () => {
  const rows = [strike(1,2,4)], flow = {rows,drains:[{ id:2, levels:[.5,1] }]};
  const recorded = { cellCount:2, get massPoints() { throw Error('decoded recorded mesh'); } };
  const living = new Map([[2,recorded]]);
  assert.ok(validDrains({rows},rules-1));
  assert.ok(!validDrains(flow,rules-1));
  assert.ok(validDrains(flow,rules));
  assert.ok(validDrains(flow,rules,living));
  assert.equal(measureDrains(rows,living,rules),undefined);
  recorded.cellCount++;
  assert.ok(!validDrains(flow,rules,living));
  assert.ok(!validDrains(flow,rules,new Map()));
  assert.ok(!validDrains(flow,rules,new Map([[2,mesh(0,1,2)]])));
});

test('drains reject non-payers, duplicate IDs and malformed or unnormalized levels', () => {
  const rows = [strike(1,2,4),strike(1,3,0),strike(1,4,1)];
  const d = { id:2, levels:[0,1] };
  for (const drains of [undefined,null,false,{},[],[null],[d,d],[{...d,id:4},d],
    [{...d,id:1}],[{...d,id:3}],[{...d,id:'2'}]])
    assert.ok(!validDrains({rows,drains},rules));
  for (const levels of [undefined,null,false,{},new Float32Array([0,1]),[],[1],[,1],[0,.9],[1,1],[.99,1],
    [-.01,1],[0,1,1.01],[0,1,NaN],[0,1,Infinity],[0,1,false],[0,1,null]])
    assert.ok(!validDrains({rows,drains:[{id:2,levels}]},rules));
});

test('a real withdrawal survives transfer and recorded playback without retaining old levels on reuse', async t => {
  const w = await createBasin({ seed:1321, scale:4, rules:149, habitat:'archipelago', controller:'adaptive', gpu:false });
  t.after(() => w.dispose());
  const blank = packView(w).packet;
  for (let i=0; i<10; i++) w.step();
  const { packet, transfer } = packView(w);
  const wire = structuredClone(packet,{transfer});
  const live = unpackDisplay(wire), film = unpackRecording(wire);
  assert.ok(validBiteFlow(wire.biteFlow,wire.meta));
  const drain = live.biteFlow.drains.find(d => d.id === 127);
  const current = w.living.get(127).massPoints.map(p => p.localReserve);
  assert.deepEqual(drain.levels,current.map(v => v/Math.max(...current)));
  assert.deepEqual(film.biteFlow.drains,live.biteFlow.drains);
  assert.ok(film.population.every(b => b.shape === null));
  const bad = structuredClone(wire.biteFlow);
  bad.drains[0].levels.push(1);
  assert.throws(() => unpackRecording({...wire,biteFlow:bad}),/reserve/);
  bad.drains[0].levels = [1,NaN];
  assert.ok(!validBiteFlow(bad,wire.meta));
  unpackDisplay(blank,live);
  assert.equal(live.biteFlow,null);
  assert.ok(film.biteFlow.drains.length);
});
