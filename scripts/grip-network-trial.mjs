// node scripts/grip-network-trial.mjs WORLD FROM THROUGH TICKS A B C MOTOR FRESH_DIR
// node scripts/grip-network-trial.mjs --report WORLD THROUGH MOTOR DIR
// Choose a continuation boundary, the next witnessed save, up to one
// 600-tick block, three IDs and a one-based motor on the last animal.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {NodeType} from '../sim-server/public/full-sim/js/classes/constants.js';
import {readHistory,checkTransfers,digest} from '../node-harness/claspHistory.mjs';
import {gripNetworkTrial} from '../node-harness/gripNetworkTrial.mjs';
import {checkPaidTicks} from './grip-cohort.mjs';
import {replayWorld} from './grip-exposure.mjs';

const same=assert.deepEqual;
const touches=(ids,a,b)=>ids.includes(a)||ids.includes(b);
const numbers=a=>a.every(x=>Number.isSafeInteger(x)&&x>=0);
export function treatments(trace,ids){
  assert(ids.length===3&&numbers(ids)&&new Set(ids).size===3);
  // Choose the largest transfer outside the trio on the first measured
  // tick. Other indirect interactions with that pair are still possible.
  let other;
  for(const row of trace.flows){
    if(row[0]!==trace.from+1)break;
    if(!touches(ids,row[1],row[3])&&(!other||Math.abs(row[5])>Math.abs(other[5])))other=row;
  }
  assert(other,'Missing independent opening transfer');
  const up=ids.slice(0,2),down=ids.slice(1);
  return {open:[],up:[up],down:[down],other:[[other[1],other[3]].sort((a,b)=>a-b)],dry:[up],both:[up,down]};
}

// Each row retains its initiating orientation. ScrubA is the amount washed
// OFF A, so B is the payer. Compare the ordered sites, including repeated
// washes on different cells of the same body.
function events(r){
  const flows=[],washes=[];
  for(const {tick,links} of r.frames)for(const {a,i,b,j,flow,scrubA,scrubB} of links){
    if(flow)flows.push([tick,a,i,b,j,flow]);
    if(scrubA)washes.push([tick,b,j,a,i,scrubA]);
    if(scrubB)washes.push([tick,a,i,b,j,scrubB]);
  }
  return {flows,washes};
}

// Use object identity inside each arm. A new particle in an altered
// world cannot be matched by first-seen sequence number or position.
export function sharedMeals(r) {
  const groups=new Map(),sums=r.ids.map(()=>0);
  for(const b of r.bites){
    assert(numbers([b.particle,b.tick,b.key,b.age])&&b.tick>r.from&&b.tick<=r.to);
    same(r.sites[b.site].id,b.id);
    const i=r.ids.indexOf(b.id);
    assert(i>=0&&b.gain>0&&b.power>0&&b.power<=1&&b.before>0&&b.after>=0&&b.after<b.before);
    assert(b.gain<=b.before-b.after+1e-8,'Meal exceeded available stock');
    if(!groups.has(b.particle))groups.set(b.particle,{key:b.key,opening:b.opening,
      remains:b.remains,first:b.tick,start:b.before,portions:r.ids.map(()=>0),bites:0,sequence:[]});
    const g=groups.get(b.particle);
    same([g.key,g.opening,g.remains],[b.key,b.opening,b.remains]);
    if(g.bites)assert(g.last<=b.tick&&g.end>=b.before);
    g.last=b.tick;g.bites++;g.end=b.after;g.portions[i]+=b.gain;sums[i]+=b.gain;
    if(g.sequence.at(-1)?.site!==b.site)g.sequence.push({site:b.site,id:b.id,tick:b.tick});
  }
  return {sums,particles:groups.size,shared:[...groups.values()].filter(g=>g.portions.filter(n=>n>0).length>1)};
}

