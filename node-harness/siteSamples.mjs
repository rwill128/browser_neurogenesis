// Extract living growth plans and donor germlines without resuming a solver.
// Frame order follows checkpoints.mjs and scripts/response/checkpoint.mjs.
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {createGunzip} from 'node:zlib';
import {dimensions, populationLimit, dispersalLimit} from '../sim-server/public/observatory/dimensions.mjs';
import {decodeBody, decodeGamete} from '../sim-server/public/observatory/specimens.mjs';
import {descentFrameCount} from '../sim-server/public/observatory/descent.mjs';
import {ancestralRegionFrameCount} from '../sim-server/public/observatory/ancestralRegions.mjs';
import {validSource} from '../sim-server/public/observatory/alleleSource.mjs';
import {tissueName} from '../sim-server/public/observatory/tissues.mjs';

function genome(b) {
  const g=b.growthGenome;
  const ages=[g.growthChancePerTick,...g.growthStages.map(s=>[s.startAgeTicks,s.endAgeTicks,s.profile.growthChancePerTick])];
  const sites=g.growthProgram.filter(op=>op.op==='GROW').map(op=>{
    const {chanceScale=1,...rest}=op;
    assert(Number.isFinite(chanceScale)&&chanceScale>=.1&&chanceScale<=4);
    return {id:op.site?.id??null,copied:op.site?.copiedFrom??null,rate:chanceScale,
      ...(op.site?.mount && {mount:{...op.site.mount}}),rest:JSON.stringify(rest)};
  });
  return {ages,sites};
}

export function shape(body,sites) {
  const pts=body.massPoints,degree=new Map(pts.map(p=>[p,0]));
  let span=0,edges=0,x=0,y=0;
  for(const s of body.springs)if(!s.detached && degree.has(s.p1)&&degree.has(s.p2)){
    degree.set(s.p1,degree.get(s.p1)+1); degree.set(s.p2,degree.get(s.p2)+1);
    edges++;
  }
  const work=sites.map(({id})=>({paid:body.growthProgramState?.siteUses?.get(id)??0,roles:[],growing:0}));
  for(let i=0;i<pts.length;i++){
    const p=pts[i];
    x+=p.pos.x;y+=p.pos.y;
    for(let j=0;j<=i;j++){
      const q=pts[j];
      span=Math.max(span,p.radius+q.radius+Math.hypot(p.pos.x-q.pos.x,p.pos.y-q.pos.y));
    }
    // A nested support may name a different site. Count only an outer,
    // paid material address. The active bud still has an unfinished rod.
    const m=/^dev\/(site-\d+-\d+)\/(\d+)\/\d+\/[01]\/(?:tip|brace)\//.exec(p.policyOrigin);
    if(!m||p.detached)continue;
    const row=work[sites.findIndex(s=>s.id===m[1])];
    if(row && Number(m[2])<row.paid){
      if(p===body.maturation?.active?.point)row.growing++;
      else row.roles.push(tissueName(p));
    }
  }
  return {work,n:pts.length,edges,span,x:x/pts.length,y:y/pts.length,
    tips:pts.filter(p=>degree.get(p)===1).length,junctions:pts.filter(p=>degree.get(p)>=3).length};
}
function specimen(b,h) {
  const o=b.observation, j=o.journey, g=genome(b);
  assert(validSource(b,h.rules));
  assert(o.parent===b.parentBodyId&&o.donor===(b.pollenParentId??null)&&o.tick<=h.world.tick);
  return {id:b.id,parent:o.parent,donor:o.donor,frame:b.alleleSource?.frame??null,
    born:o.tick,release:j?.[0]??null,conceived:j?.[3]??o.tick,gen:b.generation,...g,
    view:{age:b.absoluteAgeTicks,offspring:o.offspring,region:o.regionId,frameSize:b.blueprintPoints.length,
      attempts:b.growthProgramState?.opCounts?.GROW??0,
      rollFloor:b.growthSuppressedByChanceRoll+b.growthSuppressedByPlacement+b.growthSuppressedByNoCapacity+b.growthEventsCompleted,
      ...shape(b,g.sites)}};
}

const bounded=(x,max)=> Number.isSafeInteger(x)&&x>=0&&x<=max;
async function unpack(chunks,inspect,inspectDonor) {
  const input=chunks[Symbol.asyncIterator]();
  let buf=Buffer.alloc(0);
  async function read(n,skip=false) {
    const out=skip?null:Buffer.allocUnsafe(n);
    for(let i=0;i<n;){
      if(!buf.length){
        const block=await input.next();
        assert(!block.done,'Truncated archive');
        buf=block.value;
      }
      const k=Math.min(n-i,buf.length);
      if(out)buf.copy(out,i,0,k);
      buf=buf.subarray(k);i+=k;
    }
    return out;
  }
  async function frame(skip=false,max=16*1024**2,exact) {
    const n=(await read(4)).readUInt32LE();
    assert(n<=max&&(exact===undefined||n===exact),'Unexpected frame length');
    return read(n,skip);
  }
  const h=JSON.parse(await frame(false,32*1024**2));
  const {seed,scale,rules,habitat,controller,world:{tick,births,deaths},controls:{mutation}}=h;
  assert(h.version==='Neurogenesis/adaptive-1'&&controller==='adaptive'&&[162,163,164,165,166,167,168].includes(rules)&&
    ['WebGPU','CPU'].includes(h.backend)&&h.state.simulationStep===tick);
  const {founders,area,fieldSize}=dimensions(scale,rules,habitat),bytes=fieldSize**2*4;
  assert(h.bodies===founders+births-deaths&&bounded(h.bodies,populationLimit(area,rules))&&
    bounded(h.particles,1200*area)&&bounded(h.motes,dispersalLimit(area,rules))&&
    bounded(h.donors,h.bodies+h.motes)&&bounded(h.clasps,24*h.bodies)&&h.policyTemplates===0);
  const archive=descentFrameCount(h.descent,h.bodies)+ancestralRegionFrameCount(h.ancestralRegions,h.bodies,h.motes,h);
  for(let i=0;i<(h.backend==='WebGPU'?11:16);i++)await frame(true,bytes,bytes);
  await frame(true,bytes*8);
  for(let i=0;i<h.particles;i+=2048)await frame(true);
  const bodies=[],donors=[];
  for(let i=0;i<h.bodies;i++){
    const b=decodeBody(await frame(),h.state,rules);
    const row=specimen(b,h);
    inspect?.(b,row);
    bodies.push(row);
  }
  for(let i=0;i<h.clasps;i+=2048)await frame(true);
  for(let i=0;i<h.donors;i++){
    const g=decodeGamete(await frame(),rules);
    const row={id:g.record.id,...genome(g.genome)};
    inspectDonor?.(g.genome,row);
    donors.push(row);
  }
  for(let i=0;i<h.motes;i+=2048){
    const batch=JSON.parse(await frame());
    assert(batch.length===Math.min(2048,h.motes-i));
    for(const m of batch)if(m.kind==='seed')await frame(true);
  }
  for(let i=0;i<archive;i++)await frame(true);
  assert((await frame(false,128)).toString()===h.version&&!buf.length&&(await input.next()).done);
  return {seed,scale,rules,habitat,controller,mutation,tick,births,deaths,bodies,donors};
}

export const sampleStream=(source,inspect,inspectDonor)=>pipeline(source,createGunzip({chunkSize:256*1024}),
  chunks=>unpack(chunks,inspect,inspectDonor));
export const readSample=(file,inspect,inspectDonor)=>sampleStream(createReadStream(file),inspect,inspectDonor);
