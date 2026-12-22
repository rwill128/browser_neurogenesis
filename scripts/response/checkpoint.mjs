// R162 WebGPU checkpoint reader. Stream the large planes past the census.
// Decode specimens one at a time. The log cannot identify a remapped site.
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { dimensions, populationLimit, dispersalLimit } from '../../sim-server/public/observatory/dimensions.mjs';
import { decodeBody, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { descentFrameCount } from '../../sim-server/public/observatory/descent.mjs';
import { ancestralRegionFrameCount } from '../../sim-server/public/observatory/ancestralRegions.mjs';
import { validSource } from '../../sim-server/public/observatory/alleleSource.mjs';
import { sameClaspGenes } from '../../sim-server/public/full-sim/js/classes/claspGenes.mjs';
import { sameResponse } from '../../sim-server/public/full-sim/js/classes/membraneResponse.mjs';

const version='Neurogenesis/adaptive-1';
const bounded=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const recipe=b=>b.blueprintPoints.map(p=>({key:p.policyLocus??null,role:p.nodeType,pore:p.poreBias,wash:p.washBias}));

export function identify(body) {
  assert(validSource(body,162),'Invalid parent receipt');
  return {id:body.id,parent:body.parentBodyId??null,donor:body.pollenParentId??null,
    frame:body.alleleSource?.frame,imported:body.alleleSource?.loci??[],plan:recipe(body)};
}

export function cellKey(body,p) {
  const key=p.policyOrigin;
  const matches=body.blueprintPoints.filter(s=>s.policyLocus===key);
  if(!key||matches.length!==1||body.massPoints.filter(q=>q.policyOrigin===key).length!==1)return null;
  const s=matches[0];
  assert(sameClaspGenes(s,p)&&sameResponse(s,p),'Cell differs from its surface recipe');
  return p.nodeType===s.nodeType&&(p.nodeType!==0||p.thorn===s.thorn)&&
    !!p.canBeGrabber===!!s.canBeGrabber?key:null;
}

export function verifyHeader(h,log) {
  assert(h.version===version&&h.rules===162&&h.controller==='adaptive'&&h.backend==='WebGPU'&&
    h.habitat==='archipelago','Expected an adaptive R162 WebGPU Archipelago');
  const {area,founders,fieldSize}=dimensions(h.scale,h.rules,h.habitat);
  assert(h.seed===log.seed&&h.scale===log.scale&&h.world.tick===log.tick&&h.state.simulationStep===log.tick&&
    h.world.births===log.births&&h.world.deaths===log.deaths&&h.bodies===log.n&&h.clasps===log.live.length&&
    h.world.maxGeneration===log.generation,'Log and checkpoint disagree');
  assert(h.bodies===founders+h.world.births-h.world.deaths&&bounded(h.bodies,populationLimit(area,h.rules))&&
    bounded(h.motes,dispersalLimit(area,h.rules))&&bounded(h.particles,1200*area)&&bounded(h.donors,h.bodies+h.motes)&&
    bounded(h.policyTemplates,h.motes)&&bounded(h.dormantTemplates,h.policyTemplates)&&h.descent);
  return fieldSize**2*4;
}

async function unpack(chunks,log) {
  const input=chunks[Symbol.asyncIterator]();
  let buf=Buffer.alloc(0);
  async function read(size,skip=false) {
    const dst=skip?null:Buffer.allocUnsafe(size);
    for(let n=0;n<size;){
      if(!buf.length){
        const next=await input.next();
        assert(!next.done,'Truncated checkpoint');
        buf=next.value;
      }
      const k=Math.min(size-n,buf.length);
      if(dst)buf.copy(dst,n,0,k);
      buf=buf.subarray(k); n+=k;
    }
    return dst;
  }
  async function frame(skip=false,max=16*1024**2,exact) {
    const n=(await read(4)).readUInt32LE();
    assert(n<=max&&(exact===undefined||n===exact),'Unexpected frame length');
    return read(n,skip);
  }
  const h=JSON.parse(await frame(false,32*1024**2)),bytes=verifyHeader(h,log);
  const archive=descentFrameCount(h.descent,h.bodies)+ancestralRegionFrameCount(h.ancestralRegions,h.bodies,h.motes,h);
  for(let i=0;i<11;i++)await frame(true,bytes,bytes);
  await frame(true,bytes*8);
  for(let i=0;i<h.particles;i+=2048)await frame(true);
  const bodies=new Map(),donors=[],seeds=[];
  for(let i=0;i<h.bodies;i++){
    const b=decodeBody(await frame(),h.state,h.rules),o=b.observation;
    assert(bounded(b.id,h.state.nextSoftBodyId-1)&&!bodies.has(b.id)&&bounded(o.tick,log.tick));
    bodies.set(b.id,{...identify(b),born:o.tick,generation:b.generation,kids:o.offspring,
      released:o.journey?.[0],fertilized:o.journey?.[3],cells:b.massPoints.map(p=>cellKey(b,p))});
  }
  const links=[];
  for(let i=0;i<h.clasps;i+=2048){
    const rows=JSON.parse(await frame());
    assert(Array.isArray(rows)&&rows.length===Math.min(2048,h.clasps-i));
    links.push(...rows);
  }
  assert.deepEqual(links,log.live,'Live grip rows differ');
  for(let i=0;i<h.donors;i++){
    const g=decodeGamete(await frame(),h.rules);
    donors.push({id:g.record.id,plan:recipe(g.genome)});
  }
  for(let i=0;i<2*h.policyTemplates+h.dormantTemplates;i++)await frame(true);
  for(let i=0;i<h.motes;i+=2048){
    const batch=JSON.parse(await frame());
    assert(Array.isArray(batch)&&batch.length===Math.min(2048,h.motes-i));
    for(const m of batch){
      if(m.kind==='seed')seeds.push({...identify(decodeBody(await frame(),h.state,h.rules)),released:m.journey[0]});
      else if(m.template!==undefined){
        assert(m.passesPolicy===true&&bounded(m.template,h.policyTemplates-1));
        await frame(true);
      }
    }
  }
  for(let i=0;i<archive;i++)await frame(true);
  assert((await frame(false,128)).toString()===version&&!buf.length&&(await input.next()).done);
  return {tick:log.tick,mutation:h.controls.mutation,bodies,links,donors,seeds};
}

export const checkpoint=(path,log)=>pipeline(createReadStream(path),createGunzip({chunkSize:256*1024}),
  chunks=>unpack(chunks,log));
