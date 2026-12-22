// node scripts/make-angle-plate.mjs REPLAY_FOLDER OUTPUT.json
// Run against the completed 375-tick scripts/replay-fang-angle.mjs comparison.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {summarize} from './fang-angle-report.mjs';
import {verifyCase} from './replay-fang-angle.mjs';
import {powerFraction} from '../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import {decodeAnglePlate} from '../sim-server/public/observatory/anglePlate.mjs';

const first=18001,last=18375;
const actors=['original','observed','minus','plus'];
const links=[[4,5],[5,6],[5,7]];
const milli=x=>Math.round(x*1000);
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,'inconsistent contact geometry');

function extract({summary,frames,contacts,sites},radius){
  assert.equal(summary.to,last);
  assert.deepEqual(sites.slice(3,7).map(p=>p.role),['Eye','Fang','Thorn','Repulsor']);
  for(let i=3;i<=6;i++){
    const p=sites[i];
    assert(p.slot===i+1&&p.body===5035&&p.first===first-1&&p.origin==='locus/491/'+i&&p.r>0);
  }
  const byTick=new Map(contacts.map(c=>[c.tick,c]));
  let injury=frames[0].cells[3][6];
  const rows=frames.slice(1).map(({pass:p,cells,links:springs,tick},index)=>{
    const [eye,fang,thorn,repulsor]=cells.slice(3,7);
    assert.deepEqual([eye[0],fang[0],thorn[0],repulsor[0]],[3,4,5,6]);
    assert.deepEqual(springs,frames[0].links);
    const subset=springs.filter(([a,b])=>a===4||b===4||(a>=3&&b>=3&&a<=6&&b<=6));
    assert.deepEqual(subset.map(pair=>pair.map(n=>n+1)),links);
    assert(p&&p.slot===5&&p.tip===radius&&radius>0&&p.length>0&&p.x===fang[1]&&p.y===fang[2]);
    const rel=[eye,thorn,repulsor].map(([,x,y])=>[x-p.x,y-p.y]);
    // The saved centre of each support must reproduce the opening socket
    // direction at impact. These bodies did not wrap between pose and pass.
    let sx=0,sy=0;
    for(const [x,y] of rel){
      const d=Math.hypot(x,y);
      sx-=x/d;sy-=y/d;
    }
    const axis=Math.atan2(sy,sx)+p.angle;
    near(Math.cos(axis),p.ux);near(Math.sin(axis),p.uy);
    const prev=frames[index];
    assert.equal(eye[5],powerFraction(prev.cells[3][3],prev.cap/prev.cells.length,true));
    assert(Number.isFinite(eye[3])&&eye[3]>=0);
    const row=[...rel.flat().map(milli),milli(p.length*p.ux),milli(p.length*p.uy),
      milli(eye[3]),Math.round((1-eye[5])*1e6)];
    const c=byTick.get(tick);
    if(c){
      assert(c.self&&!c.web&&c.target===3&&c.slot===4&&c.x===eye[1]&&c.y===eye[2]);
      // Same rounded-tooth entry equation as livingSurface.mjs. A dry
      // touch without a load does not contain a recorded first distance.
      const [x,y]=rel[0], span=radius+sites[3].r;
      const reach=x*p.ux+y*p.uy-Math.sqrt(span*span-(x*p.uy-y*p.ux)**2);
      assert(reach>0&&reach<=p.length);
      row.push(milli(reach));
      if(c.loaded){
        near(reach,c.first);
        near(c.nx,(x-reach*p.ux)/span);
        near(c.ny,(y-reach*p.uy)/span);
        row.push(c.paid);
        injury+=c.paid;
      }
    }
    assert.equal(eye[6],injury,'unattributed wound on eye 4');
    return row;
  });
  return {angle:summary.used,rows};
}

export async function makeAnglePlate(dir){
  const arms={};
  let opening,sites,radius;
  for(const arm of actors){
    const path=join(dir,arm);
    const read=async file=>JSON.parse(await readFile(join(path,file),'utf8'));
    const {endpoint,...meta}=await read('complete.json');
    assert.deepEqual(meta,await read('window.json'));
    const events=JSON.parse(gunzipSync(await readFile(join(path,'events.json.gz'))));
    const report=summarize(events);
    verifyCase(arm,{...meta,endpoint},report);
    assert.deepEqual(report,await read('summary.json'));
    opening??=events.frames[0];
    assert.deepEqual(events.frames[0],opening);
    const focus=events.sites.slice(3,7).map(({slot,role,r,color})=>({slot,role,r,color}));
    sites??=focus;
    assert.deepEqual(focus,sites);
    radius??=events.frames[1].pass.tip;
    arms[arm]=extract(events,radius);
  }
  return {first,last,sites,links,radius,arms};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, ,dir,path]=process.argv;
  assert(dir&&path,'expected REPLAY_FOLDER OUTPUT.json');
  const data=await makeAnglePlate(dir);
  const json=JSON.stringify(data)+'\n';
  assert(Buffer.byteLength(json)<100000);
  await writeFile(path,json,{flag:'wx'});
  console.log(Buffer.byteLength(json),'bytes');
  for(const [name,{firstHit,minimum,peak,frames}] of Object.entries(decodeAnglePlate(data).arms)){
    const {count,total}=frames.at(-1);
    console.log(name,{firstHit,minimum,peak,count,total});
  }
}
