import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { reservedWork } from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { socketTouch, tactileExcitation } from '../../sim-server/public/full-sim/js/classes/jawDrive.mjs';
import { sampledTouch } from '../../sim-server/public/full-sim/js/engine/touch.mjs';
import { tissuePlan, seedTissues, initTissues, eligibleTissues, packTissues, readTissues,
  writeTissues, commitTissues } from '../../sim-server/public/observatory/ownerTissues.mjs';

const start = 3, guard = -127;
const cell = nodeType => ({ nodeType, ageTicks:18, localReserve:7, reclaim:.01, shell:.33 });

function model() {
  const points = [N.PREDATOR, N.PHOTOSYNTHETIC, N.EYE, N.SWIMMER, N.EMITTER, N.FOOT].map(cell);
  Object.assign(points[0], { touchTurn:.6, fangBend:.2, fangExtension:.8 });
  points[1].impactLoad = .3;
  Object.assign(points[3], {
    swimmerActuation:{magnitude:.6, angle:.4}, touchGain:.7,
    isGrabbing:true, canBeGrabber:true, reefContact:{ gripped:true, pressure:.4 },
  });
  points[5].footActuation = {magnitude:0, angle:.3};
  const springs = points.slice(1).map((p,i) => ({p1:points[i], p2:p}));
  Object.assign(springs[0], {barb:.7, venom:.5, venomStock:.33, photo:.4});
  Object.assign(springs[2], {activation:.2, excitation:.3, muscleTension:0});
  return { absoluteAgeTicks:20, massPoints:points, springs, muscles:[springs[2]],
    bends:[{}, {flexor:{sign:1, section:1, gene:{}, phase:.2, drive:.4, effort:.3}}] };
}

function plans(body) {
  const host = tissuePlan(body), draft = structuredClone(body);
  const worker = initTissues(draft,structuredClone(seedTissues(body)));
  assert.equal(host.size,worker.size);
  const end = start + host.size;
  const d = new Float64Array(new SharedArrayBuffer(8 * (end+1))).fill(guard);
  const pack = resident => assert.equal(packTissues(body,d,start,resident,host,false),end);
  const read = () => assert.equal(readTissues(draft,d,start,worker),end);
  const write = () => assert.equal(writeTissues(draft,d,start,worker),end);
  const commit = () => assert.equal(commitTissues(body,d,start,host),end);
  return { host, worker, draft, d, end, pack, read, write, commit };
}

test('only jaw neighbors and sensitive muscle ends sample contact on a fixed mesh', () => {
  const b = model();
  const { host, draft, pack, read, write, commit } = plans(b);
  const [tooth, neighbor, eye, motor] = b.massPoints;
  assert.deepEqual(host.touch,[tooth,neighbor,motor]);
  assert.deepEqual(host.venom,[b.springs[0]]);
  assert.deepEqual(host.strips,[b.springs[0]]);
  assert.deepEqual(host.flexors,[b.bends[1].flexor]);
  // No further discovery or WeakMap grip lookup for an unrelated eye.
  const unexpected = () => assert.fail('rescanned a passive tissue');
  Object.defineProperty(eye,'impactLoad',{get:unexpected});
  Object.defineProperty(b.springs[1],'barb',{get:unexpected});
  Object.defineProperty(b.bends[0],'flexor',{get:unexpected});
  pack(false);
  read();
  assert.equal(socketTouch(draft,draft.massPoints[0]),socketTouch(b,tooth));
  assert.equal(tactileExcitation(draft.muscles[0],.1),tactileExcitation(b.muscles[0],.1));
  assert.ok(b.massPoints.every(p => !(sampledTouch in p)));
  write();
  commit();
  b.absoluteAgeTicks++;
  delete neighbor.impactLoad;
  motor.reefContact = undefined;
  motor.isGrabbing = false;
  pack(true);
  read();
  assert.equal(socketTouch(draft,draft.massPoints[0]),0);
  assert.equal(tactileExcitation(draft.muscles[0],.1),.1);
});

