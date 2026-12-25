import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { cleanSite, mutateSites } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { duplicateGrow, validGrowthTiming } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { SEQUENCE_RULES, seedSequences, validSequence, varySequence } from '../../sim-server/public/full-sim/js/engine/sequenceGene.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const stage = (age,from,role) => ({age,from,role,angle:0,length:7,scale:1,rigidLink:false});
const sequence = () => ({
  stages:[stage(80,-1,N.EYE),stage(400,0,N.SWIMMER),stage(810,0,N.EATER),stage(1210,2,N.PREDATOR)],
  plastic:false, spread:0, offset:0, copies:0,
});
const site = () => ({id:'site-9-0',seed:192,fidelity:.7,sequence:sequence()});
const draws = (...numbers) => () => {assert(numbers.length);return numbers.shift();};
const gene = body => body.growthGenome.growthProgram[0].site.sequence;

test('saved stages have bounded, ordered ages, legal roles and backward references only', () => {
  const s = site(), op = {op:'GROW',site:s};
  const body = {growthGenome:{growthProgram:[op]}};
  const valid = (rules=213, land=false) => validGrowthTiming(body,rules,land);
  assert(valid());
  assert(!valid(212));
  op.op='WAIT';
  assert(!valid());
  op.op='GROW';
  s.sequence.stages[1].role=N.FOOT;
  assert(!valid());
  assert(valid(213,true));
  for (const patch of [{stages:[]},{stages:Array(7).fill(stage(5,-1,2))},{stages:[null]},
    {plastic:1},{offset:1},{copies:9},{copies:-1},{copies:1.2},{spread:NaN},{spread:-1},{count:1}]) {
    s.sequence={...sequence(),...patch};
    assert(!valid());
  }
  for (const patch of [{angle:Math.PI+.1},{role:999},{from:1},{from:-2},{age:810},{age:80},
    {age:100.5},{rigidLink:1},{scale:.549},{scale:Infinity},{length:3},{length:15},{extra:1}]) {
    s.sequence=sequence();
    Object.assign(s.sequence.stages[1],patch);
    assert(!valid());
  }
  s.sequence=sequence();
  s.sequence.stages[3].age=12000;
  assert(valid());
  s.sequence.stages[3].age++;
  assert(!valid());
});

test('seeding keeps ordinary growth available and allows each habitat role at each initial position', () => {
  withDevelopmentFamily(() => {
    for (const dry of [false,true]) {
      Object.assign(config,{EVOLUTION_RULES:213,DRY_LAND:dry});
      const group = Array.from({length:4096},()=>({growthGenome:{growthProgram:[{op:'GROW',site:{}}]}}));
      seedSequences(group,mulberry32(77));
      const plans = group.map(gene).filter(Boolean);
      assert(plans.length>2800 && plans.length<3300);
      assert(plans.every(g=>validSequence(g,dry)));
      for (const read of [g=>g.plastic,g=>g.copies>0,g=>g.spread>0])
        assert(plans.some(read) && !plans.every(read));
      for (let i=0;i<4;i++) {
        const row=plans.map(g=>g.stages[i]).filter(Boolean);
        assert.equal(new Set(row.map(s=>s.role)).size,dry?11:10);
        if (i) assert(row.some(s=>s.from===i-1) && row.some(s=>s.from<i-1));
      }
    }
  });
});

test('mutation preserves surviving branch references and can add, suppress and restore stages', () => {
  const s = site();
  const never=()=>assert.fail('silent mutation drew');
  assert(!varySequence(s,0,1,never));
  assert(!varySequence(s,1,0,never));
  assert(varySequence(s,1,1,draws(0,.3,1/15)));
  assert.deepEqual(s.sequence.stages.map(q=>q.from),[-1,0,1]);
  assert(varySequence(s,1,1,draws(0,.1,1/15)));
  assert.deepEqual(s.sequence.stages.map(q=>q.from),[-1,0]);
  assert(varySequence(s,1,1,draws(0,.1,0)));
  assert.equal(s.sequence,undefined);
  const draw=mulberry32(123);
  assert(varySequence(s,1,1,draw));
  const sizes=new Set();
  for (let i=0; i<5000; i++) {
    varySequence(s,1,1,draw);
    sizes.add(s.sequence?.stages.length??0);
    if (s.sequence) assert(validSequence(s.sequence));
  }
  assert.equal(sizes.size,7);
});

