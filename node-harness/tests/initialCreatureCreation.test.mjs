import test from 'node:test';
import assert from 'node:assert/strict';

import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { runtimeState } from '../../js/engine/runtimeState.js';
import { createSeededRandom, withRandom } from '../seededRandomScope.mjs';

function withConfigPatch(patch, fn) {
  const backup = {};
  for (const [key, value] of Object.entries(patch)) {
    backup[key] = config[key];
  }

  const runtimeBackup = runtimeState.mutationStats;

  try {
    Object.assign(config, patch);
    runtimeState.mutationStats = {};
    // The first draw sequence selects an unextended primitive. Subsequent
    // bodies exercise the random shared-edge extrusions added by the engine.
    return withRandom(createSeededRandom(619), fn);
  } finally {
    Object.assign(config, backup);
    runtimeState.mutationStats = runtimeBackup;
  }
}

function classifyTriTemplate(body) {
  const pointCount = body.blueprintPoints.length;
  const springCount = body.blueprintSprings.length;

  if (pointCount === 3 && springCount === 3) return 'triangle';
  if (pointCount === 4 && springCount === 5) {
    const anchors = body.blueprintSprings.filter(s => s.p2Index === 3).map(s => s.p1Index);
    if (anchors.includes(1) && anchors.includes(2)) return 'diamond';
  }
  if (pointCount === 7 && springCount === 12) return 'hexagon';
  if (pointCount >= 4 && pointCount <= 7 && springCount === 2 * pointCount - 3) return 'extended';
  if (pointCount >= 8 && pointCount <= 9 && springCount === 2 * pointCount - 2) return 'extended';
  return 'unknown';
}

const TEMPLATE_TRIANGLES = {
  triangle: [[0, 1, 2]],
  diamond: [[0, 1, 2], [1, 3, 2]],
  hexagon: [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 6], [0, 6, 1]]
};

function assertSharedEdgePrimitiveInvariants(body) {
  assert.equal(body.shapeType, 3);
  assert.ok(body.blueprintSprings.length > 0);

  const firstRestLength = Number(body.blueprintSprings[0].restLength);
  assert.ok(Number.isFinite(firstRestLength) && firstRestLength > 0);

  const edgeKeys = new Set();
  for (const spring of body.blueprintSprings) {
    const p1 = Number(spring.p1Index);
    const p2 = Number(spring.p2Index);
    const key = `${Math.min(p1, p2)}:${Math.max(p1, p2)}`;
    edgeKeys.add(key);

    const restLength = Number(spring.restLength);
    assert.ok(Number.isFinite(restLength) && restLength > 0);
    assert.ok(Math.abs(restLength - firstRestLength) < 1e-6);
  }

  assert.equal(edgeKeys.size, body.blueprintSprings.length);
}

function assertTriangleEdgeBudget(body, kind) {
  const triangles = TEMPLATE_TRIANGLES[kind] || [];
  assert.ok(triangles.length > 0, `missing triangle template for ${kind}`);

  const edgeRest = new Map();
  for (const s of body.blueprintSprings) {
    const key = `${Math.min(s.p1Index, s.p2Index)}:${Math.max(s.p1Index, s.p2Index)}`;
    edgeRest.set(key, Number(s.restLength));
  }

  for (const [a, b, c] of triangles) {
    const ab = edgeRest.get(`${Math.min(a, b)}:${Math.max(a, b)}`);
    const bc = edgeRest.get(`${Math.min(b, c)}:${Math.max(b, c)}`);
    const ca = edgeRest.get(`${Math.min(c, a)}:${Math.max(c, a)}`);
    assert.ok(Number.isFinite(ab) && Number.isFinite(bc) && Number.isFinite(ca));

    // Triangle inequality: two edges must cover the third edge.
    assert.ok(ab + bc + 1e-9 >= ca);
    assert.ok(ab + ca + 1e-9 >= bc);
    assert.ok(bc + ca + 1e-9 >= ab);
  }
}

