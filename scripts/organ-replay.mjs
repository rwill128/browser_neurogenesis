// A verified extract of both full-world continuations of the same animal.
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const [dir,out]=process.argv.slice(2);
if(!dir||!out)throw Error('Expected directory with joint-inherited.json and joint-base.json, then output HTML');
const from=8840,to=9350;
const runs=[];
let opening;
for(const mode of ['inherited','base']){
  const r=JSON.parse(await readFile(join(dir,'joint-'+mode+'.json'),'utf8')),c=r.clip;
  assert.deepEqual([r.mode,r.seed,r.scale,r.from,r.to,c.id,r.opening.locus],[mode,1338,12,6000,12000,2074,'locus/491/2']);
  if(!runs.length)assert.equal(r.digest,'b0e83ec338a4d5e79f4392ec65c38744f054135b5fa103f2b2472aeda47a01d7');
  const identity=[r.opening,c.frames[0].links,c.frames[0].cells.map(a=>a.slice(0,7))];
  opening??=identity;
  assert.deepEqual(identity,opening);
  assert.equal(c.sites[2].origin,r.opening.locus);
  assert.equal(c.sites[2].role,'Chloroplast');
  assert.equal(c.sites[18].first,9044);
  assert.equal(c.sites[18].role,runs.length?'Fang':'Thorn');
  const cut=c.cuts[0];
  assert.deepEqual([cut.t,cut.expired,cut.shed.length],runs.length?[8990,[2],8]:[9248,[2],9]);
  const frames=c.frames.filter(f=>f.t>=from&&f.t<=to);
  assert.equal(frames.length,to-from+1);
  const links=[],index=new Map(),measurements=[];
  const cells=frames.map((f,k)=>{
    assert.equal(f.t,from+k);
    const key=JSON.stringify(f.links.map(([i,j])=>[i,j]));
    if(!index.has(key)){index.set(key,links.length);links.push(JSON.parse(key))}
    const anchor=f.cells.find(p=>p[0]===3),target=f.cells.find(p=>p[0]===2);
    assert.equal(!!target,f.t<cut.t);
    const visible=new Set(f.cells.map(p=>p[0]));
    assert(f.links.every(([i,j])=>visible.has(i)&&visible.has(j)));
    const position=f.cells.map(p=>[p[0],Math.round((p[1]-anchor[1])*100),Math.round((p[2]-anchor[2])*100),Math.round(p[3]*100)]);
    const work=target?Math.round(10*(target[5]-target[6])):null;
    measurements.push([index.get(key),work]);
    return position;
  });
  const strength=c.frames[0].cells[2][c.fields.indexOf('expression')];
  assert.equal(strength,runs.length?r.opening.base:r.opening.base*(1+r.opening.bias));
  runs.push({strength,life:c.sites[2].life,roles:c.sites.map(p=>p.role),colors:c.sites.map(p=>p.color),
    cuts:c.cuts.filter(p=>p.t>=from&&p.t<=to).map(p=>[p.t,p.expired,p.shed]),cells,links,measurements});
}
const payload=gzipSync(JSON.stringify({from,to,runs}),{level:9}).toString('base64');
const template=await readFile(new URL('./organ-replay.html',import.meta.url),'utf8');
await writeFile(out,template.replace('RECORDED_TRACKS',payload));
