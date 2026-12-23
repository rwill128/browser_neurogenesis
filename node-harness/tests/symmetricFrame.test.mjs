import test from 'node:test';
import assert from 'node:assert/strict';
import { symmetricFrame } from '../../sim-server/public/full-sim/js/engine/symmetricFrame.mjs';
import { matchedRows, validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { divideRay } from '../../sim-server/public/full-sim/js/engine/frameRay.mjs';
import { canAttach, clearGeometry, reshapeRepeat } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { MovementType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

function plan(mesh, scale) {
  const blueprintPoints = mesh.cells.map(({ relX, relY, radius }, i) => ({
    relX: relX * scale, relY: relY * scale, radius: radius * scale, mass: .5,
    frameSite: mesh.sites[i], policyLocus: 'locus/72/' + i, bending: .7,
    nodeType: NodeType.PHOTOSYNTHETIC, movementType: MovementType.FLOATING, dyeColor: [12, 120, 230],
  }));
  const blueprintSprings = mesh.edges.map(([p1Index, p2Index]) => {
    const a = blueprintPoints[p1Index], b = blueprintPoints[p2Index];
    return { p1Index, p2Index, restLength: Math.hypot(a.relX - b.relX, a.relY - b.relY),
      stiffness: 220, damping: 24, isRigid: false, activationIntervalGene: 1 };
  });
  return { blueprintPoints, blueprintSprings };
}

const copies = mesh => Math.max(...mesh.sites.filter(Boolean).map(k => Math.abs(k) >> 4));
const order = mesh => mesh.sites.some(k => k < 0) ? 'mirror' : copies(mesh);
function* frames(count) {
  const rng = mulberry32(1321);
  for (let i = 0; i < count; i++) {
    const mesh = symmetricFrame(7 + Math.floor(6 * rng()), rng, canAttach);
    if (mesh) yield mesh;
  }
}

test('every shoulder, limb and fork repeats over its complete set of material sites', () => {
  const kinds = new Set();
  let accepted = 0, forks = 0;
  for (const mesh of frames(320)) {
    const { points, sites, cells } = mesh;
    const n = copies(mesh), mirror = order(mesh) === 'mirror';
    kinds.add(order(mesh));
    accepted++;
    assert.ok(points.length <= 24);
    for (const scale of [4.7, 7.5]) {
      const body = plan(mesh, scale);
      const { blueprintPoints: p, blueprintSprings: s } = body;
      assert.ok(validFrame(body, 182) && clearGeometry(p, s));
      assert.ok(s.every(e => e.restLength <= 14 && e.restLength >= 1));
      assert.equal(matchedRows(p, s).get(2).length, n);
    }
    for (const site of sites) {
      if (site === undefined || site >> 4 !== 1) continue;
      const row = site & 15;
      if (row > 8) forks++;
      const base = sites.indexOf(site), [x, y] = points[base];
      for (let j = 1; j < n; j++) {
        const a = 2 * Math.PI * j / n, i = sites.indexOf((mirror ? -1 : 1) * (16 * (j + 1) + row));
        assert.ok(i > 0);
        const u = mirror ? x : x * Math.cos(a) - y * Math.sin(a);
        const v = mirror ? -y : x * Math.sin(a) + y * Math.cos(a);
        assert.ok(Math.hypot(points[i][0] - u, points[i][1] - v) < 1e-10);
        assert.equal(cells[i].radius, cells[base].radius);
        if (row > 8) {
          const parent = sites.indexOf((mirror ? -1 : 1) * (16 * (j + 1) + (row & 7) - 1));
          assert.ok(mesh.edges.some(([from, to]) => from === parent && to === i));
        }
      }
    }
  }
  assert.deepEqual(kinds, new Set(['mirror', 2, 3, 4, 5, 6, 7, 8]));
  assert.ok(accepted > 300 && forks > 0);
  assert.equal(symmetricFrame(10, mulberry32(7), () => false), null);
});

test('each radial order can gain a complete arm up to eight without losing forks', () => {
  const config = {
    GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4, GROWTH_MAX_POINTS_PER_CREATURE: 24,
    NEW_SPRING_REST_LENGTH_MAX: 14,
  };
  const sources = new Set();
  let forked = 0;
  for (const mesh of frames(320)) {
    const g = plan(mesh, 7.5);
    const { blueprintPoints: points, blueprintSprings: links } = g;
    const old = order(mesh), row = matchedRows(points, links).get(2);
    const divided = divideRay(g, config, row, .6);
    if (old === 'mirror' || old === 8) assert.equal(divided, false);
    if (!divided) {
      assert.equal(g.blueprintPoints, points);
      assert.equal(g.blueprintSprings, links);
      continue;
    }
    sources.add(old);
    assert.ok(validFrame(g, 182));
    assert.ok(clearGeometry(g.blueprintPoints, g.blueprintSprings));
    assert.equal(matchedRows(g.blueprintPoints, g.blueprintSprings).get(2).length, old + 1);
    const donor = points.filter(p => p.frameSite >> 4 === g.planChange.ray.source);
    if (donor.some(p => (p.frameSite & 15) > 8)) forked++;
    assert.deepEqual(g.blueprintPoints.slice(points.length).map(p => p.frameSite),
      donor.map(p => 16 * (old + 1) + (p.frameSite & 15)));
  }
  assert.deepEqual(sources, new Set([2, 3, 4, 5, 6, 7]));
  assert.ok(forked > 0);
});

test('one inherited edit reaches all the spokes and loaded tips remain free to flex', async t => {
  // Use identical passive tissue and water across shapes to isolate the joints.
  const w = await createBasin({ gpu: false, rules: 181, seed: 1321, scale: 1, controller: 'adaptive' });
  t.after(() => w.dispose());
  const seen = new Set();
  for (const mesh of frames(120)) {
    if (seen.has(order(mesh))) continue;
    const g = Object.assign(structuredClone(w.population[0].exportBlueprint()), plan(mesh, 7.5));
    const span = g.blueprintSprings.find(e => mesh.sites[e.p2Index] === 18).restLength;
    assert.equal(reshapeRepeat(g, 2, .97, .04, 14), copies(mesh));
    for (const { edge } of matchedRows(g.blueprintPoints, g.blueprintSprings).get(2))
      assert.ok(Math.abs(edge.restLength - .97 * span) < 1e-8);
    const b = withRandomSource(mulberry32(71), () => new SoftBody(72, 300, 220, g, true));
    const terminal = Math.max(...mesh.sites.filter(site => site >= 18 && site <= 23));
    const tip = b.massPoints[mesh.sites.indexOf(terminal)];
    const hub = b.massPoints[0], before = tip.pos.y - hub.pos.y;
    tip.prevPos.y -= .15;
    for (let i = 0; i < 90; i++) {
      b._performPhysicalUpdates(DT, w.fluid);
      assert.equal(b.isUnstable, false);
      if (!i) assert.ok(Math.abs(tip.pos.y - hub.pos.y - before) > .01);
    }
    assert.equal(b.springs.length, mesh.edges.length);
    for (const s of b.springs) {
      const d = Math.hypot(s.p1.pos.x - s.p2.pos.x, s.p1.pos.y - s.p2.pos.y);
      assert.ok(Math.abs(d / s.restLength - 1) < .1);
    }
    seen.add(order(mesh));
  }
  assert.equal(seen.size, 8);
});
