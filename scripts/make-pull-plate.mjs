// node scripts/make-pull-plate.mjs START.ngz POSES_DIR OUTPUT.json
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { decodePullPlate, firstPull, pullFrames } from '../sim-server/public/observatory/pullPlate.mjs';

export async function makePullPlate(save,dir){
  const bytes=gunzipSync(await readFile(save));
  const h=JSON.parse(bytes.subarray(4,4+bytes.readUInt32LE(0)));
  assert.deepEqual([h.seed,h.scale,h.backend,h.rules,h.world.tick],[1339,12,'WebGPU',168,firstPull-1]);
  const {x,y,radius:rockRadius,fixed}=h.rocks.find(r=>r.id===130);
  assert(fixed);
  const data={first:firstPull,reef:{x,y,radius:rockRadius}};
  const frames={};
  let anchor;
  for(const mode of ['normal','pair','once','elsewhere']){
    const r=JSON.parse(await readFile(join(dir,mode+'.json'),'utf8'));
    assert.deepEqual([r.mode,r.seed,r.scale,r.rules,r.actor,r.partner,r.cell,r.role,r.from,r.to,r.initial],
      [mode,h.seed,h.scale,h.rules,5473,4270,6,'Attractor',18482,19082,[]]);
    assert.equal(r.rows.length,600);
    frames[mode]=r.rows.slice(0,pullFrames);
    if(mode==='elsewhere'){
      assert.equal(r.withheld,1);
      assert([r.extra.a,r.extra.b].every(id=>id!==r.actor&&id!==r.partner));
      assert.deepEqual(frames.elsewhere,frames.normal);
      continue;
    }
    const track=Buffer.alloc(148*pullFrames), events=[];
    const start=frames.normal[0];
    for(const k of ['fieldBill','command','local','power','proposed'])assert.deepEqual(r.rows[0][k],start[k]);
    for(const [i,row] of frames[mode].entries()){
      const k=i*148;
      assert.equal(row.tick,firstPull+i);
      assert.deepEqual(row.poses.map(b=>b.sites.length),[12,24]);
      const links=row.poses.flatMap(b=>b.links);
      const cells=row.poses.flatMap(b=>b.sites).map(([id,type,thorn,px,py,radius],j)=>{
        assert.equal(j,id);
        assert([px,py,radius].every(Number.isFinite));
        if(id===19){
          anchor??=[px,py];
          assert.deepEqual([px,py],anchor);
          assert(Math.abs(Math.hypot(x-px,y-py)-(radius+rockRadius))<.1);
        }
        track.writeUInt16LE(Math.round((px-128)*512),k+4*j);
        track.writeUInt16LE(Math.round(py*512),k+4*j+2);
        return {role:thorn?10:type,radius};
      });
      data.cells??=cells;
      data.links??=links;
      assert.deepEqual(cells,data.cells);
      assert.deepEqual(links,data.links);
      assert(row.proposed && !!row.omitted===!row.force);
      if(row.force){
        assert.deepEqual(row.force,row.proposed);
        track.writeInt16LE(Math.round(row.force.x*2048),k+144);
        track.writeInt16LE(Math.round(row.force.y*2048),k+146);
      }
      assert(row.links.length<=1);
      const grip=row.links[0], hits=row.strikes??[];
      if(grip){
        assert.deepEqual([grip.a,grip.b,grip.i,grip.scrubA],[4270,5473,6,0]);
        assert([4,6].includes(grip.j));
      }
      assert(hits.length<=1);
      for(const s of hits){
        assert.deepEqual([s.tick,s.attacker,s.from,s.target,s.to,s.thorn,s.credited],[row.tick,4270,18,5473,1,true,0]);
        assert(s.removed>0);
      }
      events.push([12+row.target-1,grip?grip.j*(grip.scrubB>0?-1:1):0,hits[0]?.removed??0]);
    }
    data[mode]={track:track.toString('base64'),events};
  }
  const plate=decodePullPlate(data);
  for(const [mode,values] of Object.entries(plate.arms))for(const [i,f] of values.entries()){
    const row=frames[mode][i];
    assert.equal(f.pulled,!!row.force);
    row.poses.flatMap(b=>b.sites).forEach(([id,,,px,py])=>{
      assert(Math.abs(f.xy[id][0]-px)<=1/1024&&Math.abs(f.xy[id][1]-py)<=1/1024);
    });
  }
  return data;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [save,dir,file]=process.argv.slice(2);
  const json=JSON.stringify(await makePullPlate(save,dir))+'\n';
  console.log(Buffer.byteLength(json),'bytes');
  await writeFile(file,json,{flag:'wx'});
}
