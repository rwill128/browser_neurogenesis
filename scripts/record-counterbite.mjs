// The captions follow one observed encounter. Only publish the study when
// both independent camera runs witnessed the corresponding strikes.
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';

const out = resolve('artifacts/combat362');
await mkdir(out, { recursive: true });
const recorder = fileURLToPath(new URL('./record-basin.mjs', import.meta.url));
async function follow(id, span, name) {
  const base = resolve(out, name);
  if (!process.argv.includes('--use-existing')) {
    const child = spawnSync(process.execPath, [recorder,
      '--rules', '149', '--scale', '8', '--seed', '1322', '--controller', 'adaptive', '--habitat', 'archipelago',
      '--bites', '--camera', 'follow', '--follow', String(id), '--span', String(span),
      '--start', '45', '--seconds', '6', '--width', '1280', '--height', '800',
      '--ticks-per-frame', '1', '--fps', '24', '--out', base+'.mp4', '--metadata', base+'.json'
    ], { stdio: 'inherit' });
    if (child.error) throw child.error;
    if (child.status !== 0) throw new Error('Camera run failed for #'+id);
  }
  const film = JSON.parse(await readFile(base+'.json', 'utf8'));
  equal(film.samples.length, 144);
  equal(film.controller, 'adaptive');
  equal(film.seed, 1322);
  return film.samples.map(({ tick, biteFlow }, i) => {
    equal(tick, i+45);
    return biteFlow;
  });
}

const first = await follow(409, 75, 'counterbite');
const other = await follow(699, 72, 'flank');
for (let i = 0; i < first.length; i++)
  deepStrictEqual(first[i], other[i], 'The two cameras disagree at tick '+(i+45));

function expect(tick, a, b, fang, target, tookEnergy) {
  const row = first[tick-45]?.rows.find(r => r.a === a && r.b === b && r.last === tick);
  ok(row && row.fang+1 === fang && row.target+1 === target && (row.paid>0) === tookEnergy,
    'The recorded encounter has changed at tick '+tick+'. Check the captions.');
}
expect(71,409,191,12,10,true);
expect(129,699,409,6,3,true);
expect(141,409,699,4,10,true);
expect(141,699,409,10,4,false);
expect(142,409,699,4,10,false);
expect(142,699,409,10,4,false);
expect(157,699,409,10,3,true);
await copyFile(new URL('./counterbite.html',import.meta.url), resolve(out,'watch.html'));
console.log(resolve(out,'watch.html'));
