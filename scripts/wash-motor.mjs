// Restore the tick immediately before a wash. Cell numbers are one-based
// in that pose only. The replay follows the physical points through loss,
// growth and reordering. Only the measurements leave the browser.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSample } from '../node-harness/siteSamples.mjs';
import { tissueName } from '../sim-server/public/observatory/tissues.mjs';
import { replayWorld } from './grip-exposure.mjs';
import { verifyIntervention, washPrices, washSite } from './replay-wash-site.mjs';

export function measurePush(r) {
  const target = r.sites[1];
  assert(['Jet','Swimmer'].includes(target.role));
  let ticks = 0, pushes = 0, impulse = 0, first = null, x = 0, y = 0;
  for (const frame of r.frames) {
    if (frame.tick === r.from) continue;
    if (!frame.target?.cell) break;
    const m = frame.target.motor;
    assert(m && Number.isFinite(m.x) && Number.isFinite(m.y), 'Missing motor sample');
    ticks++;
    const size = Math.hypot(m.x,m.y);
    if (size > 0) {
      first ??= {tick:frame.tick,...m,impulse:size};
      pushes++;
      impulse += size;
      x += m.x;
      y += m.y;
    }
  }
  const payments = r.grips.filter(g=>g.attempt!==undefined && g.cost>0);
  return {mode:r.mode,through:r.to,blocked:r.blocked,ticks,pushes,first,impulse,x,y,
    payments:payments.length,cost:payments.reduce((total,g)=>total+g.cost,0)};
}

async function main([file,a,i,b,j,n,directory,...extra]) {
  const [actor,fromCell,partner,toCell,ticks] = [a,i,b,j,n].map(Number);
  if (!directory || extra.length || ![actor,fromCell,partner,toCell,ticks].every(Number.isSafeInteger) ||
      actor===partner || Math.min(actor,partner)<0 || Math.min(fromCell,toCell,ticks)<1)
    throw Error('BEFORE.ngz CLEANER CELL TARGET MOTOR TICKS FRESH_DIR');
  let cleaner, target;
  function site(body,index) {
    const point = body.massPoints[index-1];
    assert(point?.policyOrigin,'Expected a living cell with a material address');
    return {id:body.id,role:tissueName(point),origin:point.policyOrigin};
  }
  const {seed,scale,rules,tick} = await readSample(file,body=>{
    if (body.id===actor) cleaner=site(body,fromCell);
    if (body.id===partner) target=site(body,toCell);
  });
  assert(cleaner && ['Jet','Swimmer'].includes(target?.role) && [165,166].includes(rules),
    'Expected a cleaner and motor from an adaptive R165 or R166 world');
  await mkdir(directory);
  const options = {seed,scale,cleaner,target,from:tick,to:tick+ticks};
  const summary = {rules,...options,arms:[]};
  let natural;
  for (const mode of ['natural','priced','inert','skip']) {
    const prices = mode==='priced' ? washPrices(natural) : undefined;
    const r = await replayWorld(file,washSite,{...options,mode,prices});
    if (mode==='natural') natural=r;
    else verifyIntervention(natural,r);
    const m=measurePush(r);
    summary.arms.push(m);
    await writeFile(join(directory,mode+'.json'),JSON.stringify(r),{flag:'wx'});
    console.log(mode,m.ticks,m.cost,m.first?.tick,m.first?.impulse,m.impulse);
  }
  await writeFile(join(directory,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
