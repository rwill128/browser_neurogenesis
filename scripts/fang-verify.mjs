import {readFileSync} from 'node:fs';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {createGunzip} from 'node:zlib';
import assert from 'node:assert/strict';
const [archive,dir]=process.argv.slice(2);
if(!dir)throw Error('Usage: node scripts/fang-verify.mjs ARCHIVE STUDY_DIR');
const roster=readFileSync(archive+'.log','utf8').trim().split('\n').map(JSON.parse);
const people=new Map(roster.flatMap(r=>r.roster.map(x=>[x.id,x])));
const links=roster.at(-1).live.filter(r=>r.a===5733&&r.b===7095&&r.i===1&&r.j===4);
assert.equal(links.length,1);
const [truth]=links;
const costs=roster.at(-1).washes.find(c=>c.payer===7095&&c.target===5733);
function trace(id,path=[],tree=new Map()){
  if(tree.has(id)&&tree.get(id).length<=path.length)return tree;
  const {parent,donor}=people.get(id);
  tree.set(id,path);
  if(parent!=null)trace(parent,[...path,id],tree);
  if(donor!=null)trace(donor,[...path,id],tree);
  return tree;
}
const a=trace(7095),b=trace(5733);
const common=[...a.keys()].filter(id=>b.has(id)).map(id=>({id,a:[...a.get(id),id],b:[...b.get(id),id]}))
  .sort((l,r)=>l.a.length+l.b.length-r.a.length-r.b.length);
