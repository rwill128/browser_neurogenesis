// Watch ordinary Tidelands births in private Chrome. No intervention,
// age acceleration or changes to the food, movement or mutation settings.
import { parseArgs } from 'node:util';
import { createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { startChrome } from './webgpu-world.mjs';

async function study(w,{until, pair, row, plate, trace, root}) {
  const { sectionOf, depthOf, segmentEdit } = await import('./full-sim/js/engine/segmentPlan.mjs');
  const { tissueName } = await import('./observatory/tissues.mjs');
  if (!w.axialStudy) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Worker setup failed');
    w.axialStudy={compared:0,insertions:0,deletions:0,newAxes:0,newRows:0,firstRow:null,edits:[]};
  }
  const data=w.axialStudy;
  const backbone=b=>b.blueprintPoints.filter(p=>p.segmentSite && !depthOf(p)).sort((a,b)=>sectionOf(a)-sectionOf(b));
  // Count live joints independently of the template. Detached, severed,
  // split and lost cells cannot satisfy a continuous run by their ID alone.
  function inspect(b) {
    const plan=b.blueprintPoints, live=new Map(b.massPoints.filter(p=>!p.detached).map(p=>[p.policyOrigin,p]));
    const sites=new Map(plan.filter(p=>p.segmentSite).map(p=>[p.segmentSite,live.get(p.policyLocus)]));
    const joined=(a,c)=>a&&c&&b.springs.some(s=>(s.p1===a&&s.p2===c)||(s.p2===a&&s.p1===c));
    let run=0, pairs=0, longest=0, paired=0, start=0;
    for(let j=8;j<=192;j+=8) {
      const p=sites.get(j);
      if (!p) {run=pairs=0;continue;}
      if (!joined(p,sites.get(j-8))) run=pairs=0;
      run++;
      if (joined(p,sites.get(j+1)) && joined(p,sites.get(-j-1))) pairs++;
      if (run>longest || (run===longest && pairs>paired)) {
        longest=run; paired=pairs; start=j-8*(run-1);
      }
    }
    if (longest<3) return;
    const front=sites.get(start), rear=sites.get(start+8*(longest-1));
    const dx=rear.pos.x-front.pos.x,dy=rear.pos.y-front.pos.y;
    return {b,front,rear,axis:longest,paired, different:tissueName(front)!==tissueName(rear),
      length:Math.hypot(dx,dy), angle:Math.atan2(dy,dx)};
  }
  const {makeRenderer}=await import('./observatory/renderer.mjs');
  let pose,renderer;
  const width=pair || row ? 706:462, height=pair || row ? 420:294;
  const isolated=Object.assign(Object.create(w),{population:[],rocks:[],ripples:[],drift:{motes:[],particles:[]}});
  function portrait(ctx,x,y,{b,angle}) {
    if (!pose) {
      pose=document.createElement('canvas');
      pose.width=pose.height=Math.ceil(Math.hypot(width,height))+4;
      renderer=makeRenderer(pose);
    }
    const c=Math.cos(angle),s=Math.sin(angle);
    let x1=Infinity,x2=-Infinity,y1=Infinity,y2=-Infinity;
    for(const p of b.massPoints) {
      const u=p.pos.x*c+p.pos.y*s,v=p.pos.y*c-p.pos.x*s,r=p.radius+1;
      x1=Math.min(x1,u-r);x2=Math.max(x2,u+r);y1=Math.min(y1,v-r);y2=Math.max(y2,v+r);
    }
    const u=(x1+x2)/2,v=(y1+y2)/2;
    isolated.population[0]=b;
    renderer.draw(isolated,{x:u*c-v*s,y:u*s+v*c,w:pose.width,h:pose.height,
      z:Math.min((width-42)/(x2-x1),(height-42)/(y2-y1))},0);
    ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();
    ctx.translate(x+width/2,y+height/2);ctx.rotate(-angle);ctx.drawImage(pose,-pose.width/2,-pose.height/2);ctx.restore();
    isolated.population.length=0;
  }
  // In trace mode retain one small birth portrait per relative. Never
  // retain a living body or use its current pose as a newborn portrait.
  const tracing=trace!==undefined;
  function remember(b) {
    if (b.lineageRootId!==root || b.id>trace) return;
    const r=inspect(b);
    if (w.axialTrace.size>=256) throw Error('Trace exceeds 256 portraits.');
    let photo;
    if (r) {
      photo=document.createElement('canvas');
      photo.width=width;photo.height=height;
      portrait(photo.getContext('2d'),0,0,r);
    }
    const note={id:b.id,parent:b.parentBodyId,donor:b.pollenParentId,gen:b.generation,tick:w.tick,
      cells:b.massPoints.length,paired:r?.paired,axis:r?.axis,change:b.observation.change,
      sites:b.blueprintPoints.map(p=>[p.segmentSite,tissueName(p)])};
    w.axialTrace.set(b.id,{note,photo});
  }
  if (tracing && !w.axialTrace) {
    w.axialTrace=new Map();
    for (const b of w.population) remember(b);
  }
  // Require retained axial loci, both terminal cells and an actual
  // change in the numbering of a retained section behind the edit.
  let event;
  while(w.tick<until && !event) {
    const first=w.state.nextSoftBodyId;
    w.step();
    await w.fluid.settled();
    for(let id=first;id<w.state.nextSoftBodyId;id++) {
      const b=w.living.get(id), parent=b&&w.living.get(b.parentBodyId);
      if (tracing && b) remember(b);
      if (!parent || b.pollenParentId!=null || b.generation!==parent.generation+1) continue;
      const a=backbone(parent), c=backbone(b);
      const edit=segmentEdit(parent.blueprintPoints,b.blueprintPoints);
      if (edit?.kind==='axis' && inspect(b)?.axis===c.length) data.newAxes++;
      if (a.length<3 || c.length<3) continue;
      data.compared++;
      if (edit?.kind==='row') {
        data.newRows++;
        const record={tick:w.tick,parent:parent.id,child:b.id,pairs:edit.pairs};
        data.firstRow ??= record;
        if (row && !event && inspect(parent)?.axis===a.length && inspect(b)?.axis===c.length &&
            inspect(b).paired >= inspect(parent).paired + edit.pairs) event=record;
      }
      if (edit?.kind!=='splice') continue;
      const record={tick:w.tick,parent:parent.id,child:b.id,from:a.length,to:c.length,section:edit.section};
      data[a.length<c.length?'insertions':'deletions']++;
      if (data.edits.length<32) data.edits.push(record);
      if (pair && !event && a.length<c.length && inspect(parent)?.axis===a.length && inspect(b)?.axis===c.length)
        event=record;
    }
  }
  const candidates=w.population.map(inspect).filter(Boolean);
  const report={tick:w.tick,population:w.population.length,births:w.births,physics:w.state.instabilityTelemetry.totalPhysicsRemoved,
    segmented:candidates.length,paired:candidates.filter(r=>r.paired>=2).length,
    descendants:candidates.filter(r=>r.b.generation>0).length,
    maxGeneration:Math.max(0,...candidates.map(r=>r.b.generation)),data,event};
  if ((pair || row) && !event || !plate || !candidates.length && !tracing) return {report};
  const line=[];
  if (tracing) {
    let id=trace;
    while (id!=null) {
      const entry=w.axialTrace.get(id);
      if (!entry || entry.note.donor!=null) throw Error('Missing direct parent or mixed ancestry at #'+id);
      line.unshift(entry);
      id=entry.note.parent;
    }
    report.line=line.map(r=>r.note);
  }
  const page=document.createElement('canvas');
  page.width=1460;page.height=event?606:846;
  const ctx=page.getContext('2d');
  const text=(x,y,size,t,c='#c5d9ee',weight=500)=>{
    ctx.font=weight+' '+size+'px system-ui';ctx.fillStyle=c;ctx.fillText(t,x,y);
  };
  ctx.fillStyle='#081321';ctx.fillRect(0,0,page.width,page.height);
  text(24,48,32,tracing?'From #'+root+' to #'+trace+' at birth':event?.pairs?'New paired limbs at birth':event?'A new section at birth':'Bodies along a spine','#eff7ff',650);
  text(880,46,21,'Tidelands    /    '+w.scale+'×    /    Seed '+w.seed+'    /    Tick '+w.tick.toLocaleString('en-US'),'#78ead0');
  if (tracing) {
    text(26,86,20,'Selected generations along one direct line. Each animal is shown at birth, rotated and fitted separately.');
    const stages=line.filter((entry,i)=>entry.photo && (!i || i===line.length-1 ||
      JSON.stringify(entry.note.sites)!==JSON.stringify(line[i-1].note.sites)));
    const chosen=stages.length>6 ? [...stages.slice(0,5),stages.at(-1)] : stages;
    report.examples=chosen.map(r=>r.note.id);
    for (const [i,{note,photo}] of chosen.entries()) {
      const x=20+(width+16)*(i%3),y=110+(height+62)*Math.floor(i/3);
      ctx.drawImage(photo,x,y);
      text(x+5,y+height+32,18,'#'+note.id+'    ·    Gen '+note.gen+'    ·    Tick '+note.tick.toLocaleString('en-US')+'    ·    '+note.cells+' cells');
    }
    return {report,png:page.toDataURL().split(',')[1]};
  }
  text(26,86,20,event?.pairs?
    'The offspring gained '+(event.pairs===1?'one pair':event.pairs+' pairs')+' of limbs. The sections along the spine stayed in the same order.':
    event?'Both animals at the same tick. The new section is number '+event.section+' from the left.':
    'Living poses, rotated and fitted separately. Each count follows consecutive cells joined along the spine.');
  const used=new Set(),families=new Set();
  report.examples=[];
  for (const mode of (event?[event.parent,event.child]:['paired','bare','length','rich','head','tail'])) {
    function score(r) {
      const phenotype=mode==='paired'? r.paired*7 : mode==='bare' ? r.axis-3*r.paired :
        mode==='rich'? r.b.massPoints.length : mode==='head'? 6*Number(r.different)+r.paired :
        mode==='length'? r.length*.5 : r.axis;
      return phenotype+Math.min(6,r.length/9)+Number(r.different)+Number(r.b.generation>0)*2;
    }
    const family=r=>backbone(r.b)[0].policyLocus;
    const row=event ? candidates.find(r=>r.b.id===mode) :
      candidates.filter(r=>!used.has(r.b.id)).sort((a,b)=>
        Number(families.has(family(a)))-Number(families.has(family(b))) || score(b)-score(a))[0];
    if (!row) break;
    const {b,angle,axis,paired,front,rear}=row;
    const index=used.size, n=event?2:3;
    const x=20+(width+16)*(index%n), y=110+(height+62)*Math.floor(index/n);
    used.add(b.id);families.add(family(row));
    portrait(ctx,x,y,row);
    text(x+5,y+height+32,event?23:18,(event?(index?'Offspring   ':'Parent   '):'')+'#'+b.id+'    ·    Gen '+b.generation+'    ·    '+axis+' sections    ·    '+b.massPoints.length+' cells');
    report.examples.push({id:b.id,gen:b.generation,axis,paired,front:tissueName(front),rear:tissueName(rear)});
  }
  return {report,png:page.toDataURL().split(',')[1]};
}

