import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { contactLedger } from '../../scripts/audit-surfaces.mjs';

const settings = {
  EVOLUTION_RULES: 110, WORLD_WIDTH: 600, WORLD_HEIGHT: 440, GRID_CELL_SIZE: 24,
  PREDATOR_RADIUS_GENE_MAX: 10, ENERGY_SAPPED_PER_PREDATION_BASE: 2,
  ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 0,
};
const point = (x, y, vx = 0, nodeType = N.EYE) => ({
  pos: { x, y }, prevPos: { x: x-vx, y }, radius: 2, invMass: 1, nodeType, predatorRadiusGene: 5,
});
function body(id, p1, p2) {
  return { id, massPoints: [p1, p2], springs: [{ p1, p2 }], surfaceGenes: { hardness: .5 },
    currentMaxEnergy: 100, creatureEnergy: 40, energyGainedFromPredation: 0,
    _sanitizePredatorRadiusGene: n => n, _resolveDyeEffectScale: () => 1 };
}
function jaw(id, x, dir = 1) {
  return body(id, point(x, 40, dir*.5, N.PREDATOR), point(x-5*dir, 40, dir*.5));
}
const victim = () => body(3, point(105, 40), point(105, 45));
const levels = b => b.massPoints.map(p => p.localReserve);
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-10, a + ' differs from ' + b);

test('exhaust the exposed cell, refill across a link without any nearby jaw, then bite again', () => {
  const pass = new FangPass(), prey = victim(), a = jaw(1, 100);
  pass.finish([a,prey], settings, {});
  assert.deepEqual(levels(prey), [0,20]);
  assert.equal(a.creatureEnergy, 60);
  assert.equal(prey.creatureEnergy, 20);
  pass.finish([prey], settings, {});
  const refill = 20/8 * (4/5)**2;
  close(prey.massPoints[0].localReserve, refill);
  close(prey.massPoints[1].localReserve, 20-refill);
  for (const p of prey.massPoints) Object.assign(p.prevPos, p.pos);
  const b = jaw(2, 100);
  pass.finish([b,prey], settings, {});
  const refilled = refill + (20-2*refill)/8 * (4/5)**2;
  close(b.energyGainedFromPredation, refilled);
  close(prey.massPoints[0].localReserve, 0);
  close(prey.massPoints[1].localReserve, 20-refilled);
  close(a.creatureEnergy + b.creatureEnergy + prey.creatureEnergy, 120);
});

test('two fangs hitting the same site share the remainder regardless of population order', () => {
  for (const reverse of [true, false]) {
    const a = jaw(1, 100), b = jaw(2, 110, -1), prey = victim();
    const audit = contactLedger({ rules: 110, tick: 50 });
    new FangPass().finish(reverse ? [a,b,prey] : [prey,b,a], { ...settings,
      ENERGY_SAPPED_PER_PREDATION_BASE: 0, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 2 }, audit);
    assert.equal(a.creatureEnergy, 50);
    assert.equal(b.creatureEnergy, 45);
    assert.equal(prey.creatureEnergy, 25);
    assert.deepEqual(levels(prey), [5,20]);
    assert.deepEqual(audit.loads.local.examples.map(e => [e.attacker,e.available,e.paid,e.remaining]),
      [[1,20,10,10],[2,10,5,5]]);
  }
});

test('account for actual room and keep earlier saves on their original whole-body rule', () => {
  for (const [rules,stock,paid] of [[110,100,0],[110,99.5,.5],[109,40,2]]) {
    const a = jaw(1, 100), prey = victim();
    a.creatureEnergy = stock;
    new FangPass().finish([prey,a], { ...settings, EVOLUTION_RULES: rules }, {});
    assert.equal(a.creatureEnergy, stock+paid);
    assert.equal(prey.creatureEnergy, 40-paid);
    assert.deepEqual(levels(prey), rules === 110 && paid ? [20-paid,20] : [undefined,undefined]);
  }
});

test('at equal work a narrower contact wears more of either coating, with no type advantage', () => {
  function contact(gene, hardness, vx, vy) {
    const a = jaw(1, 100), b = victim();
    // Align both supports. An off-axis target can start turning as the
    // normal impulse is applied, introducing slip even on a straight push.
    const support = b.massPoints[1];
    for (const v of [support.pos, support.prevPos]) Object.assign(v, { x: 110, y: 40 });
    a.massPoints[0].predatorRadiusGene = gene;
    for (const p of a.massPoints) {
      p.prevPos.x = p.pos.x - vx;
      p.prevPos.y = p.pos.y - vy;
    }
    b.massPoints[0].shell = .8;
    b.surfaceGenes.hardness = hardness;
    let event;
    new FangPass().finish([a,b], settings, {
      observeLoad(a,b,f,p,t,load,before,after,paid) {
        assert.equal(paid, 0);
        event = { wear: before-after, load };
      },
    });
    return event;
  }
  for (const hardness of [.2,.8]) {
    const fine = contact(3, hardness, .1, 0), broad = contact(7, hardness, .1, 0);
    close(fine.load.work, broad.load.work);
    close(fine.load.width, 1.496);
    close(broad.load.width, 2.424);
    close(fine.wear * fine.load.width, broad.wear * broad.load.width);
    assert.ok(fine.wear > broad.wear && broad.wear > 0);
    for (const gene of [3,7]) {
      const push = contact(gene, hardness, .1, 0);
      const slip = contact(gene, hardness, .1, .15);
      const glide = contact(gene, hardness, 0, .15);
      assert.equal(push.load.friction, 0);
      assert.ok(slip.load.friction > 0 && slip.wear > push.wear);
      assert.equal(glide.load, null);
      assert.equal(glide.wear, 0);
    }
  }
  for (const gene of [3,7])
    assert.ok(contact(gene, .2, .1, 0).wear > contact(gene, .8, .1, 0).wear);
});