const priorFamily=[...people.values()].filter(r=>[7095,5733].includes(r.parent)||[7095,5733].includes(r.donor));
async function digest(path){
  const h=createHash('sha256');
  for await(const buf of createReadStream(path).pipe(createGunzip()))h.update(buf);
  return h.digest('hex');
}
const source=await digest(dir+'/fork/tick-17428.ngz'),end=await digest(archive+'/tick-18000.ngz');
const modes=['natural','noWash','noFlow','neither','neutralWash','neutralPore'];
const arms={};
const sum=(a,f)=>a.reduce((x,r)=>x+f(r),0);
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' vs '+b);
const read=k=>JSON.parse(readFileSync(dir+'/results/'+k+'.json'));
const n=read('natural');
const pedigree=new Map(JSON.parse(readFileSync(dir+'/kin.json')).map(p=>[p.id,p]));
function suppliers(id,locus){
  const members=[];
  while(id!=null){
    const row=pedigree.get(id),sites=row.sites.filter(s=>s.locus===locus);
    assert.equal(sites.length,1);
    const [site]=sites;
    members.push({id,at:row.at,pollen:site.from!=null&&site.from===row.donor,...site});
    assert(site.from==null||site.from<id);
    id=site.from;
  }
  return members.reverse();
}
const paths=n.genes.map(g=>suppliers(g.id,g.origin));
assert.equal(n.digest,end);
assert.deepEqual(priorFamily.filter(r=>r.born>17428).map(x=>x.id),n.family.map(x=>x.id));
for(const mode of modes){
  const d=read(mode),{services,samples}=d;
  assert.equal(d.source,source);
  assert.equal(d.mode,mode);
  assert.deepEqual(d.genes,n.genes);
  assert.deepEqual(samples[0],n.samples[0]);
  assert.deepEqual(d.offers[0],n.offers[0]);
  assert.equal(samples.length,573);
  assert.equal(services[0].tick,17429);
  const washOff=['noWash','neither'].includes(mode),flowOff=['noFlow','neither'].includes(mode);
  const wash=d.wash.filter(x=>x.selected),hits=d.strikes.filter(x=>x.selected);
  for(const [i,s] of samples.entries())assert.equal(s.tick,17428+i);
  for(const x of services){
    const links=samples[x.tick-17428].links.filter(v=>v.selected);
    assert.equal(links.length,1);
    const [link]=links;
    near(link.from===7095?link.flow:-link.flow,x.flow);
    near(x.afterWashFang-x.flow,x.afterFang);
    near(x.afterWashLeaf+x.flow,x.afterLeaf);
    const {a,b}=samples[x.tick-17428];
    const capA=a.cap/a.cells,capB=b.cap/b.cells;
    near(x.normalWash,1-d.genes[0].washBias*(1-Math.min(1,x.fang/capA)));
    near(x.appliedWash,washOff?0:mode==='neutralWash'?1:x.normalWash);
    const gate=1+Math.min(0,Math.sign(x.afterWashFang/capA-x.afterWashLeaf/capB)*d.genes[0].poreBias);
    near(x.normalPore,gate);
    near(x.appliedPore,flowOff?0:mode==='neutralPore'?1:x.normalPore);
    if(flowOff)assert.equal(x.flow,0);
    if(washOff)assert.equal(x.afterWashFang,x.fang);
  }
  if(washOff)assert.equal(wash.length,0);
  const body=(k,i)=>{
    const s=d[k],t=s.sites[i],r=s.ledger,ns=n[k],nt=ns.sites[i];
    if(r.residual!=null)near(r.residual,0);
    const vals=samples.map(x=>x[k]).filter(x=>x&&x.slot>=0);
    return {id:s.id,opening:s.opening,closing:s.closing,delta:s.closing==null?null:s.closing-ns.closing,death:s.death,lost:t.gone,
      light:s.usable,localLight:t.light,localLightDelta:t.light-nt.light,food:s.food,prey:s.prey,bill:r.charged,netFlow:r.netFlow,
      otherSent:s.otherSent,otherReceived:s.otherReceived,otherCost:s.otherCost,residual:r.residual,
      self:r.bySelf,partner:r.byPartner,others:r.byOthers,firstReserve:t.reserve,lastReserve:t.endReserve,
      minLocalPower:Math.min(...vals.map(x=>x.power)),minActivity:Math.min(...vals.map(x=>x.activity)),
      minShell:Math.min(...vals.map(x=>x.shell)),maxArmor:Math.max(...vals.map(x=>x.armor)),
      maxWear:Math.max(...vals.map(x=>x.wear)),lastActivity:vals.at(-1).activity};
  };
  const row=arms[mode]={digest:d.digest,ticks:services.length,first:services[0].tick,last:services.at(-1).tick,
    forward:sum(services,x=>Math.max(0,x.flow)),reverse:sum(services,x=>Math.max(0,-x.flow)),
    washes:wash.length,cost:sum(wash,x=>x.cost),dye:sum(wash,x=>x.dye),
    otherCargo:sum(wash,x=>x.venom+x.toxin+x.mucus),gain:sum(wash,x=>x.after-x.before),
    opening:{flow:services[0].flow,wash:services[0].fang-services[0].afterWashFang},
    fangEvaluations:hits.length,positiveWork:hits.filter(x=>x.work>0).length,
    work:sum(hits,x=>x.work??0),penetration:sum(hits,x=>x.penetration),targetDebits:sum(hits,x=>x.paid),
    allStrikes:d.strikes.length,allWounds:d.wounds.length,toxinEvents:d.toxins.length,
    attempts:d.attempts.length,children:d.family.length,fertilizations:d.seeds.length,
    a:body('a',4),b:body('b',1)};
  near(row.cost,sum(services,x=>x.fang-x.afterWashFang));
  if(flowOff){
    assert.equal(d.release.length,1);
    const [stop]=d.release;
    const priorStrength=services.at(-1).strength;
    assert(stop.valid&&priorStrength>.035&&stop.strength<=.035&&stop.tick===row.last+1);
    row.release={...stop,priorStrength};
  }
  if(mode==='natural'){
    assert.equal(row.ticks,truth.age);near(row.forward,truth.backward);near(row.reverse,truth.forward);
    near(row.dye,truth.cleanA);near(row.cost,costs.cost);near(row.gain,costs.gain);
    assert.equal(row.washes,costs.payments);
  }
}
const comparisons={};
for(const [x,y] of [['natural','noWash'],['noFlow','neither'],['natural','noFlow'],['noWash','neither'],
    ['neutralWash','natural'],['neutralPore','natural']]){
  const delta=(l,r,keys)=>Object.fromEntries(keys.map(k=>[k,l[k]-r[k]]));
  const keys=['closing','light','localLight','food','bill','netFlow','otherSent','otherReceived','partner','self','others'];
  comparisons[x+' vs '+y]={...delta(arms[x],arms[y],['forward','reverse','cost','dye']),
    a:delta(arms[x].a,arms[y].a,keys),b:delta(arms[x].b,arms[y].b,keys)};
}
console.log(JSON.stringify({source,end,common,paths,priorFamily,selected:n.genes,arms,comparisons},null,2));
