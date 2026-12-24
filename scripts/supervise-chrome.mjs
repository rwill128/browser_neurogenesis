#!/usr/bin/env node
// Playwright starts Chrome in its own process group. A killed Node runner
// cannot execute its finally block, and Chrome can outlive the debug pipe.
// Keep a small parent in that same private group. Never search for or send
// signals to processes by name, profile or a PID read from disk.
import { spawn } from 'node:child_process';
import { delimiter, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(import.meta.url);
// Same stable channel locations as Playwright. Windows uses its regular
// launcher because it does not expose reparenting via process.ppid.
const stable = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: '/opt/google/chrome/chrome',
}[process.platform];

export function supervisedChrome(executable = stable) {
  if (!executable) return {};
  return {
    executablePath: script,
    env: {
      ...process.env,
      PATH: dirname(process.execPath) + delimiter + (process.env.PATH ?? ''),
      NEUROGENESIS_BROWSER: executable,
      NEUROGENESIS_OWNER: String(process.pid),
    },
  };
}

function supervise() {
  const { NEUROGENESIS_BROWSER: executable, NEUROGENESIS_OWNER: owner, ...env } = process.env;
  if (!executable || process.ppid !== Number(owner)) throw Error('Missing Chrome owner');
  // No debugging port. Playwright speaks to Chrome on its original pipes.
  // Own the log pipes ourselves so a grandchild holding stderr open cannot
  // delay Playwright's close event after the browser itself exits.
  const child = spawn(executable, process.argv.slice(2), {
    stdio: ['ignore', 'pipe', 'pipe', 3, 4], env,
  });
  const alive = () => child.exitCode === null && child.signalCode === null;
  let deadline;
  function stop() {
    if (!alive() || deadline) return;
    child.kill('SIGTERM');
    deadline = setTimeout(() => { if (alive()) child.kill('SIGKILL'); }, 2000);
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, stop);
  process.on('exit', () => { if (alive()) child.kill('SIGKILL'); });
  for (const stream of ['stdout', 'stderr']) {
    process[stream].on('error', stop);
    child[stream].pipe(process[stream]);
  }
  setInterval(() => { if (process.ppid !== Number(owner)) stop(); }, 1000).unref();
  child.once('exit', code => process.exit(code ?? 1));
}

if (process.argv[1] === script) supervise();
