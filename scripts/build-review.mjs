#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { openReviewWriter } from './review-writer.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

export async function buildReview(args, report = console.log) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      'native-gpu': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const usage = 'Usage: node scripts/build-review.mjs --out run.ngv [--native-gpu] early.ngz later.ngz ...';
  if (values.help) return report(usage);
  if (!values.out || !positionals.length) throw new Error(usage);
  const options = { gpu: values['native-gpu'] ? await nativeFlowProvider() : false, maxScale: 32 };
  const writer = await openReviewWriter(values.out);
  try {
    for (const path of positionals) {
      let world = await readWorld(path, undefined, options);
      try {
        report(JSON.stringify(await writer.capture(world)));
      } finally {
        world.dispose();
        // V8 can keep this async local alive through the next awaited
        // restore. Drop the disposed population before reading more.
        world = null;
      }
    }
    report(JSON.stringify(await writer.finish()));
  } finally {
    await writer.abort();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildReview(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