// Multiple embryos from the same parents can be provisioned in one
// tick. Group only by the observed seed object within each arm.
export function seedShares(r){
  const groups=new Map(),sums=r.ids.map(()=>0);
  for(const item of r.seedMeals){
    const {tick,id,site,seed,opening,parent,donor,release,formed,coat,match,power,gain,after}=item;
    assert(numbers([tick,site,seed])&&tick>r.from&&tick<=r.to);
    const i=r.ids.indexOf(id);
    assert(i>=0&&Number.isFinite(gain)&&gain>0&&Number.isFinite(after)&&after>=0&&match>0&&power>0);
    same(r.sites[site].id,id);
    const origin={opening,parent,donor,release,formed,coat};
    if(!groups.has(seed))groups.set(seed,{origin,first:tick,start:gain+after,
      portions:r.ids.map(()=>0),sequence:[],bites:0});
    const g=groups.get(seed);
    same(g.origin,origin);
    if(g.bites)assert(g.last<=tick&&g.end>0&&g.end+1e-8>=gain+after);
    g.last=tick;g.bites++;g.end=after;g.portions[i]+=gain;sums[i]+=gain;
    if(g.sequence.at(-1)?.site!==site)g.sequence.push({site,id,tick,power,match});
  }
  const meals=[...groups.values()];
  return {sums,count:meals.length,shared:meals.filter(g=>g.portions.filter(n=>n>0).length>1).length,meals};
}

export function networkReport(runs,trace,motor){
  const {open}=runs,{from,to,ids}=open,[a,b,c]=ids;
  assert(numbers([motor,from,to])&&motor>0&&from===trace.from&&to>from&&to<=trace.to);
  const hit=([t,u,,v])=>t<=to&&touches(ids,u,v);
  const payments=trace.payments.filter(hit);
  same(events(open),{flows:trace.flows.filter(hit),washes:payments.map(([t,u,i,v,j,,n])=>[t,u,i,v,j,n])});
  const target=open.start[2].cells[motor-1].site,part=open.sites[target];
  same([part.id,part.slot,part.first],[c,motor-1,from]);
  assert([NodeType.SWIMMER,NodeType.JET].includes(part.type),'Choose an opening swimmer or jet.');
  const controls=treatments(trace,ids);
  const arms={};
  let reference;
  for(const [name,quiet] of Object.entries(controls)){
    const r=runs[name];
    for(const k of ['seed','rules','scale','from','to','ids','start'])same(r[k],open[k],name+' changed '+k);
    same(r.sites[target],part);
    same(r.quiet,quiet);
    same(r.stopWash,name==='dry');
    same(r.affected.length,quiet.length);
    assert(numbers(r.affected)&&r.affected.every(n=>n>0),'Unused intervention');
    same(r.frames.length,to-from);
    const series=r.frames.map(({tick,animals,links,work},i)=>{
      same(tick,from+i+1);
      const body=animals[2];
      if(body)same(body.id,c);
      const p=body?.cells.find(cell=>cell.site===target);
      const point={alive:Number(!!body),present:Number(!!p),power:p?.power??null,reserve:p?.reserve??null,
        x:body?.x??null,y:body?.y??null,up:0,down:0,upBack:0,downBack:0,strokes:0,impulse:0};
      for(const row of links){
        const flow=(x,y)=>row.a===x&&row.b===y?row.flow:row.b===x&&row.a===y?-row.flow:0;
        for(const [x,y] of quiet)if((row.a===x&&row.b===y)||(row.b===x&&row.a===y)){
          if(r.stopWash)same([row.scrubA,row.scrubB],[0,0]);
          else assert(row.flow===0);
        }
        for(const [k,n] of [['up',flow(a,b)],['down',flow(b,c)]])point[n>=0?k:k+'Back']+=Math.abs(n);
      }
      for(const w of work)if(w.site===target){
        const n=Math.hypot(w.x,w.y);
        if(n>0)point.strokes++;
        point.impulse+=n;
      }
      assert(Object.values(point).every(v=>v===null||Number.isFinite(v)));
      return point;
    });
    reference??=series;
    const first={};
    for(const k of Object.keys(series[0])){
      const i=series.findIndex((p,i)=>p[k]!==reference[i][k]&&
        (p[k]===null||reference[i][k]===null||Math.abs(p[k]-reference[i][k])>1e-9));
      first[k]=i<0?null:from+i+1;
    }
    const totals={};
    for(const n of [64,128,series.length])if(n<=series.length){
      const prefix=series.slice(0,n);
      const sum=k=>prefix.reduce((s,p)=>s+p[k],0);
      totals[n]=Object.fromEntries(['up','upBack','down','downBack','strokes','impulse','alive','present'].map(k=>[k,sum(k)]));
    }
    const changes=r.ids.map((id,i)=>{
      const seen=new Set(r.start[i].cells.map(p=>p.site)),born=[];
      for(const f of r.frames)for(const {site} of f.animals[i]?.cells??[])if(!seen.has(site)){
        same(r.sites[site].id,id);
        born.push({tick:f.tick,site,kind:r.sites[site].type});
        seen.add(site);
      }
      const end=r.frames.at(-1).animals[i];
      return {id,appeared:born,cells:end?.cells.length,food:end?.food==null?null:end.food-r.start[i].food};
    });
    arms[name]={quiet,first,totals,changes,finalEnergy:r.frames.at(-1).animals.map(x=>x?.energy??null)};
    if(r.bites)arms[name].mouths=sharedMeals(r);
    if(r.seedMeals)arms[name].seeds=seedShares(r);
  }
  const paid=payments.filter(([,x,,y])=>x===b&&y===a);
  return {seed:open.seed,scale:open.scale,from,to,ids,motor,part,
    washBack:{ticks:new Set(paid.map(row=>row[0])).size,cost:paid.reduce((s,row)=>s+row[5],0)},arms};
}