test('an abandoned proposal cannot leak impairment, muscle funds, socket pose or clocks', () => {
  const b = model(), { draft, pack, read, write, commit, d, end } = plans(b);
  for (const p of b.massPoints) Object.assign(p, { currentExertionLevel:.6, dyeLoad:.5,
    fouling:.1, reactionArmor:.2, senescenceScale:.8, renewedTicks:.4, renewalStep:.15 });
  pack(false);
  read();
  assert.equal(draft.massPoints[4].nodeType,N.EMITTER);
  const fang = draft.massPoints[0], muscle = draft.muscles[0], hinge = draft.bends[1].flexor;
  Object.assign(fang, {fangExtension:.1, localReserve:1, localPower:.1, reclaim:.003, renewedTicks:.9});
  Object.assign(muscle, {activation:.8, muscleTension:34, [reservedWork]:.02});
  hinge.phase = .9;
  write();
  assert.equal(draft.massPoints[4].nodeType,-1);
  assert.equal(b.massPoints[0].localReserve,7);
  assert.equal(b.muscles[0][reservedWork],undefined);
  // The live turn ran locally. Its results have priority on the next read.
  b.absoluteAgeTicks++;
  for (const p of b.massPoints) {
    p.ageTicks++;
    p.currentExertionLevel = 0;
    p.senescenceScale = 1;
    delete p.dyeLoad;
    delete p.fouling;
    delete p.reactionArmor;
  }
  b.muscles[0].excitation = .65;
  pack(false);
  read();
  assert.equal(fang.ageTicks,19);
  assert.equal(fang.fangExtension,.8);
  assert.equal(fang.localReserve,7);
  assert.equal(fang.dyeLoad,0);
  assert.equal(fang.reactionArmor,undefined);
  assert.equal(fang.fouling,undefined);
  assert.equal(fang.senescenceScale,1);
  assert.equal(fang.renewedTicks,.4);
  assert.equal(hinge.phase,.2);
  assert.equal(muscle.activation,.2);
  assert.equal(muscle.excitation,.65);
  assert.equal(muscle[reservedWork],0);
  Object.assign(fang,{localPower:.35, localReserve:6.7, reclaim:.004, renewedTicks:.58, renewalStep:.18});
  muscle[reservedWork] = .03;
  draft.springs[0].venomStock = .23;
  write();
  commit();
  assert.equal(b.massPoints[0].localPower,.35);
  assert.equal(b.massPoints[0].localReserve,6.7);
  assert.equal(b.massPoints[0].reclaim,.004);
  assert.equal(b.massPoints[0].renewedTicks,.58);
  assert.equal(b.massPoints[0].renewalStep,.18);
  assert.equal(b.muscles[0][reservedWork],.03);
  assert.equal(b.springs[0].venomStock,.23);
  assert.equal(d[start-1],guard);
  assert.equal(d[end],guard);
});

test('ordinary resident cells in open water only transfer their four opening values', () => {
  const b = {absoluteAgeTicks:20, massPoints:Array.from({length:24},()=>cell(N.EATER)), springs:[]};
  const {host, worker, draft, d, pack, read, end} = plans(b);
  pack(false);
  read();
  d.fill(guard,start+1,end);
  b.absoluteAgeTicks++;
  pack(true);
  assert.equal(d.slice(start,end).filter(x => x !== guard).length,2+4*b.massPoints.length);
  read();
  assert.equal(draft.massPoints[0].ageTicks,19);
  // The same command may not be replayed over a draft of the wrong age.
  assert.equal(readTissues(draft,d,start,worker),-1);
  assert.equal(writeTissues(draft,d,start,worker,true),end);
  draft.massPoints[0].localReserve = NaN;
  assert.equal(writeTissues(draft,d,start,worker),-1);
  assert.ok(eligibleTissues(b,host));
  b.springs = [];
  assert.ok(!eligibleTissues(b,host));
  assert.equal(packTissues(b,d.subarray(0,end-1),start,false,host),-1);
  assert.equal(d[end],guard);
});
