// Read joint activity in a running ecosystem with all contacts, motors,
// currents and energy accounting intact. No stimulus or assay controls.
import {writeFile} from 'node:fs/promises';
import {startChrome} from './webgpu-world.mjs';

async function trace(w,{id,ticks}) {
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  const {inspectFlexion}=await import('./full-sim/js/engine/flexion.mjs');
  if (!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Worker setup failed');
  const rows=[];
  for(let t=0;t<ticks;t++) {
    const b=w.living.get(id);
    if (!b)break;
    rows.push({tick:w.tick,energy:b.creatureEnergy,cells:b.massPoints.length,hinges:inspectFlexion(b)});
    w.step();
    await w.fluid.settled();
  }
  return rows;
}
const [resume,subject,count,file]=process.argv.slice(2);
const id=Number(subject), ticks=Number(count);
if(!file || !Number.isSafeInteger(id)||!Number.isSafeInteger(ticks)||ticks<2||ticks>1800)
  throw Error('Expected world.ngz ID ticks (2–1800) trace.json');
const world=await startChrome({resume},{intervene:trace});
try{
  const rows=await world.intervene({id,ticks});
  if(!rows.length)throw Error('Subject missing from save');
  await writeFile(file,JSON.stringify({id,rows})+'\n');
  await writeFile(file+'.svg',traces(id,rows));
  console.log(id,rows[0].tick,rows.at(-1).tick);
}finally{await world.dispose()}

// Plot the signed pull and measured angle independently. Use the same
// vertical scale for each section. Missing joints leave gaps in the trace.
function traces(id,rows) {
  const sections=[...new Set(rows.flatMap(r=>r.hinges.map(j=>j.section)))].sort((a,b)=>a-b);
  const height=202+sections.length*65, width=1200;
  const out=[`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" rx="16" fill="#0b1624"/>
    <g font-family="system-ui, sans-serif" fill="#ecf3ff">
    <text x="34" y="46" font-size="26" font-weight="700">Organism #${id} in its habitat</text>
    <text x="34" y="78" font-size="17" fill="#a7bbcc">Ticks ${rows[0].tick}–${rows.at(-1).tick}   ·   Each row follows one joint from front to rear.</text>
    <text x="34" y="123" font-size="15" fill="#a7bbcc">Section</text>`];
  const duration=(rows.length-1)/60;
  for (const [field,x,color,name,scale] of [
    ['effort',111,'#72ebce','Muscle pull',1],
    ['bend',665,'#f5c285','Bend from rest',Math.PI/4],
  ]) {
    const label=field==='effort'?'±100%':'±45°';
    const step=Math.max(1,Math.ceil(duration/10));
    const xx=t=>x+490*t/duration;
    out.push(`<text x="${x}" y="123" font-size="19" font-weight="600" fill="${color}">${name}</text>
      <text x="${x+490}" y="123" text-anchor="end" font-size="15" fill="#a7bbcc">${label}</text>`);
    for(let t=0;t<=duration;t+=step) {
      const a=xx(t).toFixed(1);
      out.push(`<path d="M${a},140 V${height-54}" stroke="#1e3446"/>
        <text x="${a}" y="${height-24}" font-size="14" text-anchor="middle" fill="#adbfce">${t}s</text>`);
    }
    for (const [i,section] of sections.entries()) {
      const y=172+i*65;
      if(field==='effort')out.push(`<text x="61" y="${y+6}" font-size="18" text-anchor="middle">${section}</text>`);
      out.push(`<path d="M${x},${y} h490" stroke="#364c5e"/>`);
      let path='',pen='M';
      for (const [i,r] of rows.entries()) {
        const joint=r.hinges.find(f=>f.section===section);
        if(!joint){pen='M';continue}
        const v=Math.max(-1,Math.min(1,joint[field]/scale));
        path+=pen+xx(i/60).toFixed(1)+','+(y-27*v).toFixed(1);
        pen='L';
      }
      out.push(`<path d="${path}" stroke="${color}" stroke-width="2.5" fill="none"/>`);
    }
  }
  return out.join('\n')+'</g></svg>\n';
}
