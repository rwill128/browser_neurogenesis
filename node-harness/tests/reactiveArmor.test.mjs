import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { CLASP_RULES, surfaceOpenness } from '../../sim-server/public/full-sim/js/classes/claspGenes.mjs';
import { depositShell, reactArmor } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
function cell(x, nodeType = N.EATER, radius = 1) {
  return { pos:{x,y:40}, prevPos:{x,y:40}, invMass:1, nodeType, radius, linkCount:1, localReserve:10 };
}
function body(id, ...massPoints) {
  return { id, massPoints, springs:[], currentMaxEnergy:20 * massPoints.length, creatureEnergy:10 * massPoints.length,
    energyCostFromBaseNodes:0, energyGainedFromPredation:0,
    surfaceGenes:{ hardness:1, coat:0, bias:0, toxin:0, resistance:0 } };
}

test('only work on living tissue can close it, bounded by local reserves and the inherited response', () => {
  const p = cell(0), q = cell(2), b = body(1,p,q);
  assert.equal(reactArmor(b,p,.01,1),0);
  p.hardening = .7;
  assert.equal(reactArmor(b,p,0,1),0);
  assert.equal(reactArmor(b,p,.01,0),0);
  p.detached = true;
  assert.equal(reactArmor(b,p,.01,1),0);
  assert.equal(p.reactionArmor,undefined);
  p.detached = false;
  p.localReserve = .1;
  b.creatureEnergy = 10.1;
  close(reactArmor(b,p,.01,1),.1);
  assert.ok(p.reactionArmor > 0 && p.reactionArmor < p.hardening);
  assert.equal(reactArmor(b,p,1,1),0);
  close(p.localReserve,0);
  close(q.localReserve,10);
  close(b.energyCostFromBaseNodes,.1);
  close(b.creatureEnergy,10);
  assert.equal(p.shell,undefined);
  assert.equal(q.reactionArmor,undefined);
  p.localReserve = 2;
  b.creatureEnergy = 12;
  reactArmor(b,p,1,1);
  assert.equal(p.reactionArmor,p.hardening);
  close(b.creatureEnergy,p.localReserve+q.localReserve);
  close(b.energyCostFromBaseNodes,.45*p.hardening);
  const before = b.creatureEnergy;
  depositShell(b,1,1,true,CLASP_RULES);
  close(p.reactionArmor,.5);
  depositShell(b,3,2,true,CLASP_RULES);
  assert.equal(p.reactionArmor,undefined);
  assert.equal(surfaceOpenness(p),1);
  assert.equal(b.creatureEnergy,before);
});

// A supported tooth moves into the victim from each side. Both teeth
// meet the same tissue in the same pass, including at different speeds.
function impacts({ rules = CLASP_RULES, shell = 0, hardening = 1, armor, fangArmor, thorn = false, pair = false }) {
  const p = Object.assign(cell(84), { shell, hardening, reactionArmor:armor });
  const prey = body(3,p);
  function attacker(direction) {
    const fang = cell(84-direction*4,N.PREDATOR,2), base = cell(84-direction*9);
    Object.assign(fang, { fangExtension:1, predatorRadiusGene:5, thorn, reactionArmor:fangArmor });
    fang.prevPos.x -= .025*direction;
    const b = body(direction===1?1:2, fang,base);
    b.springs.push({ p1:fang,p2:base,stiffness:160 });
    b._resolveDyeEffectScale = () => 1;
    b._sanitizePredatorRadiusGene = v => v;
    return b;
  }
  const hits = [];
  const observe = (a,b,fang,target,tooth,load,before,after,paid) => {
    assert.equal(target,p);
    hits.push({ work:load.work, width:load.width, penetration:load.penetration, paid, armor:p.reactionArmor });
  };
  new FangPass().finish(pair ? [attacker(1),prey,attacker(-1)] : [attacker(1),prey], {
    EVOLUTION_RULES:rules, WORLD_WIDTH:600, WORLD_HEIGHT:440, GRID_CELL_SIZE:24,
    PREDATOR_RADIUS_GENE_MAX:10, ENERGY_SAPPED_PER_PREDATION_BASE:2, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0,
  }, { surfaceTick:1, observeLoad:observe, observeThorn:observe });
  close(p.localReserve,prey.creatureEnergy);
  close(prey.creatureEnergy + prey.energyCostFromBaseNodes + hits.reduce((s,h)=>s+h.paid,0),10);
  return { hits,p,prey };
}