const {values}=parseArgs({options:{out:{type:'string'},seed:{type:'string',default:'1321'},scale:{type:'string',default:'4'},
  trace:{type:'string'},root:{type:'string'},ticks:{type:'string',default:'0,600,2400,6000,12000'},pair:{type:'boolean'},row:{type:'boolean'},save:{type:'boolean'},'no-plate':{type:'boolean'}}});
const ticks=values.ticks.split(',').map(Number);
if (!values.out || ticks.some((t,i)=>!Number.isSafeInteger(t)||t<0||(i&&t<=ticks[i-1]))) throw Error('Specify --out and increasing --ticks');
const trace=values.trace===undefined ? undefined : Number(values.trace), root=Number(values.root);
if (trace!==undefined && (!Number.isSafeInteger(root)||!Number.isSafeInteger(trace)||root>trace||
    ticks.length!==1||values.pair||values.row||values['no-plate'])) throw Error('Use --root and --trace with one --ticks value');
const opts={seed:Number(values.seed),scale:Number(values.scale),controller:'adaptive',rules:186,habitat:'tidelands'};
await mkdir(values.out,{recursive:true});
const world=await startChrome(opts,{intervene:study});
const samples=[];
try {
  for(const until of ticks) {
    const {report,png}=await world.intervene({until,trace,root,pair:values.pair,row:values.row,plate:!values['no-plate']});
    samples.push(report);
    const file=join(values.out,'segments-'+report.tick);
    if (png) await writeFile(file+'.png',Buffer.from(png,'base64'));
    if (values.save) await pipeline(world.stream(true),createWriteStream(file+'.ngz',{flags:'wx'}));
    await writeFile(join(values.out,'census.json'),JSON.stringify({...opts,samples},null,2)+'\n');
    console.log(report.tick,report.population,report.segmented,report.paired,report.descendants,report.data.insertions,report.data.deletions,report.data.newAxes,report.data.newRows);
    if (report.event) break;
  }
} finally {await world.dispose();}
