import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { incidentLight } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { inspectProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { DEEP_WATER, DEEP_PASSAGE_RULES, harvestLight } from '../../sim-server/public/full-sim/js/engine/deepPassage.mjs';
import { maintainLinks } from '../../sim-server/public/full-sim/js/engine/linkMetabolism.mjs';
import { directBirthNote, provisionPanel } from '../../sim-server/public/observatory/provisionView.mjs';
import { gatherOpeningLight } from '../../sim-server/public/observatory/seedOpening.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

test('energy from light tapers off across the shelf without blinding eyes', () => {
  for (const z of [0, .47, undefined]) assert.equal(harvestLight(DEEP_PASSAGE_RULES, z, 2), 2);
  assert.equal(harvestLight(DEEP_PASSAGE_RULES, Math.fround(.82), 2), 0);
  assert.ok(Math.abs(harvestLight(DEEP_PASSAGE_RULES, .645, 2) - 1) < 1e-6);
  assert.equal(harvestLight(193, 1, 2), 2);
  const fluid = { depthField:[1], IX:()=>0, climate:{lightAt:()=>.5} };
  assert.equal(incidentLight(fluid, .04, 1, 1), .02);
});

for (const rules of [193, DEEP_PASSAGE_RULES]) {
  test('cell, link and folded embryo respond to the current bed in rules ' + rules, async t => {
    const w = await createBasin({ rules, scale:1, seed:1321, habitat:'tidelands', gpu:false });
    t.after(() => w.dispose());
    const f = w.fluid, config = f.config, state = w.state;
    const body = w.population.find(b => b.springs.length && b.massPoints.some(p => p.nodeType === NodeType.PHOTOSYNTHETIC));
    const point = body.massPoints.find(p => p.nodeType === NodeType.PHOTOSYNTHETIC);
    const link = body.springs[0];
    link.photo = 1;
    const seed = { ...point.pos, embryo:body, solarWork:.01 };
    // A bright tile with unobscured collection isolates depth from climate, shading and pressure.
    state.lightField.fill(1);
    f.canopy = { transmission:()=>1, solar:{ collect:p => Number(p === point) } };
    const cellGain = () => {
      body._updateEnergyBudget(DT, f, body.nutrientField, body.lightField);
      return body.energyGainedFromPhotosynthesisThisTick;
    };
    const linkGain = () => {
      f.canopy.solar.collect = p => Number(p === link);
      const bill = maintainLinks(body, f, config, DT, {}, 1);
      assert.ok(bill.cost > 0);
      f.canopy.solar.collect = p => Number(p === point);
      return bill.gain;
    };
    const idx = ({x,y}) => f.IX(Math.floor(x/f.scaleX), Math.floor(y/f.scaleY));
    const mid = idx({ x:(link.p1.pos.x + link.p2.pos.x)/2, y:(link.p1.pos.y + link.p2.pos.y)/2 });
    state.depthField.fill(.1);
    state.depthField[idx(point.pos)] = DEEP_WATER;
    state.depthField[mid] = DEEP_WATER;
    const current = rules >= DEEP_PASSAGE_RULES;
    assert.equal(cellGain() === 0, current);
    assert.equal(linkGain() === 0, current);
    gatherOpeningLight(seed, state, config, idx(seed), DT);
    assert.equal(seed.solarWork === .01, current);
    state.depthField.fill(.3);
    assert.ok(cellGain() > 0 && linkGain() > 0);
    gatherOpeningLight(seed, state, config, idx(seed), DT);
    assert.ok(seed.solarWork > .01);
  });
}

test('the inspector uses the same center tile as direct birth and clears the warning on return', async t => {
  const w = await createBasin({ rules:DEEP_PASSAGE_RULES, scale:1, seed:1321, habitat:'tidelands', gpu:false });
  t.after(() => w.dispose());
  const f = w.fluid, b = w.population[0], {x,y} = b.getAveragePosition();
  const i = f.IX(Math.floor(x/f.scaleX), Math.floor(y/f.scaleY));
  const quote = rules => inspectProvisions(b, rules, f);
  const row = (k,v) => k+' '+v;
  const note = () => directBirthNote(b, { provisions:quote(w.rules) }, row, w.rules);
  f.depthField.fill(0);
  f.depthField[i] = DEEP_WATER;
  assert.equal(quote(193).offshore, undefined);
  assert.match(note(), /Paused in deep water/);
  assert.match(provisionPanel(quote(w.rules), row, row, row, w.rules), /Too deep/);
  f.depthField[i] = .8199;
  assert.doesNotMatch(note(), /Paused in deep water/);
});