// Each extrusion introduces exactly two springs ending on an existing edge.
// A seven-point central fan has one more spring than a chain of triangles.
function assertExtrusions(body) {
  const points = body.blueprintPoints.length;
  const edges = body.blueprintSprings;
  const baseSize = edges.length === points * 2 - 2 ? 7 : 3;
  assertTriangleEdgeBudget(body, baseSize === 7 ? 'hexagon' : 'triangle');
  for (let i = baseSize; i < points; i++) {
    const anchors = edges.filter(s => Math.max(s.p1Index, s.p2Index) === i)
      .map(s => Math.min(s.p1Index, s.p2Index));
    assert.equal(anchors.length, 2);
    assert.ok(edges.some(s => anchors.includes(s.p1Index) && anchors.includes(s.p2Index)));
  }
}

test('initial creature creation uses stable shared-edge triangle primitives and preserves diversity', () => {
  const templateCases = [
    {
      name: 'triangle',
      weights: {
        INITIAL_TRI_TEMPLATE_WEIGHT_TRIANGLE: 1,
        INITIAL_TRI_TEMPLATE_WEIGHT_DIAMOND: 0,
        INITIAL_TRI_TEMPLATE_WEIGHT_HEXAGON: 0
      },
      points: 3,
      springs: 3
    },
    {
      name: 'diamond',
      weights: {
        INITIAL_TRI_TEMPLATE_WEIGHT_TRIANGLE: 0,
        INITIAL_TRI_TEMPLATE_WEIGHT_DIAMOND: 1,
        INITIAL_TRI_TEMPLATE_WEIGHT_HEXAGON: 0
      },
      points: 4,
      springs: 5
    },
    {
      name: 'hexagon',
      weights: {
        INITIAL_TRI_TEMPLATE_WEIGHT_TRIANGLE: 0,
        INITIAL_TRI_TEMPLATE_WEIGHT_DIAMOND: 0,
        INITIAL_TRI_TEMPLATE_WEIGHT_HEXAGON: 1
      },
      points: 7,
      springs: 12
    }
  ];

  for (const tc of templateCases) {
    withConfigPatch(
      {
        INITIAL_TRIANGULATED_PRIMITIVES_ENABLED: true,
        INITIAL_TRI_MESH_EDGE_RIGID_CHANCE: 0,
        ...tc.weights
      },
      () => {
        const body = new SoftBody(10_000 + tc.points, 150, 180, null, false);
        const kind = classifyTriTemplate(body);
        assert.equal(kind, tc.name);
        assert.equal(body.blueprintPoints.length, tc.points);
        assert.equal(body.blueprintSprings.length, tc.springs);
        assertSharedEdgePrimitiveInvariants(body);
        assertTriangleEdgeBudget(body, kind);
      }
    );
  }

  withConfigPatch(
    {
      INITIAL_TRIANGULATED_PRIMITIVES_ENABLED: true,
      INITIAL_TRI_MESH_EDGE_RIGID_CHANCE: 0,
      INITIAL_TRI_TEMPLATE_WEIGHT_TRIANGLE: 0.25,
      INITIAL_TRI_TEMPLATE_WEIGHT_DIAMOND: 0.35,
      INITIAL_TRI_TEMPLATE_WEIGHT_HEXAGON: 0.4
    },
    () => {
      const counts = { triangle: 0, diamond: 0, hexagon: 0, extended: 0, unknown: 0 };
      const total = 60;

      for (let i = 0; i < total; i++) {
        const body = new SoftBody(20_000 + i, 200, 200, null, false);
        const kind = classifyTriTemplate(body);
        counts[kind] = (counts[kind] || 0) + 1;
        assertSharedEdgePrimitiveInvariants(body);
        if (kind === 'extended') assertExtrusions(body);
        else assertTriangleEdgeBudget(body, kind);
      }

      assert.equal(counts.unknown, 0);
      assert.ok(counts.extended > 0, 'expected at least one edge extrusion');
      assert.ok(counts.triangle > 0, `expected at least one triangle, got ${JSON.stringify(counts)}`);
      assert.ok(counts.diamond > 0, `expected at least one diamond, got ${JSON.stringify(counts)}`);
      assert.ok(counts.hexagon > 0, `expected at least one hexagon, got ${JSON.stringify(counts)}`);

      const maxShare = Math.max(...Object.values(counts)) / total;
      assert.ok(maxShare < 0.9, `unexpected homogeneity: ${JSON.stringify(counts)}`);
    }
  );
});
