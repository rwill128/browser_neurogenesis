import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { foodPanel, pressurePanel, uptakePanel } from '../../sim-server/public/observatory/foodView.mjs';
import { mealLessonPanel } from '../../sim-server/public/observatory/mealLessonView.mjs';
import { newMeter, countThrust } from '../../sim-server/public/observatory/mealWindow.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';

test('neural feet count one fresh command tick per body, even at zero power', () => {
  const meter = newMeter();
  const nd = { policyLayout:{outputs:['a/FOOT/0','','a/FOOT/2','','b/FOOT/0']},
    currentFrameActionDetails:[{outputIndex:0,sampledAction:1},{outputIndex:2,sampledAction:1},
      {outputIndex:4,sampledAction:1}] };
  countThrust(meter,nd,1,0);
  countThrust(meter,nd,2);
  nd.currentFrameActionDetails = [nd.currentFrameActionDetails[1]];
  countThrust(meter,nd,3);
  assert.deepEqual([meter.choices,meter.strokes,meter.strokeTick],[2,1,2]);
});

test('meal and pressure comparisons match actual foot-only neural commands across transfer', async t => {
  const w = await createBasin({seed:1321,scale:4,habitat:'tidelands',rules:213,controller:'neural',gpu:false});
  t.after(()=>w.dispose());
  const read = (name,value) => name+' '+value;
  packView(w);
  for (const [tick,id,key,panel] of [[1,44,'bearing',foodPanel],[2,119,'uptake',uptakePanel],
    [11,18,'lesson',mealLessonPanel],[49,66,'pressure',pressurePanel]]) {
    while(w.tick<tick) w.step();
    const body = w.living.get(id);
    assert.ok(body.numFootNodes && !body.numJetNodes && !body.numSwimmerNodes);
    const {packet,transfer} = packView(w,id);
    const display = unpackDisplay(structuredClone(packet,{transfer}));
    const row = display.foodHistory[key];
    assert.ok(row.foot && !row.jet && row.tick===tick);
    const pad = body.massPoints[row.cell-1];
    assert.equal(pad.nodeType,N.FOOT);
    assert.equal(row.angle,pad.footActuation.angle);
    assert.equal(row.actual,pad.currentExertionLevel);
    const html = () => {
      const card = panel(display,display.living.get(id),read);
      return card?.html ?? card ?? '';
    };
    assert.ok(html().includes('Foot '+row.cell));
    row.jet = true;
    assert.ok(!html().includes('Foot '+row.cell));
  }
});
