import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../sim-server/public/runtime-solvers/stepSoftDeformationGpuOnly.js', import.meta.url), 'utf8');

test('soft deformation gpu-only stage refreshes collapse classification from WGSL spring metrics', () => {
  assert.match(
    source,
    /function refreshSoftDeformationClassificationFromMetrics\(\{[\s\S]*thresholds,[\s\S]*\}\)/,
    'expected helper to recompute warning/severe/severeCollapse summary from stage metrics',
  );

  assert.match(
    source,
    /if \(wgslApplied\) \{[\s\S]*refreshSoftDeformationClassificationFromMetrics\(\{[\s\S]*thresholds: deformationThresholds,[\s\S]*\}\);[\s\S]*\}/,
    'expected authoritative WGSL spring metrics path to refresh deformation classification before intervention gating',
  );

  assert.match(
    source,
    /if \(severeInterventionsOn && deform\?\.severeCollapseCount > 0\) \{/,
    'expected severe intervention gate to continue using severeCollapseCount after WGSL classification refresh',
  );
});