async function main(args){
  const report=args[0]==='--report';
  if(report)args=args.slice(1);
  assert.equal(args.length,report?4:9,'See usage at the top of grip-network-trial.mjs');
  const [world,...rest]=args,dir=rest.pop(),motor=Number(rest.pop());
  const file=n=>join(dir,n+'.json.gz');
  const get=async n=>JSON.parse(gunzipSync(await readFile(file(n))));
  const runs=report?{open:await get('open')}:{};
  const [from,through,ticks,...ids]=report?[runs.open.from,Number(rest[0]),runs.open.to-runs.open.from,...runs.open.ids]:rest.map(Number);
  assert(numbers([from,through,ticks,motor])&&from>0&&from%600===0&&through>=from+600&&ticks&&ticks<=600&&motor);
  const save=t=>join(world,'tick-'+t+'.ngz');
  const check=t=>readHistory(join(world,'history.log'),save(t),join(world,'tick-'+t+'.history.json'));
  const start=await check(from),end=await check(through);
  assert(end.raw.subarray(0,start.raw.length).equals(start.raw));
  same([start.stamp.tick,end.stamp.tick],[from,through]);
  const block=end.blocks.find(b=>b.tick===from+600);
  const bytes=gunzipSync(await readFile(join(world,'transfers-'+block.tick+'.json.gz')));
  if(block.transferDigest)same(await digest([bytes]),block.transferDigest);
  const trace=JSON.parse(bytes);
  checkTransfers(block,trace);checkPaidTicks(block,trace);
  const controls=treatments(trace,ids);
  if(!report)await mkdir(dir);
  for(const [name,quiet] of Object.entries(controls)){
    if(report)runs[name]??=await get(name);
    else {
      runs[name]=await replayWorld(save(from),gripNetworkTrial,{ids,ticks,quiet,stopWash:name==='dry'});
      await writeFile(file(name),gzipSync(JSON.stringify(runs[name])),{flag:'wx'});
    }
    for(const k of ['rules','seed','scale'])same(runs[name][k],start.stamp[k]);
  }
  console.log(JSON.stringify(networkReport(runs,trace,motor),null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
