// Recreate the Field guide sequence from the same observation and replay
// files as docs/SURFACE-CHEMISTRY.md. Keep raw inputs outside the app.
import {startChrome} from './webgpu-world.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const [resume,trialDir,dest]=process.argv.slice(2);
if(!resume || !trialDir || !dest)throw Error('Expected before.ngz, grip-function results, and an output directory');
const read=async mode=>JSON.parse(await readFile(join(trialDir,mode+'.json'),'utf8'));
const normal=await read('normal'), inert=await read('inert-all');
const count=42,start=13288;
const sites=[normal.measure.cleaner,normal.measure.target];
assert.deepEqual(sites.map(s=>s.id),[1650,1254]);
assert.deepEqual([inert.measure.cleaner,inert.measure.target],sites);
assert.equal(inert.measure.inert.count,269);
const host=await startChrome({resume},{intervene:film});
async function film(w,{sites,count,start}) {
  const {makeRenderer}=await import('./observatory/renderer.mjs');
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(w.tick!==start-1 || w.seed!==1329 || !await enableParallelFlow(w) || !await enableParallelDrift(w,2))
    throw Error('Use the original 1329 archive on WebGPU');
  const [a,b]=sites.map(s=>w.living.get(s.id));
  const [p,q]=sites.map(s=>w.living.get(s.id).massPoints[s.slot]);
  const width=600,height=272,z=16;
  const canvas=document.createElement('canvas'),sheet=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  sheet.width=width*6;sheet.height=height*7;
  const render=makeRenderer(canvas),ctx=sheet.getContext('2d',{alpha:false});
  const frames=[];
  for(let i=0;i<count;i++){
    w.step();
    await w.fluid.settled();
    const link=w.state.claspPass.links.find(e=>e.a===a && e.b===b && e.p===p && e.q===q);
    if(!link || !w.fluid.solver || q.detached || p.detached)throw Error('Missing the recorded grip');
    const x=(p.pos.x+q.pos.x)/2,y=(p.pos.y+q.pos.y)/2;
    const site=c=>[(c.pos.x-x)*z+width/2,(c.pos.y-y)*z+height/2,c.radius*z];
    const [px,py,pr]=site(p),[qx,qy,qr]=site(q);
    render.draw(w,{x,y,w:width,h:height,z},0);
    ctx.drawImage(canvas,i%6*width,Math.floor(i/6)*height);
    frames.push({tick:w.tick,energy:b.creatureEnergy,dye:q.dyeLoad,flow:link.row.flow,removed:link.row.scrubB,
      sites:[px,py,pr,qx,qy,qr]});
  }
  return {sheet:sheet.toDataURL('image/webp',.82),frames};
}
try{
  const {sheet,frames}=await host.intervene({sites,count,start});
  assert.ok(sheet.startsWith('data:image/webp;base64,'));
  let food=0,cost=0,control=0,paid=0;
  const rows=frames.map((f,i)=>{
    const a=normal.measure.frames[i],b=inert.measure.frames[i];
    const l=normal.measure.links[i],r=inert.measure.links[i];
    assert.deepEqual([a.tick,b.tick,l.tick,r.tick],[f.tick,f.tick,f.tick,f.tick]);
    assert.deepEqual([a.energyEnd,a.end.dyeLoad,l.row.flow,l.row.scrubB],[f.energy,f.dye,f.flow,f.removed]);
    assert.ok(!l.inert && r.inert);
    const area=sites[1].radius**2;
    cost+=2*area*l.row.scrubB;
    paid+=2*area*r.row.scrubB;
    assert.equal(cost,paid);
    food+=a.work.looseCredited??0;
    control+=b.work.looseCredited??0;
    assert.equal(control,0);
    return [f.tick,...f.sites.map(v=>+v.toFixed(2)),a.end.dyeLoad,a.end.feedingActivity,food,
      b.end.dyeLoad,b.end.feedingActivity,control,cost,l.row.backward,a.energyEnd,b.energyEnd]
      .map(v=>+v.toFixed(6));
  });
  console.log(rows[0],rows[8],rows.at(-1));
  await writeFile(join(dest,'washing.webp'),Buffer.from(sheet.split(',')[1],'base64'),{flag:'wx'});
  await writeFile(join(dest,'washing.mjs'),'// Recorded by scripts/wash-guide.mjs. One row per tick of Archipelago 1329.\n'+
    '// tick, chloroplast x/y/r, mouth x/y/r, dye/activity/food with and without removal,\n'+
    '// cleaning cost, reverse pore transfer, parent reserves with and without removal.\n'+
    'export const sequence = [\n'+rows.map(r=>'  '+JSON.stringify(r)+',').join('\n')+'\n];\n',{flag:'wx'});
}finally{await host.dispose()}
