import assert from 'node:assert/strict';
import test from 'node:test';
import { Propulsion } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const settings = {
  MAX_SWIMMER_OUTPUT_MAGNITUDE: 6,
  MAX_JET_OUTPUT_MAGNITUDE: 0.18,
  SWIMMER_NODE_ENERGY_COST: 3,
  JET_NODE_ENERGY_COST: 2,
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

test('unequal masses preserve stroke impulse, angular impulse and the at-rest work bound', () => {
  for (const cap of [0, 0.5, 2, 5])
    for (const count of [1, 2, 5])
      for (const aim of [0, 1, 2]) {
        const points = [0.7, 0.42, 1.8, 0.55, 0.62].map((mass, i) => ({
          mass,
          invMass: 1 / mass,
          pos: { x: 113 + i * i, y: 70 + ((13 * i) % 7) },
          force: { x: 0, y: 0 },
          nodeType: (i + aim) % 2 ? NodeType.JET : NodeType.SWIMMER,
        }));
        for (let i = 0; i < count; i++) {
          const p = points[i],
            angle = aim === 2 ? 1.3 * i : aim;
          if (p.nodeType === NodeType.JET)
            p.jetData = { currentMagnitude: 0.09, currentAngle: angle + Math.PI };
          else p.swimmerActuation = { magnitude: 3, angle };
        }
        const s = new Propulsion(
          { massPoints: points, motorImpulseMagnitudeCap: cap },
          6.25,
          4.5,
          0.018,
          settings,
        );
        let x = 0,
          y = 0,
          spin = 0,
          work = 0,
          budget = 0;
        for (let i = 0; i < count; i++) {
          const p = points[i],
            jet = p.nodeType === NodeType.JET;
          const angle = jet ? p.jetData.currentAngle : p.swimmerActuation.angle;
          s.prepare(p, jet ? 0.09 : 3, angle, jet);
          const jx = (-s.wx * s.sx) / s.water,
            jy = (-s.wy * s.sy) / s.water;
          close(jx * Math.sin(angle), jy * Math.cos(angle));
          assert.equal(jx * Math.cos(angle) + jy * Math.sin(angle) < 0, jet);
          x += jx;
          y += jy;
          spin += (p.pos.x - s.cx) * jy - (p.pos.y - s.cy) * jx;
          work += 0.5 * s.water * (jx * jx + jy * jy);
          budget += 0.5 * 9 * (p.invMass + s.swimmerWater) * (jet ? 2 / 3 : 1);
          s.recoil(p, { x: s.wx, y: s.wy }, DT);
        }
        s.apply(DT);
        for (const p of points) {
          const jx = p.force.x * DT,
            jy = p.force.y * DT;
          x -= jx;
          y -= jy;
          spin -= (p.pos.x - s.cx) * jy - (p.pos.y - s.cy) * jx;
          work += 0.5 * p.invMass * (jx * jx + jy * jy);
        }
        close(x, 0);
        close(y, 0);
        close(spin, 0);
        if (count === 1) close(work, budget);
        assert.ok(work <= budget + 1e-9);
        if (count === 1 && cap) assert.notEqual(points.at(-1).force.x, 0);
      }
});

test('a live jet recoils only when it can discharge, keeping old rules unchanged', async (t) => {
  const world = await createBasin({ gpu: false, rules: 60 });
  const previous = config.EVOLUTION_RULES;
  t.after(() => {
    config.EVOLUTION_RULES = previous;
    world.dispose();
  });
  const animal = world.population.find((b) => b.numJetNodes && b.massPoints.every((p) => !p.isFixed));
  const bytes = encodeBody(animal);
  function displacement(rules, fire, allowed) {
    config.EVOLUTION_RULES = rules;
    const b = decodeBody(bytes, world.state);
    const f = world.fluid;
    f.clear();
    for (const p of b.massPoints) {
      p.prevPos.copyFrom(p.pos);
      p.currentExertionLevel = 0;
      if (p.swimmerActuation) p.swimmerActuation.magnitude = 0;
      if (p.jetData) p.jetData.currentMagnitude = 0;
    }
    const p = b.massPoints.find((p) => p.nodeType === NodeType.JET);
    p.maxEffectiveJetVelocity = allowed ? 1 : 0;
    p.currentExertionLevel = fire ? 0.5 : 0;
    p.jetData.currentMagnitude = p.currentExertionLevel * 0.18;
    p.jetData.currentAngle = 0;
    b._performPhysicalUpdates(DT, f);
    const x = b.massPoints.reduce((v, q) => v + q.mass * (q.pos.x - q.prevPos.x), 0);
    return { x, wake: motorFlow(p).x };
  }
  const on = displacement(62, true, true),
    off = displacement(62, false, true);
  assert.ok(on.wake > 0 && on.x < off.x);
  assert.deepEqual(displacement(62, true, false), off);
  const legacy = displacement(60, true, true);
  assert.ok(legacy.wake > 0 && legacy.x >= off.x - 1e-12);
});
