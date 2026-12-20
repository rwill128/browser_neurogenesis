import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('the offline builder embeds every Observatory stylesheet in document order', t => {
  const root = mkdtempSync(join(tmpdir(), 'neurogenesis-offline-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = new URL('../../sim-server/public/observatory/', import.meta.url);
  const dir = join(root, 'sim-server/public/observatory');
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(root, 'scripts'));
  const script = join(root, 'scripts/build-offline.mjs');
  copyFileSync(new URL('../../scripts/build-offline.mjs', import.meta.url), script);
  copyFileSync(new URL('mark.svg', source), join(dir, 'mark.svg'));
  const page = readFileSync(new URL('index.html', source), 'utf8');
  const files = [...page.matchAll(/href="\.\/([^"]+\.css)"/g)].map(m => m[1]);
  assert.ok(files.includes('style.css') && files.includes('bitePanel.css'));
  for (const file of files) copyFileSync(new URL(file, source), join(dir, file));
  writeFileSync(join(dir, 'index.html'), page.replace('</head>', '<link rel="stylesheet" href="./extra.css"></head>'));
  writeFileSync(join(dir, 'extra.css'), '.example { content: "$&"; }');
  execFileSync(process.execPath, [script], { input: 'void 0;' });
  const html = readFileSync(join(root, 'dist/Neurogenesis.html'), 'utf8');
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]);
  assert.deepEqual(styles, [...files, 'extra.css'].map(file => readFileSync(join(dir, file), 'utf8')));
  assert.doesNotMatch(html, /<link\b[^>]*stylesheet|(?:src|href)="\.\.?\//);
});
