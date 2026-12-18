import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { observeGrowthDecisions } from '../node-harness/developmentEffects.mjs';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';
import { openNativeWorld } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ticks: { type: 'string' },
    expected: { type: 'string' },
    'native-gpu': { type: 'boolean' },
    help: { type: 'boolean' },
  },
});
const usage = 'Usage: node scripts/audit-growth.mjs FROM.ngz --ticks N [--native-gpu] [--expected TO.ngz]';
async function digest(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), createGunzip(), async function (source) {
    for await (const chunk of source) hash.update(chunk);
  });
  return hash.digest('hex');
}

async function main() {
  if (values.help) return console.log(usage);
  const ticks = Number(values.ticks);
  if (positionals.length !== 1 || !Number.isSafeInteger(ticks) || ticks < 1) throw new Error(usage);
  const resume = positionals[0];
  const world = values['native-gpu']
    ? await openNativeWorld({ resume }, readWorld)
    : await readWorld(resume, undefined, { gpu: false });
  try {
    const start = world.tick;
    const summary = { start, ticks, events: 0, changedSamples: 0, changedCommands: 0 };
    const observer = observeGrowthDecisions();
    try {
      for (let i = 0; i < ticks; i++) {
        await world.step();
        for (const evidence of observer.drain()) {
          summary.events++;
          if (evidence.actions.length) summary.changedSamples++;
          if (evidence.physical.length) summary.changedCommands++;
          if (evidence.temporalLinks) {
            summary.temporalEvents = (summary.temporalEvents ?? 0) + 1;
            summary.temporalCommands = (summary.temporalCommands ?? 0) + Number(evidence.muteTemporal.physical.length > 0);
          }
          if (evidence.mixedLinks) {
            summary.mixedEvents = (summary.mixedEvents ?? 0) + 1;
            summary.mixedCommands = (summary.mixedCommands ?? 0) + Number(evidence.muteProducts.physical.length > 0);
          }
          const row = JSON.stringify({ tick: world.tick, ...evidence }) + '\n';
          if (!process.stdout.write(row)) await once(process.stdout, 'drain');
        }
      }
    } finally {
      observer.close();
    }
    const hash = createHash('sha256');
    for await (const block of checkpointBlocks(world)) hash.update(block);
    summary.sha256 = hash.digest('hex');
    if (values.expected) {
      const expected = await digest(values.expected);
      if (summary.sha256 !== expected)
        throw new Error(
          'Replay hash ' + summary.sha256 + ' differs from ' + expected + '. Discard the measurements.',
        );
      summary.verified = true;
    }
    console.error(JSON.stringify(summary));
  } finally {
    world.dispose();
  }
}
await main();
