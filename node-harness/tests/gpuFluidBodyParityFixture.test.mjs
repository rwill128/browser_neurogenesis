import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runFluidReference } from '../fixtures/fluidBodyScenarios.mjs';

function groupTolerance(metric, tolerances) {
  if (metric.includes('Carry')) return tolerances.carry;
  if (metric.includes('Drag')) return tolerances.drag;
  if (metric.includes('Feedback')) return tolerances.feedback;
  if (metric.includes('Swim')) return tolerances.swim;
  if (metric.startsWith('wakeV')) return tolerances.wakeVelocity;
  if (metric.startsWith('dye')) return tolerances.wakeDye;
  if (metric.startsWith('boundary')) return tolerances.boundary;
  return tolerances.position;
}

function assertFixtureParity(fixtureFilename) {
  const fixturePath = new URL(`../fixtures/${fixtureFilename}`, import.meta.url);
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const actual = runFluidReference(fixture);
  assert.equal(actual.timeline.length, fixture.timeline.length);

  let maxDelta = 0;
  let worstMetric = null;
  for (let i = 0; i < fixture.timeline.length; i++) {
    const expectedStep = fixture.timeline[i];
    const actualStep = actual.timeline[i];
    const metrics = Object.keys(expectedStep).filter((k) => k !== 'step');
    for (const metric of metrics) {
      const tolerance = groupTolerance(metric, fixture.tolerances);
      const delta = Math.abs(actualStep[metric] - expectedStep[metric]);
      if (delta > maxDelta) {
        maxDelta = delta;
        worstMetric = `step=${i} metric=${metric}`;
      }
      assert.ok(delta <= tolerance,
        `${fixture.name} ${worstMetric || ''} expected=${expectedStep[metric]} actual=${actualStep[metric]} delta=${delta} tol=${tolerance}`);
    }
  }

  for (const metric of Object.keys(fixture.final)) {
    const tolerance = groupTolerance(metric, fixture.tolerances);
    const delta = Math.abs(actual.final[metric] - fixture.final[metric]);
    if (delta > maxDelta) {
      maxDelta = delta;
      worstMetric = `final metric=${metric}`;
    }
    assert.ok(delta <= tolerance,
      `${fixture.name} ${worstMetric || ''} expected=${fixture.final[metric]} actual=${actual.final[metric]} delta=${delta} tol=${tolerance}`);
  }

  const last = actual.timeline.at(-1);
  assert.ok(last.rigidDrag > last.softDrag * 0.75,
    `${fixture.name}: rigid drag should remain comparable/higher than soft`);
  assert.ok(last.rigidFeedback > last.softFeedback * 1.15,
    `${fixture.name}: rigid feedback should remain stronger than soft`);

  const wakeVelocityMetric = Object.keys(last).find((k) => k.startsWith('wakeVx'));
  const boundaryDyeMetric = Object.keys(last).find((k) => k.startsWith('boundaryDyeR'));
  assert.ok(Math.abs(last[wakeVelocityMetric]) > 0.45,
    `${fixture.name}: wake velocity should remain non-trivial (${wakeVelocityMetric}=${last[wakeVelocityMetric]})`);
  assert.ok(last[boundaryDyeMetric] > 0.01,
    `${fixture.name}: boundary dye sample should remain non-zero (${boundaryDyeMetric}=${last[boundaryDyeMetric]})`);

  return { fixture, maxDelta, worstMetric };
}

test('node harness fluid+body coupling reproducibly matches browser reference fixtures', () => {
  const results = [
    assertFixtureParity('gpuFluidBodyCoupling.browserRef.json'),
    assertFixtureParity('gpuFluidBodyCoupling.scaledBoundary.browserRef.json')
  ];

  for (const { fixture, maxDelta } of results) {
    const maxTolerance = Math.max(
      fixture.tolerances.carry,
      fixture.tolerances.drag,
      fixture.tolerances.feedback,
      fixture.tolerances.swim,
      fixture.tolerances.wakeVelocity,
      fixture.tolerances.wakeDye,
      fixture.tolerances.boundary,
      fixture.tolerances.position
    );
    assert.ok(maxDelta <= maxTolerance, `${fixture.name} maxDelta=${maxDelta} maxTolerance=${maxTolerance}`);
  }
});
