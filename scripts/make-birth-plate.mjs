// node scripts/make-birth-plate.mjs --capture tick-6000.ngz source.json.gz
// node scripts/make-birth-plate.mjs source.json.gz WORLD_DIR 9000 BIRTH_DIR OUTPUT.json
// One ordinary trajectory. The payment controls support only the birth tick.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {birthReport} from '../node-harness/gripBirth.mjs';
import {checkTransfers,digest,readHistory} from '../node-harness/claspHistory.mjs';
import {checkPaidTicks} from './grip-cohort.mjs';
import {replayWorld} from './grip-exposure.mjs';
import {birthTick,firstBirthFrame as first,lastBirthFrame as last,decodeBirthPlate} from '../sim-server/public/observatory/birthPlate.mjs';

export async function capture(w,{ids,first,last}){
  const [parent]=ids;
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  const {isThorn}=await import('./full-sim/js/classes/weaponGenes.mjs');
  const {gripBalance}=await import('./full-sim/js/engine/gripBalance.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  const from=w.tick,grid=w.state.spatialGrid;
  if(w.rules!==168 || w.controller!=='adaptive' || w.seed!==1341 || w.scale!==24 || from>=first ||
     grid.omitClasp || grid.omitExchange || grid.omitCleaning)throw Error('Expected untreated R168 24× adaptive 1341 fork');
  const material=new Map(),rows=[],births=[],undo=[];
  function identity(p){
    if(!material.has(p))material.set(p,material.size);
    return material.get(p);
  }
  function body(b){
    if(!b)return null;
    const slots=new Map(b.massPoints.map((u,i)=>[u,i]));
    return {id:b.id,born:b.observation.tick,parent:b.parentBodyId,generation:b.generation,
      energy:b.creatureEnergy,capacity:b.currentMaxEnergy,held:b.provisions?.held??0,
      cells:b.massPoints.map(p=>({site:identity(p),origin:p.policyOrigin,role:isThorn(p)?10:p.nodeType,
        radius:p.radius,x:p.pos.x,y:p.pos.y,local:p.localReserve,gripped:!!p.reefContact?.gripped})),
      springs:b.springs.filter(e=>!e.detached).map(e=>[slots.get(e.p1),slots.get(e.p2)])};
  }
  function wrap(obj,key,observe){
    const old=obj[key],d=Object.getOwnPropertyDescriptor(obj,key);
    Object.defineProperty(obj,key,{configurable:true,value:function(...args){
      return observe(()=>old?.apply(this,args),...args);
    }});
    undo.push(()=>d?Object.defineProperty(obj,key,d):delete obj[key]);
  }
  let receipts=[];
  try{
    wrap(grid,'observeClasp',(run,row,a,p,b,q)=>{
      if(w.tick>=first&&(ids.includes(a.id)||ids.includes(b.id))){
        receipts.push({row:{...row},balance:structuredClone(gripBalance(row,w.tick)),
          siteA:identity(p),siteB:identity(q),slotA:a.massPoints.indexOf(p),slotB:b.massPoints.indexOf(q),
          pa:p.poreBias,pb:q.poreBias,energyA:a.creatureEnergy,energyB:b.creatureEnergy});
      }
      return run();
    });
    while(w.tick<last){
      if(w.tick===first-1){
        const b=w.living.get(parent);
        if(!b)throw Error('Missing parent');
        wrap(b,'reproduce',run=>{
          const before=b.creatureEnergy,held=b.provisions?.held??0;
          const result=run();
          if(result?.length){
            births.push({tick:w.tick,before,after:b.creatureEnergy,held,remaining:b.provisions?.held??0,
              grants:result.map(c=>c.creatureEnergy),positions:result.map(c=>c.massPoints.map(p=>[p.pos.x,p.pos.y]))});
          }
          return result;
        });
      }
      receipts=[];
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
      if(w.tick>=first)rows.push({tick:w.tick,bodies:ids.map(id=>body(w.living.get(id))),receipts});
    }
    return {from,first,last,seed:w.seed,rules:w.rules,scale:w.scale,ids,births,rows};
  }finally{for(const reset of undo.reverse())reset()}
}

export const read=async file=>JSON.parse(gunzipSync(await readFile(file)));
export async function witness(r,dir,end){
  const name=join(dir,'tick-'+end);
  const {blocks}=await readHistory(join(dir,'history.log'),name+'.ngz',name+'.history.json');
  const b=blocks.find(b=>b.tick>=r.last);
  assert.deepEqual([b.seed,b.scale,b.rules],[r.seed,r.scale,r.rules]);
  const bytes=gunzipSync(await readFile(join(dir,'transfers-'+b.tick+'.json.gz')));
  if(b.transferDigest)assert.deepEqual(await digest([bytes]),b.transferDigest);
  const t=JSON.parse(bytes);
  checkTransfers(b,t);checkPaidTicks(b,t);
  assert.ok(t.from<r.first);
  const hit=([k,a,,c])=>k>=r.first&&k<=r.last&&(r.ids.includes(a)||r.ids.includes(c));
  assert.deepEqual(t.payments.filter(hit),[]);
  const flow=r.rows.flatMap(f=>f.receipts.filter(g=>g.row.flow)
    .map(({row:z})=>[f.tick,z.a,z.i,z.b,z.j,z.flow]));
  assert.deepEqual(flow,t.flows.filter(hit));
  const child=b.roster.find(c=>c.id===r.ids[3]);
  assert.ok(child.donor===null&&child.fertilized===null&&child.release===null&&
    child.parent===r.ids[0]&&child.born===r.births[0].tick);
}
export async function controls(r,dir){
  const trials={};
  for(const key of ['actual','repeat','half','late','lateGrant','lateOverhead','skip'])
    trials[key]=JSON.parse(await readFile(join(dir,key+'.json'),'utf8'));
  const a=trials.actual,summary=birthReport(trials),row=r.rows[a.tick-r.first];
  assert.deepEqual([r.seed,r.rules,r.scale,r.ids[0],r.ids[1],r.ids[3]],
    [a.seed,a.rules,a.scale,a.parent,a.partner,summary.children[0]]);
  assert.deepEqual(a.child.length,1);
  const [m]=r.births;
  assert.equal(m.before,a.preBirth.energy);
  assert.equal(m.after,a.afterBirth.energy);
  assert.equal(m.held,a.preBirth.provisions);
  assert.equal(m.remaining,a.afterBirth.provisions);
  assert.deepEqual(m.grants,[a.draw.grant]);
  assert.deepEqual(m.positions,[row.bodies[3].cells.map(c=>[c.x,c.y])]);
  assert.deepEqual(a.rows,[row.receipts.find(({row:z})=>z.b===a.parent && z.a===a.partner).row]);
  assert.deepEqual(a.external,row.receipts.filter(({row:z})=>z.a!==a.partner||z.b!==a.parent).map(e=>e.row));
  const child=row.bodies[3];
  for(const k of ['x','y'])assert.equal(child.cells.reduce((sum,u)=>sum+u[k],0)/child.cells.length,a.child[0][k]);
  assert.deepEqual([row.bodies[0].energy,row.bodies[1].energy,child.energy],
    [a.paid[0].energy,a.paid[1].energy,a.child[0].energy]);
  for(const key of ['half','late','lateGrant','lateOverhead']){
    assert.deepEqual(trials[key].external,a.external);
    assert.equal(trials[key].preExchange[0].base,a.preExchange[0].base);
    assert.equal(summary.gates[key].length,1);
  }
  return summary;
}

const coords=f=>f.bodies.flatMap(b=>b?.cells??[]);
const same=assert.deepEqual;
export function encodeBirth(r,summary){
  const {ids,seed,scale,rules}=r;
  same([seed,scale,rules,ids,r.first,r.last,r.rows.length],[1341,24,168,[6965,9124,9037,10673],first,last,72]);
  const center=r.rows[birthTick-first], child=center.bodies[3];
  same([r.births.length,r.births[0].tick,child.id,child.parent,child.born],[1,birthTick,10673,6965,birthTick]);
  const offsets=[0,13,20,27];
  const cells=center.bodies.flatMap((b,i)=>b.cells.map(({role,radius},slot)=>({role,radius,body:b.id,slot})));
  const links=center.bodies.flatMap((b,i)=>b.springs.map(([a,c])=>[a+offsets[i],c+offsets[i]]));
  const sites=coords(center).map(p=>p.site);
  assert.equal(new Set(sites).size,33);
  same(center.bodies.map(b=>b.cells.length),[13,7,7,6]);
  const track=Buffer.alloc(4*(30*27+42*33));
  const events=[],washes=[];
  let k=0;
  for(const [i,f] of r.rows.entries()){
    const born=f.tick>=birthTick;
    same(f.tick,first+i);
    same(f.bodies.map(b=>b?.id??null),born?ids:[...ids.slice(0,3),null]);
    for(const [j,b] of f.bodies.entries())if(b){
      const original=center.bodies[j];
      same(b.springs,original.springs);
      same(b.cells.length,original.cells.length);
      same(b.capacity,100*b.cells.length);
      for(const [n,p] of b.cells.entries()){
        const ref=original.cells[n];
        same([p.site,p.origin,p.role,p.radius,p.gripped],[ref.site,ref.origin,ref.role,ref.radius,false]);
        assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
        track.writeUInt16LE(Math.round((p.x-9560)*1024),k);
        track.writeUInt16LE(Math.round((p.y-9904)*1024),k+2);
        k+=4;
      }
    }
    // In this recording the two other attached cells on #6965 remain
    // linked to neighbors outside the view. Neither trades nor washes.
    const receipts=f.receipts;
    same(receipts.map(({row:z})=>[z.a,z.i,z.b,z.j]),
      [[6965,4,6568,6],[9124,4,9037,0],[9124,0,6965,10],[8737,7,6965,9]]);
    for(const [j,{row:z,balance:g}] of receipts.entries()){
      same(g.tick,f.tick);
      if(j===0||j===3)same(z.flow,0);
      if(z.scrubA||z.scrubB||g.paidA||g.paidB)washes.push([i,j,z.scrubB,z.scrubA,g.paidA,g.paidB]);
    }
    function entry(j,a,b,age){
      const {row:z,balance:g,siteA,siteB,pa,pb}=receipts[j];
      same([siteA,siteB,z.age],[sites[a],sites[b],age+i]);
      const sign=Math.sign(g.a-g.b);
      const gate=(1+Math.min(0,sign*pa))*(1-Math.max(0,sign*pb));
      same(g.restriction,1-gate);
      same(z.flow,z.conductance*(g.a-g.b)/(1/100+1/100));
      return [z.flow,g.a,g.b,gate];
    }
    events.push([f.bodies.filter(Boolean).map(b=>b.energy),entry(2,13,10,719),entry(1,17,20,926)]);
  }
  same(k,track.length);same(washes,[]);
  same([summary.tick,summary.positiveFrom,summary.children],[birthTick,6965,[10673]]);
  const {before,after,held,remaining}=r.births[0];
  const {grant,overhead}=summary, total=before-after;
  const arms={};
  for(const [mode,paid] of Object.entries({actual:total,late:0,half:total/2,lateGrant:overhead,lateOverhead:grant})){
    const [g]=summary.gates[mode];
    arms[mode]={paid,flow:-summary.flows[mode][0],fromFill:g.partner,toFill:g.parent,gate:g.factor};
  }
  const payment={grant,overhead,total,before,after,provisions:held-remaining,arms};
  const out={first,last,birth:birthTick,ids,seed,scale,rules,cells,links,track:track.toString('base64'),events,washes,payment};
  const plate=decodeBirthPlate(out);
  for(const [i,f] of plate.frames.entries()){
    coords(r.rows[i]).forEach(({x,y},j)=>{
      assert.ok(Math.abs(f.xy[j][0]-x)<=1/2048&&Math.abs(f.xy[j][1]-y)<=1/2048);
    });
  }
  return out;
}

export async function makeBirthPlate(file,world,end,dir){
  const r=await read(file);
  await witness(r,world,end);
  return encodeBirth(r,await controls(r,dir));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  if(args.length===3&&args[0]==='--capture'){
    const r=await replayWorld(args[1],capture,{ids:[6965,9124,9037,10673],first,last});
    await writeFile(args[2],gzipSync(JSON.stringify(r)),{flag:'wx'});
    console.log(r.seed,r.from,r.first,r.last,r.rows.length,r.births.map(b=>b.tick));
  }else{
    if(args.length!==5)throw Error('Expected SOURCE.json.gz WORLD_DIR THROUGH_TICK BIRTH_DIR OUTPUT.json');
    const [file,world,end,dir,output]=args;
    const data=await makeBirthPlate(file,world,Number(end),dir);
    const json=JSON.stringify(data)+'\n';
    console.log(Buffer.byteLength(json),'bytes');
    await writeFile(output,json,{flag:'wx'});
  }
}
