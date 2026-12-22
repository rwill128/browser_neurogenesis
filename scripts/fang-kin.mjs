import {readSample} from '../node-harness/siteSamples.mjs';
import {readFileSync} from 'node:fs';
import {tissueName} from '../sim-server/public/observatory/tissues.mjs';
import assert from 'node:assert/strict';
const [archive]=process.argv.slice(2);
if(!archive)throw Error('Usage: node scripts/fang-kin.mjs ARCHIVE > kin.json');
const rows=readFileSync(archive+'.log','utf8').trim().split('\n').map(JSON.parse);
const all=new Map(rows.flatMap(x=>x.roster.map(p=>[p.id,p]))), targets=new Map();
function add(id){
 if(id==null||targets.has(id))return;
 const entry=all.get(id);assert(entry);
 targets.set(id,{...entry});
 add(entry.parent);
 add(entry.donor);
}
add(7095); add(5733);
const key=p=>p.policyLocus==='locus/491/1'||p.policyLocus==='locus/491/4';
const extract=g=>g.blueprintPoints.filter(key).map(p=>({locus:p.policyLocus,role:tissueName(p),
  cleaning:p.cleaning,adhesion:p.adhesion,permeability:p.permeability,poreBias:p.poreBias,washBias:p.washBias}));
for(const tick of [3000,6000,9000,12000,15000,18000]){
 const file=archive+'/tick-'+tick+'.ngz';
 const snapshot=await readSample(file,(b,row)=>{
   const t=targets.get(b.id);if(!t)return;
   const sites=extract(b);if(t.sites)assert.deepEqual(sites,t.sites.map(({from,...rest})=>rest));
   if(t.at)return;
   t.at=tick;t.sites=sites;t.receipt=b.alleleSource;t.frame=b.alleleSource?.frame??row.parent;
   for(const site of sites)site.from=b.alleleSource?.loci.includes(site.locus)?(t.frame===row.parent?row.donor:row.parent):t.frame;
 },(g,row)=>{
   const t=targets.get(row.id);if(!t||t.at||t.donorSample)return;
   t.donorSample=tick;t.donorSites=extract(g);
 });
 assert(snapshot.tick===tick&&snapshot.seed===1338&&snapshot.rules===167&&snapshot.scale===12);
}
console.log(JSON.stringify([...targets.values()],null,2));
