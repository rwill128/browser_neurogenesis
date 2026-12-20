// Create a portable viewer of the three measured pairs. The explanations
// are specific to these subjects. Check the observations before publishing.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { nodeNames, tissueColor } from '../sim-server/public/observatory/tissues.mjs';
import { separation } from './branch-motion.mjs';

const [output,...files] = process.argv.slice(2);
assert.ok(output && files.length===3, 'Supply OUT.html and the #26, #732 and #163 motion files');
const cases = [];
for (const path of files) {
  const row = JSON.parse(await readFile(path,'utf8'));
  const { active:a, closed:b, outlets, tracked, diameter, delta } = row;
  assert.deepEqual(a[0],b[0]);
  assert.equal(a.length,121);
  assert.ok(a.every((f,i) => f.tick === a[0].tick+i));
  assert.deepEqual(separation(a,b,outlets),{tracked,diameter,delta});
  assert.ok(b.every(f=>!f.impulses.length));
  const losses = frames => frames.filter((f,i) => i && f.cells.length<frames[i-1].cells.length).map(f=>f.tick);
  assert.deepEqual(losses(a),losses(b));
  assert.deepEqual(losses(a),[{26:6182,732:6848,163:5505}[row.id]]);
  const pushes=a.flatMap(f=>f.impulses);
  assert.equal(row.pushes,pushes.length);
  const net = [1,2].map(i=>pushes.reduce((v,p)=>v+p[i],0));
  row.alignment = Math.round(100*Math.hypot(...net)/pushes.reduce((s,p)=>s+Math.hypot(p[1],p[2]),0));
  cases.push(row);
}
assert.deepEqual(cases.map(r=>[r.id,r.seed,r.scale,r.active[0].tick,r.outlets,r.pushes,r.alignment,
  r.delta.at(-1)[4].toFixed(2),r.tracked.length,...[r.active,r.closed].map(frames=>
    frames.find(f=>!f.cells.some(c=>r.outlets.includes(c[0])))?.tick)]),[
  [26,1321,4,6091,[16],65,71,'14.19',14,6182,6182],
  [732,6113,8,6781,[14],67,12,'0.46',13,6848,6848],
  [163,1321,4,5463,[2,3],145,76,'3.47',4,undefined,undefined],
]);
const template=await readFile(new URL('branch-motion.html',import.meta.url),'utf8');
const json=JSON.stringify({cases,names:nodeNames,colors:nodeNames.map((_,i)=>tissueColor(i))}).replaceAll('<','\\u003c');
await writeFile(output,template.replace('/*RECORDING*/',()=>json));
