import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { productHistory } from '../node-harness/productHistory.mjs';
import { observeGrowthDecisions } from '../node-harness/developmentEffects.mjs';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';
import { openNativeWorld } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ticks: { type: 'string' },
    'follow-products': { type: 'string' },
    expected: { type: 'string' },
    'native-gpu': { type: 'boolean' },
    help: { type: 'boolean' },
  },
});
const usage = 'Usage: node scripts/audit-growth.mjs FROM.ngz --ticks N [--native-gpu] [--expected TO.ngz] [--follow-products N]';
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
  const follow = Number(values['follow-products'] ?? 0);
  if (values['follow-products'] !== undefined && (!Number.isSafeInteger(follow) || follow < 1))
    throw new Error(usage);
  const resume = positionals[0];
  const world = values['native-gpu']
    ? await openNativeWorld({ resume }, readWorld)
    : await readWorld(resume, undefined, { gpu: false });
  try {
    const start = world.tick;
    const summary = { start, ticks, events: 0, changedSamples: 0, changedCommands: 0 };
    const history = follow ? productHistory(follow) : null;
    const observer = observeGrowthDecisions(history);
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
        if (history) {
          for (const result of history.drain(world.living, i + 1 === ticks)) {
            const line = JSON.stringify({ type: 'product-history', tick: world.tick, ...result }) + '\n';
            if (!process.stdout.write(line)) await once(process.stdout, 'drain');
          }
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
