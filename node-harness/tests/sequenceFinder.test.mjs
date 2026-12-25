import assert from 'node:assert/strict';
import test from 'node:test';
import { observeLife, filterGroups } from '../../sim-server/public/observatory/activity.mjs';
import { sequenceActivity } from '../../sim-server/public/observatory/sequenceView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const find = (w, key='livingStages') => observeLife(w, key, null);
const basin = async (t,rules) => {
  const w = await createBasin({ seed:1321, scale:4, habitat:'tidelands', controller:'adaptive', rules, gpu:false });
  t.after(() => w.dispose());
  return w;
};

test('Development finds actual living stages in the world, worker display and recording', async t => {
  const w = await basin(t,213);
  const [,options] = filterGroups.find(([group]) => group === 'Development');
  for (const key of ['inheritedSequence','livingStages']) assert.ok(options.some(([id]) => id===key));
  const before = packView(w).packet;
  const display = unpackDisplay(before);
  const carriers = w.population.filter(b => b.growthGenome.growthProgram.some(op => op.site?.sequence));
  assert.ok(carriers.length && carriers.length < w.population.length);
  for (const v of [w,display]) {
    assert.equal(find(v,'inheritedSequence').count, carriers.length);
    assert.equal(find(v).count, 0);
  }
  const b = w.population[0];
  b.spatialGrid = null;
  for (let age=1; age<=600; age++) {
    b.absoluteAgeTicks = age;
    b.creatureEnergy = b.currentMaxEnergy;
    b._attemptGrowthStep(DT,null);
  }
  const {packet} = packView(w);
  for (const v of [w,unpackDisplay(packet,display),unpackRecording(packet)]) {
    const match = find(v);
    assert.equal(match.count, 1);
    assert.equal(match.body.id, b.id);
  }
  assert.equal(find(unpackDisplay(before, display)).count,0);
  const { sequences, ...older } = packet;
  const legacy = unpackDisplay(older, display);
  assert.equal(legacy.hasSequences,false);
  assert.equal(find(legacy,'inheritedSequence').count,0);
  for (const bad of [null, [], sequences.slice(1), ...[3,-1,1.5,undefined].map(x => [x,...sequences.slice(1)])])
    assert.throws(() => unpackDisplay({...packet,sequences:bad}),/Invalid sequence/);
});

test('Copies, two sites, later random growth and lost tissue cannot substitute for two stages', () => {
  const op = id => ({op:'GROW',site:{id,sequence:{stages:[{},{}]}}});
  const cell = (site,stage,slot=0) => ({policyOrigin:'dev/site-0-'+site+'/'+stage+'/'+slot+'/0/tip'});
  const b = {
    growthGenome:{growthProgram:[op('site-0-0'),op('site-0-1')]},
    growthProgramState:{siteUses:new Map([['site-0-0',3],['site-0-1',2]])},
    massPoints:[cell(0,0),cell(0,0,1),cell(1,1),cell(0,2),cell(0,10)],
  };
  assert.equal(sequenceActivity(b),1);
  b.massPoints.push(cell(0,1));
  assert.equal(sequenceActivity(b),2);
  b.massPoints.at(-1).detached = true;
  assert.equal(sequenceActivity(b),1);
});

test('Earlier worlds have no sequence roster', async t => {
  const w = await basin(t,212);
  const {packet} = packView(w);
  assert.ok(!('sequences' in packet));
  assert.equal(unpackDisplay(packet).hasSequences,false);
  assert.throws(() => unpackDisplay({...packet,sequences:Array(packet.counts.bodies).fill(0)}),/Invalid sequence/);
});
