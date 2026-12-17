import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Tests of the standalone labs and their solver modules form one track.
// New full-sim and Observatory tests join the application track by default.
const labTest = /GpuOnly|^(?:creatureSpec|fieldToStructure|dyeBarrier|gpuLab|miniScenarioWatchdog|rigid|runtimeSolver|softCluster|softDeformation|softXpbd)/;

/** Discover both tracks from the same directory so they cannot overlap or omit a test. */
export function runTrack(labs) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = readdirSync(new URL('./tests/', import.meta.url))
    .filter(name => name.endsWith('.test.mjs') && labTest.test(name) === labs)
    .sort()
    .map(name => `node-harness/tests/${name}`);
  if (!files.length) throw new Error('No tests found for this track');
  const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', cwd: root });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
