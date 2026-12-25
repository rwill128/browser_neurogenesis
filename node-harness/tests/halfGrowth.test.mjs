import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { BODY_SIZE_RULES } from '../../sim-server/public/observatory/dimensions.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { expression } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { proposeStrokes } from '../../sim-server/public/full-sim/js/engine/strokeField.mjs';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { finishGrowthSupports } from '../../sim-server/public/full-sim/js/engine/tipSupport.mjs';
import { severSpring } from '../../sim-server/public/full-sim/js/engine/sever.mjs';
import { rememberCut, tryRegeneration } from '../../sim-server/public/full-sim/js/engine/regeneration.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a+' != '+b);
const draw = fn => withRandomSource(mulberry32(14),fn);

function clearSpace(w) {
  const space = w.state.spatialGrid.growthSpace = createBirthSpace(w.fluid.config);
  const index = buildReproductionIndex(w.population,w.population,w.fluid.config);
  space.clearLiveLinks = (...args) => index.isBudClear(...args);
}

async function basin(t,bodyScale) {
  const w = await createBasin({ gpu:false, seed:6, scale:1, bodyScale, controller:'adaptive', rules:BODY_SIZE_RULES });
  t.after(() => w.dispose());
  clearSpace(w);
  return w;
}

function growTip(w,b) {
  const g = b.growthGenome;
  g.growthStages = [];
  g.growthChancePerTick = 1;
  g.nodesPerGrowthWeights = [{ count:1, weight:1 }];
  Object.assign(g.growthPlan,{ symmetryMode:'none', appendageBias:1, bend:1.4,
    branchDepthCap:3, extension:.78, taper:.85 });
  for (const op of g.growthProgram) if (op.site) op.site.closingReach = 9;
  b.creatureEnergy = b.currentMaxEnergy;
  assert.ok(draw(() => b._attemptGrowthStep(DT,w.fluid)));
  const bud = b.maturation.active;
  assert.equal(bud.rods.length,1);
  advanceMaturation(b,bud.seconds,w.fluid.config);
  finishGrowthSupports(w);
  return bud;
}

test('a half-size tip matures on schedule and its paid closing spring survives inspection and reload', async t => {
  async function build(scale) {
    const w = await basin(t,scale);
    const b = w.living.get(0), bud = growTip(w,b);
    const link = b.springs.find(s => s.closingSite);
    assert.ok(link.restLength >= 4*scale && link.restLength < 8*scale);
    const packet = packView(w,b.id).packet;
    const row = unpackDisplay(packet).development.sites.find(s => s.supports);
    assert.equal(row.closingReach,9);
    assert.equal(row.supports[0][4],link.restLength);
    const decode = () => decodeBody(encodeBody(b),w.state,w.rules);
    assert.equal(decode().springs.at(-1).restLength,link.restLength);
    const census = decodeBody(encodeBody(b),{},w.rules,scale);
    assert.equal(census.springs.at(-1).restLength,link.restLength);
    const length = link.restLength;
    for (const invalid of [3.99*scale,9.01*scale]) {
      link.restLength = invalid;
      assert.throws(decode);
    }
    link.restLength = length;
    return { bud, length };
  }
  const full = await build(1), half = await build(.5);
  near(half.length,full.length/2);
  near(half.bud.seconds,full.bud.seconds);
  near(half.bud.grownMass,full.bud.grownMass);
  near(half.bud.radius,full.bud.radius/2);
  near(half.bud.point.radius,full.bud.point.radius/2);
  near(half.bud.rods[0].start,full.bud.rods[0].start/2);
  near(half.bud.rods[0].end,full.bud.rods[0].end/2);
});

test('regeneration scales blueprint tissue once and reuses the physical measurements of postnatal tissue', async t => {
  const w = await basin(t,.5), cfg = w.fluid.config;
  function replace(b,s) {
    b.creatureEnergy = b.currentMaxEnergy;
    const loss = severSpring(b,s,w.state,cfg);
    assert.equal(loss.removed.size,1);
    rememberCut(b,s,loss.removed,loss.lostSprings,cfg);
    clearSpace(w);
    b.regeneration.ready = 0;
    b.growthCooldownRemaining = 0;
    assert.ok(draw(() => tryRegeneration(b,cfg)));
    const bud = b.maturation.active;
    near(bud.rods[0].end,s.restLength);
    near(bud.grownMass,s.p2.mass);
    near(bud.grownRadius,s.p2.radius);
  }
  const original = w.living.get(0);
  replace(original,original.springs.at(-1));
  const grown = w.living.get(2);
  replace(grown,growTip(w,grown).rods[0].s);
});

test('a mirrored stroke keeps its inherited pitch and builds both arms at the world scale', async t => {
  const gene = Object.freeze({ enabled:true, reflect:true, order:1, angle:.1, spread:.79, turn:.17,
    segments:3, variant:0, offset:0, pitch:8.8, width:.34, taper:.97, onset:17, duration:3 });
  async function build(scale) {
    const w = await basin(t,scale);
    const b = w.living.get(2), g = b.growthGenome;
    const site = g.growthProgram.find(op => op.site).site;
    b.absoluteAgeTicks = gene.onset;
    b._ensureGrowthProgramState(1);
    Object.assign(site,{ stroke:gene, fidelity:1 });
    const n = b.massPoints.length, m = b.springs.length;
    const profile = b._resolveGrowthProfileForAge(g,b.absoluteAgeTicks);
    const result = draw(() => proposeStrokes(b,gene,profile,expression(b,site),w.fluid.config));
    assert.equal(result.nodesAdded,6);
    near(result.totalEdgeLength,6*gene.pitch*scale);
    for (const s of b.springs.slice(m)) {
      near(s.restLength,gene.pitch*scale);
      near(Math.hypot(s.p1.pos.x-s.p2.pos.x,s.p1.pos.y-s.p2.pos.y),s.restLength);
    }
    return b.massPoints.slice(n);
  }
  const full = await build(1), half = await build(.5);
  half.forEach((p,i) => {
    near(p.radius,full[i].radius/2);
    near(p.mass,full[i].mass);
  });
});
