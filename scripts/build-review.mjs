#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { openWebGPUWorld, readWorld } from './run-world.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { openReviewWriter } from './review-writer.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

// Close Chrome and its loopback bridge between files. Only the recording
// writer survives the transition. No solver step occurs during capture.
async function captureChrome(resume, writer) {
  const host = await openWebGPUWorld({ resume });
  try {
    return await writer.capture(host);
  } finally {
    await host.dispose();
  }
}

export async function buildReview(args, report = console.log) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      webgpu: { type: 'boolean' },
      'native-gpu': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const usage = 'Usage: node scripts/build-review.mjs --out run.ngv [--webgpu | --native-gpu] early.ngz later.ngz ...';
  if (values.help) return report(usage);
  if (!values.out || !positionals.length || (values.webgpu && values['native-gpu'])) throw new Error(usage);
  const options = { gpu: values['native-gpu'] ? await nativeFlowProvider() : false, maxScale: MAX_HEADLESS_SCALE };
  const writer = await openReviewWriter(values.out);
  try {
    for (const path of positionals) {
      const frame = values.webgpu ? await captureChrome(path, writer)
        : await readWorld(path, undefined, { ...options, captureReview: writer.capture });
      report(JSON.stringify(frame));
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
