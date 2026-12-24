import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { text } from 'node:stream/consumers';
import { supervisedChrome } from '../../scripts/supervise-chrome.mjs';

const posix = { skip: !supervisedChrome().executablePath, timeout: 8000 };

test('browser protocol pipes stay direct and inherited stderr cannot hold Playwright open', posix, async () => {
  const { executablePath, env } = supervisedChrome(process.execPath);
  const fake = `
    const { readSync, writeSync } = require('node:fs');
    const message = Buffer.alloc(4);
    readSync(3, message);
    writeSync(4, message);
    // Keep a copy of the log pipe like a Chrome helper. Stop when the
    // supervisor drops the reader, with a failsafe for a broken launcher.
    require('node:child_process').spawn(process.execPath, ['-e', \`
      process.stderr.on('error', () => process.exit());
      setInterval(() => process.stderr.write('.'), 50);
      setTimeout(() => process.exit(), 5000);
    \`], {stdio:['ignore','ignore',2]});
    process.exit(0);
  `;
  const child = spawn(executablePath, ['-e', fake], {
    env, stdio: ['ignore','pipe','pipe','pipe','pipe'],
  });
  const done = once(child, 'close');
  const reply = text(child.stdio[4]);
  child.stdio[3].end('test');
  const start = performance.now();
  assert.deepEqual(await done, [0, null]);
  assert.equal(await reply, 'test');
  assert(performance.now() - start < 4000, 'A helper kept the browser logs open');
});

test('a browser ignoring the lost debug channel exits when the runner dies', posix, async () => {
  const module = new URL('../../scripts/supervise-chrome.mjs', import.meta.url);
  const fake = `
    process.on('SIGTERM', () => { console.log('stopped'); process.exit(0) });
    console.log('ready');
    setTimeout(() => process.exit(1), 5000);
  `;
  // Only this throwaway process acts as the Playwright owner. Inherit the
  // test's observation pipe so logging cannot itself trigger shutdown.
  const runner = spawn(process.execPath, ['--input-type=module', '-e', `
    import { spawn } from 'node:child_process';
    import { supervisedChrome } from '${module.href}';
    const {executablePath, env} = supervisedChrome(process.execPath);
    spawn(executablePath, ['-e', ${JSON.stringify(fake)}], {
      env, stdio: ['ignore', 1, 2, 'pipe', 'pipe'],
    });
  `], {stdio:['ignore','pipe','inherit']});
  let log = '';
  runner.stdout.on('data', chunk => {
    log += chunk;
    if (log.trim() === 'ready') runner.kill('SIGKILL');
  });
  assert.deepEqual(await once(runner, 'close'), [null, 'SIGKILL']);
  assert.equal(log.trim(), 'ready\nstopped');
});
