import assert from 'node:assert/strict';
import test from 'node:test';
import { auditUptake, intervene } from '../../scripts/audit-uptake.mjs';
import { replayMeal } from '../../scripts/replay-uptake.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { validCommandColumns, validCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { ORGAN_INPUTS, ORGAN_LABELS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { CONTACT, coreColumns } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { UPTAKE_RULES, UPTAKE_SLOT, feeder } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { startFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';
import { uptakePanel } from '../../sim-server/public/observatory/foodView.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const start = (rules=UPTAKE_RULES, seed=15) => createBasin({rules,seed,scale:1,habitat:'basin',gpu:false});
const data = b => b.brain.brainNode.neuronData;

test('new feeders have neutral initial connections, identical opening draws and correctly addressed memory', async () => {
  async function opening(rules) {
    const w = await start(rules,7319);
    try {
      const bodies = w.population.slice(), rng = w.checkpoint.rng.getState();
      let temporal = 0, total = 0;
      const policies = bodies.map(b => {
        const d = data(b), {inputs,outputs} = d.policyLayout;
        const core = new Set(coreColumns(d.policyLayout)), columns = new Set();
        assert.ok(validCommands(b,rules));
        for (const [i,p] of b.massPoints.entries()) {
          const j = inputs.length - (b.massPoints.length-i)*ORGAN_INPUTS + UPTAKE_SLOT;
          if (!feeder(p.nodeType)) {
            assert.ok(inputs[j].endsWith('/Eye proximity'));
            continue;
          }
          total++;
          columns.add(j);
          const hasSignal = rules >= UPTAKE_RULES;
          const label = hasSignal ? 'Uptake' : ORGAN_LABELS[UPTAKE_SLOT];
          assert.equal(inputs[j],'organ/'+p.policyOrigin+'/'+p.nodeType+'/'+label);
          assert.equal(core.has(j),hasSignal);
          const inMemory = !!d.temporal?.slots.includes(j);
          assert.equal(inMemory,hasSignal && !!(d.temporal?.gene.mask & CONTACT));
          if (inMemory) temporal++;
          if (hasSignal) for (const source of [d,d.innatePolicy]) {
            assert.ok(source.weightsIH.every(row => row[j] === 0));
          }
        }
        const keep = (_,j) => !columns.has(j);
        return [b.id,inputs.filter(keep),outputs,d.weightsIH.map(row=>Array.from(row).filter(keep))];
      });
      assert.ok(total>0);
      if (rules>=UPTAKE_RULES) assert.ok(temporal>0);
      await w.step();
      return [rng,policies,bodies.map(b => [data(b).rawOutputs,data(b).currentFrameActionDetails])];
    } finally { w.dispose(); }
  }
  assert.deepEqual(await opening(116),await opening(115));
});

test('a policy cannot exchange a feeding column with an eye or give another sensor the same name', async t => {
  const w = await start();
  t.after(()=>w.dispose());
  const layout = w.population.map(b=>data(b).policyLayout).find(l=>l.inputs.some(k=>k.endsWith('/Uptake')));
  const j = layout.inputs.findIndex(k=>k.endsWith('/Uptake'));
  assert.equal(validCommandColumns(layout,true,undefined,116),true);
  assert.equal(validCommandColumns(layout,true,undefined,115),false);
  for (const [index,replacement] of [[j,layout.inputs[j].replace('/Uptake','/Eye proximity')],
    [j-1,layout.inputs[j]], [j,layout.inputs[j].replace('organ/','organ/extra/')]]) {
    const inputs = layout.inputs.slice();
    inputs[index] = replacement;
    assert.equal(validCommandColumns({...layout,inputs},true,undefined,116),false);
  }
});

test('cyclic swaps conserve readings within each tissue class and preserve unrelated sensors', () => {
  const input=[10,.1,12,.2,14,.3,16,.4,18,.5];
  const cells=[1,3,5,7,9].map(j=>({j,signal:input[j],fang:j===3||j===7}));
  const copy=input.slice();
  assert.equal(intervene(copy,cells,'rotate'),true);
  assert.deepEqual(copy,[10,.3,12,.4,14,.5,16,.2,18,.1]);
  assert.equal(intervene(copy,cells,'mute'),true);
  assert.deepEqual(copy,[10,0,12,0,14,0,16,0,18,0]);
  assert.equal(intervene(input,cells.slice(0,2),'rotate'),false);
});

test('passive previews reproduce actual decisions and preserve the complete world including training', async () => {
  let expected;
  const w = await start();
  try {
    assert.ok(startFoodHistory(w));
    while (w.tick<214) await w.step();
    expected = await digest(w);
  } finally { w.dispose(); }
  const replay = await start();
  try {
    const row = await auditUptake(replay,214);
    assert.equal(row.end,expected);
    assert.ok(row.mouths > 0 && row.fangs > 0 && row.contactOnly > 0);
    assert.ok(row.mute.substantial + row.rotate.substantial > 0);
  } finally { replay.dispose(); }
});

test('a single reassignment predicts the real swimmer push with an identical starting state', async () => {
  const run = await replayMeal(()=>start(),{id:41,tick:94,ticks:95});
  const {live,rotate,mute} = run.arms;
  assert.deepEqual(live.states[0],rotate.states[0]);
  assert.deepEqual(live.states[0],mute.states[0]);
  assert.ok(rotate.changed && mute.changed);
  const action=run.controls.rotate;
  assert.ok(!action.jet && action.shift>.16);
  assert.ok(run.controls.direct.shift>.007);
  for (const [arm,angle] of [[live,action.angle],[rotate,action.reversedAngle]]) {
    const {x,y} = arm.pushes.find(p=>p.cell===action.cell);
    assert.ok(Math.hypot(x,y)>0 && Math.cos(Math.atan2(y,x)-angle)>1-1e-10);
  }
  assert.notEqual(rotate.end,live.end);
  await assert.rejects(replayMeal(()=>start(),{id:41,tick:94,ticks:93}));
});

test('meal feedback gives both ticks and rejects impossible or stale readings', () => {
  const b={id:19}, w={tick:105,rules:116,selectedId:19,buffers:[],living:new Map([[19,b]])};
  const a={tick:100,cell:5,jet:true,from:3,to:7,fang:false,actual:1,angle:0,alternate:1,
    alternateAngle:Math.PI,amount:1,shift:2};
  const show=patch=>{
    w.foodHistory={uptake:{...a,...patch}};
    return uptakePanel(w,b,(name,value)=>name+' '+value);
  };
  assert.match(show(),/Mouth 3 at tick 99 1.00 energy[\s\S]*Signal at tick 100 50.0%/);
  assert.match(show(),/Mouth 7/);
  assert.match(show({to:0,fang:true}),/Signal off/);
  for(const patch of [{tick:106},{from:5},{to:3},{amount:Infinity},{amount:0},{shift:1},
    {angle:'<img>'},{alternate:1.01},{jet:1}]) assert.equal(show(patch),'');
  w.tick=280;
  assert.equal(show(),'');
  w.tick=105;
  w.rules=115;
  assert.equal(show(),'');
});
