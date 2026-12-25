import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { drawExcitation, gripDraw } from '../../sim-server/public/full-sim/js/classes/gripDraw.mjs';
import { ClaspPass, grippedAnimal } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function held(t) {
  const rules = config.EVOLUTION_RULES;
  t.after(() => config.EVOLUTION_RULES = rules);
  config.EVOLUTION_RULES = 219;
  const point = x => ({ pos:{x,y:0}, prevPos:{x,y:0}, radius:1, localReserve:5, invMass:1,
    signature:0, selectivity:0, preference:0, permeability:0 });
  const p = point(2), q = point(0), joint = point(10), f = point(8), side = point(12);
  p.adhesion = 1;
  f.nodeType = N.PREDATOR;
  const spring = (p1,p2) => ({p1,p2,contractility:.25});
  const springs = [spring(p,joint), spring(joint,f), spring(joint,side)];
  const a = {id:0, massPoints:[p,joint,f,side], springs, creatureEnergy:20, numPredatorNodes:1, spatialGrid:{}};
  const b = {id:1, massPoints:[q], creatureEnergy:5};
  const pass = new ClaspPass();
  const step = () => pass.finish(a, { WORLD_WIDTH:100, WORLD_HEIGHT:100, EVOLUTION_RULES:219 }, 1/60);
  pass.consider(a,p,b,q);
  step();
  assert.equal(pass.links.length,1);
  return {a,b,p,q,f,springs,step,pass};
}

test('a fold reverses the draw signal while independent branches keep their own rhythm', t => {
  const {a,b,p,q,f,springs:[inward,fold,branch]} = held(t);
  assert.equal(grippedAnimal(p), b);
  assert.equal(grippedAnimal(q), undefined);
  const changes = [];
  a.spatialGrid.observeGripDraw = (actor,other,fang,s,change) => {
    assert.ok(actor===a && other===b && fang===f);
    changes.push(change);
  };
  const positive = gripDraw(a,{gripDraw:.75});
  assert.equal(drawExcitation(positive,inward,.5),1);
  assert.equal(drawExcitation(positive,{p1:inward.p2,p2:p},.5),1);
  assert.equal(drawExcitation(positive,fold,.5),0);
  assert.equal(drawExcitation(positive,branch,.5),.5);
  assert.equal(drawExcitation(positive,inward,1),1);
  assert.equal(drawExcitation(gripDraw(a,{gripDraw:-.25}),inward,.5),.25);
  assert.deepEqual(changes,[.5,.5,-.5,-.25]);
});

test('the reflex needs a connected working fang and a live bond, including after restore', t => {
  const {a,b,p,f,springs,step,pass} = held(t);
  const draw = () => gripDraw(a,{gripDraw:1});
  const rows = structuredClone(pass.rows);
  b.parentBodyId = a.id;
  f.spareKin = true;
  assert.equal(draw(), undefined);
  f.spareKin = false;
  assert.ok(draw());
  f.localPower = 0;
  assert.equal(draw(), undefined);
  f.localPower = 1;
  f.thorn = true;
  assert.equal(draw(), undefined);
  f.thorn = false;
  springs[0].detached = true;
  assert.equal(draw(), undefined);
  springs[0].detached = false;
  p.canBeGrabber = true;
  p.isGrabbing = false;
  assert.equal(draw(), undefined);
  step();
  p.isGrabbing = true;
  assert.equal(draw(), undefined);
  pass.restore(rows, new Map([[a.id,a],[b.id,b]]), 1, assert.ok, 100,100);
  assert.ok(draw());
  config.EVOLUTION_RULES = 218;
  assert.equal(draw(), undefined);
});

test('sensing can recruit a farther fang unless already occupied by another animal', t => {
  const {a,b,f,springs:[inward]} = held(t);
  const farther = a.massPoints.at(-1);
  farther.nodeType = N.PREDATOR;
  let selected;
  a.spatialGrid.observeGripDraw = (_,__,fang) => selected = fang;
  const issue = prey => drawExcitation(gripDraw(a,{gripDraw:1},prey),inward,0);
  issue();
  assert.equal(selected,f);
  issue({owner:b,fang:farther});
  assert.equal(selected,farther);
  farther.embedded = {id:99};
  issue({owner:b,fang:farther});
  assert.equal(selected,f);
});

test('open water can inherit muscle without changing the founding anatomy draw', async () => {
  async function founders(rules) {
    const world = await createBasin({habitat:'archipelago',seed:1321,rules,gpu:false,controller:'adaptive'});
    try {
      return { muscles:world.population.filter(b=>b.muscles?.length).length,
        organs:world.population.map(b=>b.massPoints.map(p=>p.nodeType)) };
    } finally { world.dispose(); }
  }
  const old = await founders(218), current = await founders(219);
  assert.equal(old.muscles,0);
  assert.ok(current.muscles>0);
  assert.deepEqual(old.organs,current.organs);
});
