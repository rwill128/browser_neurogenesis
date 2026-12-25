import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { PURSUIT_RULES as rules } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { preyCourse, PREY_RANGE } from '../../sim-server/public/full-sim/js/classes/preyCourse.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const config = { WORLD_WIDTH:480, WORLD_HEIGHT:360, GRID_CELL_SIZE:24, EVOLUTION_RULES:rules };
function hunt(...xs) {
  const massPoints = xs.map(x => ({nodeType:N.PREDATOR, pos:{x,y:120}, radius:2}));
  const grid = [];
  const body = {id:1, numPredatorNodes:xs.length, massPoints, spatialGrid:grid};
  const g = {preySense:true, preyApproach:1, preyCross:0, preyLead:0, targetFidelity:1};
  function add(id,x0) {
    const item = {bodyRef:{id}, pointRef:{}, x0, y0:120, preyVX:0, preyVY:0};
    const i = Math.floor(x0 / 24) + 20 * 5;
    (grid[i] ??= []).push(item);
    return item;
  }
  return {body,g,add,sense:() => preyCourse(body,g,config)};
}

test('fidelity retains an animal across changes in the nearest cell and sampling fang', () => {
  const {body,g,add,sense} = hunt(120,215);
  const first = add(0,252);
  assert.equal(sense().retained,false);
  assert.equal(body.preyTargetId,0);
  add(2,100);
  const second = add(0,245);
  second.bodyRef = first.bodyRef;
  // The unrelated animal is 20 units from the first fang. The old target
  // is 30 from the second fang, in a bin the nearest search would prune.
  g.targetFidelity = .6;
  const cue = sense();
  assert.equal(cue.retained,true);
  assert.equal(cue.preferred,true);
  assert.equal(cue.fang,body.massPoints[1]);
  assert.equal(cue.point,second.pointRef);
  assert.equal(cue.dx,30);
  body.spatialGrid.omitTargetFidelity = (b,id) => b===body && id===0;
  assert.equal(sense().owner.id,2);
  body.spatialGrid.omitTargetFidelity = undefined;
  body.preyTargetId = 0;
  g.targetFidelity = .4;
  assert.equal(sense().owner.id,2);
  assert.equal(sense().preferred,false);
  add(3,89);
  g.targetFidelity = 0;
  assert.equal(sense().owner.id,2);
  add(4,101);
  assert.equal(sense().owner.id,4);
});

test('a missed sighting clears the preference and never increases range or overrides kin protection', () => {
  const {body,add,sense} = hunt(120);
  const old = add(0,120 + PREY_RANGE - 1);
  assert.ok(sense());
  old.x0++;
  assert.equal(sense(),null);
  assert.equal(body.preyTargetId,undefined);
  old.x0--;
  const nearer = add(2,195);
  assert.equal(sense().owner.id,2);
  nearer.bodyRef.parentBodyId = body.id;
  body.massPoints[0].spareKin = true;
  assert.equal(sense().owner.id,0);
  old.preyVX = undefined;
  assert.equal(sense(),null);
  assert.equal(body.preyTargetId,undefined);
});

test('only opening velocity wraps into a pursuit cue, old genes carry no memory', () => {
  const {body,g,add,sense} = hunt(1);
  const prey = add(0,478);
  Object.assign(prey,{preyVX:478,preyVY:-359});
  prey.pointRef.pos = {x:20,y:70};
  const cue = sense();
  assert.deepEqual([cue.dx,cue.vx,cue.vy],[-3,-2,1]);
  body.massPoints[0].localPower = 0;
  assert.equal(sense(),null);
  assert.equal(body.preyTargetId,undefined);
  body.massPoints[0].localPower = 1;
  delete g.targetFidelity;
  const old = sense();
  for (const key of ['vx','vy','preferred','retained']) assert.ok(!(key in old));
  assert.equal(body.preyTargetId,undefined);
});

const options = {seed:1467904446,scale:4,habitat:'tidelands',controller:'adaptive',gpu:false,rules};

test('a live animal resumes its own last sighting and rejects impossible IDs', async t => {
  const w = await createBasin(options);
  t.after(() => w.dispose());
  const restore = () => loadFrames(checkpointFrames(w), undefined, {gpu:false});
  assert.ok(w.population.every(b => b.preyTargetId === undefined));
  w.step();
  const hunter = w.population.find(b => b.preyTargetId !== undefined);
  assert.ok(hunter);
  const copy = await restore();
  t.after(() => copy.dispose());
  assert.equal(copy.living.get(hunter.id).preyTargetId,hunter.preyTargetId);
  for (let i = 0; i < 5; i++) { w.step(); copy.step(); }
  assert.equal(await digest(w),await digest(copy));
  for (const invalid of [hunter.id,w.state.nextSoftBodyId]) {
    hunter.preyTargetId = invalid;
    await assert.rejects(restore(), /Invalid/);
  }
});

test('offspring inherit fidelity but start without the parent’s prey target', async t => {
  const w = await createBasin(options);
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  for (let i = 0; i < 8; i++) w.step();
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const children = w.population.filter(b => b.generation===1 && b.pollenParentId==null &&
    w.living.get(b.parentBodyId)?.preyTargetId!==undefined);
  assert.ok(children.length);
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.equal(child.motionGene.targetFidelity,parent.motionGene.targetFidelity);
    assert.equal(child.preyTargetId,undefined);
  }
});
