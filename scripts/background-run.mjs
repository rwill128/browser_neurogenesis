#!/usr/bin/env node
// One process owns one world. The launcher pipes controls to stdin and reads
// small progress records on stdout. No commands depend on an open browser tab.
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { open, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline';

async function replaceSave(engine, file) {
  // Keep the previous complete .ngz intact if compression or storage fails.
  const temp = file + '.part';
  // A producer can fail before the asynchronous open completes. Establish
  // ownership first so a late open cannot recreate an already removed file.
  const output = createWriteStream(temp, { mode: 0o600, flags: 'wx' });
  await once(output, 'open');
  try {
    await pipeline(engine.stream(), output);
    const handle = await open(temp, 'r+');
    try { await handle.sync(); } finally { await handle.close(); }
    await rename(temp, file);
  } finally {
    output.destroy();
    await rm(temp, { force: true });
  }
}

export async function runBackground(directory, { create, report, stopping, interval = 300000 }) {
  const file = join(directory, 'world.ngz');
  report({state:'starting'});
  const engine = await create(file);
  const { seed, habitat, scale, backend, helpers } = engine;
  let savedTick = engine.tick, rate = 0;
  function status(state) {
    const { tick, population, viable } = engine;
    return { state, tick, population, viable, rate, savedTick, seed, habitat, scale, backend, helpers };
  }
  async function checkpoint() {
    if (engine.tick === savedTick) return;
    report(status('saving'));
    await replaceSave(engine, file);
    savedTick = engine.tick;
  }
  try {
    let last = performance.now(), previous = engine.tick, due = last + interval;
    report(status('running'));
    while (!stopping() && engine.viable) {
      await engine.step();
      const now = performance.now();
      if (now >= due) {
        await checkpoint();
        due = performance.now() + interval;
      }
      const elapsed = performance.now() - last;
      if (elapsed >= 1000) {
        rate = (engine.tick - previous) * 1000 / elapsed;
        last += elapsed;
        previous = engine.tick;
        report(status('running'));
      }
    }
    await checkpoint();
  } finally {
    await engine.dispose();
  }
  const ready = status('ready');
  const record = join(directory, 'ready.json');
  await writeFile(record + '.part', JSON.stringify(ready), { mode: 0o600 });
  await rename(record + '.part', record);
  report(ready);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let stop = false, connected = true;
  const finish = () => { stop = true; };
  process.on('SIGINT', finish);
  process.on('SIGTERM', finish);
  process.on('SIGHUP', finish);
  process.stdout.on('error', () => { connected = false; finish(); });
  const input = createInterface({input:process.stdin});
  input.on('line', line => { if (line === 'stop') finish(); });
  input.on('close', finish);
  const report = value => { if (connected) process.stdout.write(JSON.stringify(value) + '\n'); };
  try {
    const { openBackgroundEngine } = await import('./background-engine.mjs');
    await runBackground(process.argv[2], { create:openBackgroundEngine, report, stopping:() => stop });
  } catch (error) {
    report({ state:'error', error:error.message || 'The background simulation stopped.' });
    process.exitCode = 1;
  } finally {
    input.close();
    process.stdin.unref?.();
  }
}
