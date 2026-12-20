import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { alterRetina, retinaTrial } from '../../scripts/replay-retina.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N, EyeTargetType as T } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { issueExpectation, settleExpectation, validExpectation } from '../../sim-server/public/full-sim/js/classes/expectation.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { mapChoiceView } from '../../sim-server/public/observatory/mapChoiceView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const basin = () => createBasin({ rules:124, seed:15, scale:1, habitat:'basin', gpu:false });

test('a food-motion intervention spares seed, tissue and blank eyes as well as ordinary vision', () => {
  const eye = (policyOrigin, eyeTargetType, eyeSeedCoat = -1, seesTarget = true) =>
    ({ nodeType:N.EYE, policyOrigin, eyeTargetType, eyeSeedCoat, seesTarget });
  const massPoints = [eye('seed',T.PARTICLE,0), {nodeType:N.JET}, eye('food',T.PARTICLE),
    eye('body',T.FOREIGN_BODY_POINT), eye('empty',T.PARTICLE,-1,false)];
  const inputs = ['before', ...massPoints.filter(p=>p.nodeType===N.EYE).flatMap(p=>
    ['approach','clockwise'].map(k=>['slip',p.policyOrigin,N.EYE,p.eyeTargetType,k].join('/'))), 'after'];
  const nd = {motionStart:10, bodyMapWidth:1, retinalWidth:8, policyLayout:{inputs}};
  const brain = {brainNode:{neuronData:nd}, softBody:{massPoints}};
  const input = [1,.1,.2,.3,-.4,.5,.6,.7,.8,1];
  for (const [mode,factor] of [['natural',1],['mute',0],['invert',-1]]) {
    const next = input.slice();
    assert.equal(alterRetina(brain,next,mode),1);
    assert.deepEqual(next,input.map((v,i)=> i===3 || i===4 ? (factor ? v*factor : 0) : v));
  }
  assert.throws(()=>alterRetina(brain,input,'unknown'));
});

test('unmodified retinal trial matches a free run and both one-body interventions change motor costs', async () => {
  const ends = new Set(), costs = new Set();
  for (const mode of [null,'natural','mute','invert']) {
    const w = await basin();
    try {
      if (!mode) for (let i=0;i<20;i++) w.step();
      else {
        const [r] = await retinaTrial(w,[27],mode,20);
        assert.equal(r.motionTicks,19);
        assert.ok(r.choices > 0 && r.cost > 0);
        costs.add(r.cost);
      }
      assert.ok(!('observeFood' in w.state.spatialGrid));
      ends.add(await digest(w));
      if (mode==='natural') assert.equal(ends.size,1);
    } finally { w.dispose(); }
  }
  assert.equal(ends.size,3);
  assert.equal(costs.size,3);
});

test('a fresh retinal command is searchable in the worker packet and after a film seek', async t => {
  const w = await basin();
  t.after(()=>w.dispose());
  const dir = await mkdtemp(join(tmpdir(),'retinal-trial-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path = join(dir,'motion.ngv'), writer = await openReviewWriter(path);
  t.after(()=>writer.abort());
  await writer.capture(w);
  while (w.tick < 13) w.step();
  await writer.capture(w);
  await writer.finish();
  const {packet,transfer} = packView(w,27);
  const view = unpackDisplay(structuredClone(packet,{transfer}));
  assert.ok(view.hasSlipChange);
  assert.equal(view.development.vision.retinal.cell,1);
  assert.ok(view.development.mapChoice.slip.shift >= .05);
  const cells = w.living.get(27).massPoints.map(p=>({type:p.nodeType}));
  assert.match(mapChoiceView(cells,view.development,w.rules),/Retinal motion/);
  const film = await openReview(new Blob([await readFile(path)]));
  for (const world of [w,view,(await film.frame(1)).view]) {
    const match = observeLife(world,'slipChange');
    assert.equal(match.count,1);
    assert.equal(match.body.id,27);
  }
  assert.equal(observeLife((await film.frame(0)).view,'slipChange').count,0);
  assert.equal(observeLife((await film.frame(1)).view,'slipChange').body.id,27);
});

test('forecast validation accepts last-bit roundoff without rewriting a frozen prediction', () => {
  const nd = {weightsHH:[],experienceBuffer:[],pendingState:[],pendingForecast:.5,lastReward:.75};
  const b = {currentMaxEnergy:30,creatureEnergy:10};
  issueExpectation(nd,b);
  settleExpectation(nd,.75,.5);
  nd.lastForecast = .5;
  issueExpectation(nd,b);
  const e = nd.expectation, exact = e.pending;
  assert.ok(validExpectation(nd,124));
  for (const v of [exact-Number.EPSILON,exact+Number.EPSILON]) {
    e.pending=v;
    assert.ok(validExpectation(nd,124));
    assert.equal(e.pending,v);
  }
  for (const v of [NaN,Infinity,exact+1e-9,exact-1e-9]) {
    e.pending=v;
    assert.equal(validExpectation(nd,124),false);
  }
});
