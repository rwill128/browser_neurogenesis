// A single recorded comparison. The two arms are identified by the
// opening joint cut and the roles of its surviving connected pieces.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {join} from 'node:path';
import {checkRenewalClip} from './renewal-choices.mjs';

const [dir,out]=process.argv.slice(2);
if(!dir||!out)throw Error('Expected the three recordings of #3252 and an output file');
const entries=[];
const times=new Set();
const round=x=>Math.round(100*x);
let identity;
for(const mode of ['other','ordinary','pivot']){
  const trial=JSON.parse(await readFile(join(dir,mode+'.json'),'utf8'));
  const {clip:c,results:[b]}=trial;
  assert.deepEqual([trial.from,trial.to,trial.mode,trial.seed,trial.scale,trial.rules],
    [15000,18000,mode,1339,12,165]);
  checkRenewalClip(trial,3252,3000);
  if(mode==='ordinary')assert.match(trial.digest,/^[0-9a-f]{64}$/);
  const {sites,frames,cuts}=c;
  const start=frames[0];
  const current=[b.pivot,b.other,b.drop,sites.map(p=>[p.origin,p.role,p.life]),
    start.links,start.cells.map(p=>p.slice(0,7))];
  identity??=current;
  assert.deepEqual(current,identity);
  assert.deepEqual([sites.length,b.pivot,b.other,b.drop],[14,0,5,[1,2,3,4,5,6]]);
  assert.deepEqual([0,1,5,7].map(i=>sites[i].role),['Attractor','Fang','Attractor','Jet']);
  const links=start.links.map(([i,j])=>[i,j]);
  assert.equal(cuts.length,1);
  const pose=frame=>{
    const ids=new Set(frame.cells.map(p=>p[0]));
    assert.deepEqual(frame.links.map(([i,j])=>[i,j]),links.filter(([i,j])=>ids.has(i)&&ids.has(j)));
    const x=Math.min(...frame.cells.map(p=>p[1])),y=Math.min(...frame.cells.map(p=>p[2]));
    return frame.cells.map(p=>{
      assert.equal(p[3],start.cells[p[0]][3]);
      return [p[0],round(p[1]-x),round(p[2]-y),Math.round(p[4]),Math.round(p[11]*100)];
    });
  };
  const cut=cuts[0];
  for(const f of frames)if(f.t%5===0)times.add(f.t);
  // Use an extra local frame on either side of a measured split.
  for(const loss of c.losses){times.add(loss.t-1);times.add(loss.t)}
  const d=frames.filter(f=>f.t%5===0||c.losses.some(l=>l.t===f.t||l.t-1===f.t));
  const story={mode,sites:sites.map(p=>[p.role,p.color,start.cells[p.i][3]]),links,
    points:b.points,children:b.children.map(k=>[k.tick,k.offspring.length]),
    cut:{t:cut.t,shed:cut.shed,expired:cut.expired,pose:pose(cut),energy:cut.energy},
    frames:d.map(f=>[f.t,pose(f),Math.round(f.energy),Math.round(10*f.cost)])};
  console.log(mode,cut.t,cut.expired,cut.shed,story.frames.at(-1)[1].map(p=>p[0]),b.limb.pushTicks);
  entries.push(story);
}
const source=await readFile(new URL('./renewal-compare.html',import.meta.url),'utf8');
const data=JSON.stringify({entries,times:[...times].sort((a,b)=>a-b)});
const encoded=gzipSync(data,{level:9}).toString('base64');
await writeFile(out,source.replace('<!--records-->',encoded));
