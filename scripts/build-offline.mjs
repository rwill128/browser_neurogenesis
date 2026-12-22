#!/usr/bin/env node
// Pipe the bundled Observatory app to stdin. See README for the esbuild command.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

const source = new URL('../sim-server/public/observatory/', import.meta.url);
const read = (file, encoding = 'utf8') => readFileSync(new URL(file, source), encoding);
const bundle = readFileSync(0, 'utf8').trim();
if (!bundle) throw new Error('Expected a bundled application on stdin');
const recordings = ['anglePlate.json', 'birthPlate.json', 'foodPlate.json', 'pullPlate.json', 'washing.webp'];
const guide = recordings.map(file => {
  const mime = file.endsWith('.webp') ? 'image/webp' : 'application/json';
  const data = 'data:' + mime + ';base64,' + read(file, 'base64');
  return '<script type="application/octet-stream" id="guide-' + file + '">' + data + '</script>';
}).join('\n');
const out = new URL('../dist/', import.meta.url);
const html = read('index.html')
  // The separate research apps require the web root and are not bundled.
  .replace(/<section id="research">[\s\S]*?<\/section>/, '')
  .replaceAll('./mark.svg', 'data:image/svg+xml;base64,' + read('mark.svg', 'base64'))
  // Keep stylesheet order so the offline page uses the same cascade as the web app.
  .replace(/<link\s+rel="stylesheet"\s+href="(\.\.?\/[^"]+\.css)"\s*\/?>/g,
    (_, file) => '<style>' + read(file) + '</style>')
  .replace(
    '<script type="module" src="./boot.mjs"></script>',
    () => guide + '\n<script>' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>',
  );
if (/(?:src|href)="\.\.?\//.test(html)) throw new Error('The offline page still references local files');
mkdirSync(out, { recursive: true });
writeFileSync(new URL('Neurogenesis.html', out), html);
console.log('Built dist/Neurogenesis.html');