test('even a completely blocked pair of strikes triggers a response after both contacts settle', () => {
  const { hits,p,prey } = impacts({ shell:1, pair:true });
  assert.equal(hits.length,2);
  assert.ok(hits.every(h => h.work > 0 && !h.paid && h.armor === undefined));
  const work = hits.reduce((sum,h) => sum+h.work/h.width,0);
  close(p.reactionArmor,-Math.expm1(-work/.00075));
  close(prey.energyCostFromBaseNodes,.45*p.reactionArmor);
  assert.ok(p.shell < 1 && p.shell > 0);
  const old = impacts({ shell:1, pair:true, rules:154 });
  const passive = impacts({ shell:1, pair:true, hardening:0 });
  for (const control of [old,passive]) {
    assert.deepEqual(control.hits,hits);
    assert.equal(control.p.shell,p.shell);
    assert.equal(control.p.reactionArmor,undefined);
    assert.equal(control.prey.energyCostFromBaseNodes,0);
  }
});

test('a later strike on bare contracted tissue draws less liquid at identical work, including thorn injury', () => {
  for (const thorn of [false,true]) {
    const [open] = impacts({thorn}).hits;
    const [closed] = impacts({thorn,armor:.75}).hits;
    assert.ok(open.paid > 0 && open.penetration > 0);
    assert.equal(closed.work,open.work);
    close(closed.penetration,open.penetration*.4);
    close(closed.paid,open.paid*.4);
    const [fromClosed] = impacts({thorn,fangArmor:.75}).hits;
    close(fromClosed.paid,open.paid*(thorn ? 1 : .4));
  }
});

test('contraction reduces light intake and slows loose food processing, leaving the rest for another mouth', async t => {
  const w = await createBasin({ seed:11, rules:CLASP_RULES, scale:1, habitat:'archipelago', gpu:false });
  t.after(() => w.dispose());
  w.state.lightField.fill(1);
  const original = encodeBody(w.population[0]);
  function sample(armor) {
    const b = decodeBody(original,w.state,w.rules);
    const [p,q] = b.massPoints;
    b.massPoints = [p,q];
    b.springs = [];
    b.currentMaxEnergy = 100;
    b.creatureEnergy = 50;
    for (const point of b.massPoints) {
      Object.assign(point, { nodeType:point===p ? N.PHOTOSYNTHETIC : N.EATER, radius:2, shell:0,
        localReserve:25, hardening:1, reactionArmor:armor });
      Object.assign(point.pos, { x:point===p?40:20, y:20 });
    }
    const food = { pos:{x:20,y:20}, radius:1.5, life:1, detritusEnergy:4 };
    const grid = Array.from({ length:config.GRID_COLS*config.GRID_ROWS }, () => []);
    const i = Math.floor(20/config.GRID_CELL_SIZE);
    grid[i+i*config.GRID_COLS].push({ type:'particle', particleRef:food });
    b.setSpatialGrid(grid);
    b._finalizeUpdateAndCheckStability(DT);
    b._updateEnergyBudget(DT,w.fluid,b.nutrientField,b.lightField);
    return { light:b.energyGainedFromPhotosynthesis, eaten:b.energyGainedFromEating, food };
  }
  const open = sample(undefined), closed = sample(.75);
  assert.ok(open.light > 0 && open.food.isEaten);
  close(closed.light,open.light*.4);
  close(closed.eaten,open.eaten*.4);
  // The membrane's extraction efficiency can be below one. Check the
  // remaining physical stock separately from the energy it yielded.
  close(closed.food.detritusEnergy,4*.6);
  close(closed.food.foodFraction,.6);
});