test('both birth channels isolate sequence mutations and copy each instruction independently', () => {
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES=SEQUENCE_RULES;
    const channels=organismDraws(414);
    const parent = withRandomSource(mulberry32(107),()=>new Founder(9,300,215));
    const op = parent.growthGenome.growthProgram[0];
    op.site.sequence=sequence();
    const copied=duplicateGrow([op],()=>0);
    const clean=cleanSite(op.site);
    for (const phase of ['reproduce','fertilize']) {
      const draw=channels[phase](9,74);
      const seq=draw.sequence();
      const other=[draw(),draw.growthStroke(),draw.motion.prey()];
      const again=channels[phase](9,74);
      assert.deepEqual([again(),again.growthStroke(),again.motion.prey()],other);
      assert.equal(again.sequence(),seq);
      const child = withRandomSource(again,()=>new SoftBody(-1,300,215,parent));
      for (const g of [copied.site.sequence,clean.sequence,gene(child)]) {
        assert.deepEqual(g,gene(parent));
        assert.notEqual(g.stages[0],gene(parent).stages[0]);
      }
      assert(!child.growthProgramState?.siteUses?.size);
    }
    const rng=Object.assign(()=>.95,{sequence:draws(0,0,14/15)});
    assert(mutateSites([copied],.2,.25,rng));
    assert(copied.site.sequence.stages[0].rigidLink);
    assert(!gene(parent).stages[0].rigidLink);
    config.EVOLUTION_RULES=212;
    assert.equal(cleanSite(op.site).sequence,undefined);
  });
});

test('fresh worlds retain their growth genes across saves and reject illegal edits',async t=>{
  for (const rules of [212,213]) {
    const w=await createBasin({seed:1321,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false,rules});
    t.after(()=>w.dispose());
    assert.equal(w.population.some(gene),rules===213);
    const restore=()=>loadFrames(checkpointFrames(w),undefined,{gpu:false});
    const copy=await restore();
    t.after(()=>copy.dispose());
    assert.deepEqual(copy.population.map(gene),w.population.map(gene));
    const s=w.population[0].growthGenome.growthProgram[0].site;
    s.sequence=sequence();
    if (rules===213) s.sequence.stages[0].role=N.FOOT;
    await assert.rejects(restore(),/Invalid/);
  }
});

test('a fertilized seed carries the sequence of its program parent independently of its frame', async ()=>{
  // Select one cross in each direction. Move the grain to the mother and
  // suppress the offshore veto to isolate transmission from ocean transport.
  for (const [id,release,frame] of [[0,3,0],[9,25,1]]) {
    const w=await createBasin({seed:1321,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false,rules:213});
    const old=config.GLOBAL_MUTATION_RATE_MODIFIER;
    try {
      config.GLOBAL_MUTATION_RATE_MODIFIER=0;
      w.state.depthField.fill(0);
      const donor=w.living.get(id), mother=w.living.get(1);
      for (const b of [donor,mother]) {
        b.creatureEnergy=b.currentMaxEnergy;
        b.ticksSinceBirth=(b===donor ? .6 : 1)*b.effectiveReproductionCooldown;
        Object.assign(b.dispersalGenes,{allocation:b===donor?1:0,affinity:.4,tolerance:.25});
      }
      w.state.simulationStep=release;
      w.dispersal.step(DT,1);
      const [grain]=w.dispersal.motes;
      assert.equal(grain.kind,'pollen');
      donor.ticksSinceBirth=0;
      Object.assign(grain,mother.massPoints[0].pos,{vx:0,vy:0});
      w.state.simulationStep++;
      w.dispersal.step(DT,1);
      const [seed]=w.dispersal.motes;
      assert.equal(seed.kind,'seed');
      const child=seed.embryo;
      assert.equal(child.alleleSource.frame,frame);
      const program=gene(frame===id ? mother : donor);
      assert.notDeepEqual(program,gene(w.living.get(frame)));
      assert.deepEqual(gene(child),program);
      assert.notEqual(gene(child).stages[0],program.stages[0]);
      assert(!child.growthProgramState?.siteUses?.size);
    } finally {
      config.GLOBAL_MUTATION_RATE_MODIFIER=old;
      w.dispose();
    }
  }
});
