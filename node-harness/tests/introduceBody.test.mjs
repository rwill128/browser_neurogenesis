import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { clearGeometry } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { duplicateSegment } from '../../sim-server/public/full-sim/js/engine/segmentMutation.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { introduceBody, introductionSites } from '../../sim-server/public/observatory/introduceBody.mjs';
import { planClass } from '../../sim-server/public/observatory/planClass.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const options = {seed:17, habitat:'tidelands', scale:1, controller:'adaptive', gpu:false};
const kinds = ['segmented','bilateral','radial','free'];

test('count an inherited spine or two distinct arms, ignoring isolated sites and acquired tissue', () => {
  const frame = (...sites) => planClass({blueprintPoints:sites.map(frameSite=>({frameSite}))});
  assert.equal(frame(0,17,18,33,34),'radial');
  assert.equal(frame(0,17,18,-33,-34),'bilateral');
  assert.equal(frame(0,17,18,-34),'free');
  assert.equal(frame(17,33),'free');
  const axial = {
    blueprintPoints:[8,16,24].map(segmentSite=>({segmentSite})),
    blueprintSprings:[{p1Index:0,p2Index:1},{p1Index:2,p2Index:1}],
    massPoints:[],
  };
  assert.equal(planClass(axial),'segmented');
  assert.equal(planClass({...axial,blueprintSprings:axial.blueprintSprings.slice(0,1)}),'free');
  assert.equal(planClass({blueprintPoints:[{}],massPoints:axial.blueprintPoints}),'free');
});

test('a fresh cohort inherits varied real body plans, clears other meshes and preserves ordinary random draws', async t => {
  const w = await createBasin(options);
  t.after(()=>w.dispose());
  const start = w.state.nextSoftBodyId, random = Math.random, cursor = w.checkpoint.rng.getState();
  const sites = introductionSites(w), rng = mulberry32(12), present = [...w.population];
  const clearance = createBirthSpace(config,w.reefs);
  let extended = false;
  for (let i=0; i<12; i++) {
    const kind = kinds[i % kinds.length];
    const b = introduceBody(w,kind,rng,sites);
    assert.ok(b);
    assert.equal(Object.getPrototypeOf(b),Founder.prototype);
    assert.deepEqual([planClass(b),b.id,b.parentBodyId,b.generation,b.lineageRootId],
      [kind,start+i,null,0,start+i]);
    assert.ok(clearGeometry(b.blueprintPoints,b.blueprintSprings));
    assert.ok(clearance.canPlace(b,null,present));
    assert.ok(!w.reefs.visible(b.getMinX(),b.getMinY(),b.getMaxX(),b.getMaxY()).length);
    assert.ok(b.massPoints.every(p=>p.reefGripOnly && !p.reefContact));
    assert.ok(b.creatureEnergy >= b.currentMaxEnergy * .56 && b.creatureEnergy < b.currentMaxEnergy * .94);
    assert.equal(b.spatialGrid,w.state.spatialGrid);
    assert.equal(b.particles,w.state.particles);
    assert.equal(b.nutrientField,w.state.nutrientField);
    present.push(b);
    if (!extended && kind === 'segmented') {
      const child = structuredClone({id:500,blueprintPoints:b.blueprintPoints,blueprintSprings:b.blueprintSprings});
      extended = duplicateSegment(child,config,2);
      if (extended) assert.equal(planClass(child),'segmented');
    }
  }
  assert.ok(extended);
  assert.equal(w.state.nextSoftBodyId,start+12);
  assert.equal(w.checkpoint.rng.getState(),cursor);
  assert.equal(Math.random,random);
  assert.equal(w.population.length,start);
});

test('blocked sites spend no ID, and an empty world accepts new tissue at either body scale', async t => {
  const samples = [];
  for (const bodyScale of [1,.5]) {
    const basin = await createBasin({...options,bodyScale});
    t.after(()=>basin.dispose());
    const empty = {...basin,population:[]}, id = empty.state.nextSoftBodyId;
    const blocked = {...empty,reefs:{visible:()=>[{}]}};
    assert.equal(introduceBody(blocked,'segmented',mulberry32(17)),null);
    assert.equal(empty.state.nextSoftBodyId,id);
    const b = introduceBody(empty,'segmented',mulberry32(17));
    assert.equal(planClass(b),'segmented');
    assert.equal(b.id,id);
    samples.push(b);
  }
  const [full,half]=samples;
  assert.deepEqual(full.blueprintPoints,half.blueprintPoints);
  assert.equal(full.blueprintRadius/2,half.blueprintRadius);
  for (const [i,p] of full.massPoints.entries()) assert.equal(p.radius/2,half.massPoints[i].radius);
});
