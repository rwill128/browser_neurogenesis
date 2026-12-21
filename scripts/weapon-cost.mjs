import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import config from '../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { depositShell } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { prepareTissuePower,localPower } from '../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { FangPass } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { createBasin,DT } from '../sim-server/public/observatory/world.mjs';
// A controlled comparison of contact costs. Reposition only the test
// fixture. No animal with this configuration is seeded into a world.
const output=process.argv[2];
if(!output)throw Error('Usage: node scripts/weapon-cost.mjs OUTPUT.json');
const w=await createBasin({seed:1321,scale:1,rules:154,controller:'adaptive',habitat:'archipelago',gpu:false});
const conditions={
  pre:300,interval:30,count:16,after:720,weaponRadius:2,supportDistance:4,stiffness:160,strength:.5,
  attackerEnergy:420,attackerCap:900,targetRadius:1.5,targetEnergy:40,spacing:4.4,dt:DT,
};
const q=conditions,last=q.pre+1+q.interval*(q.count-1),end=last+q.after;
function point(x,y,radius,type=N.EATER) {
 return {nodeType:type,pos:{x,y},prevPos:{x,y},mass:1,invMass:1,radius,linkCount:1,
   fangAngle:0,thorn:false,venom:0,predatorRadiusGene:q.strength*config.PREDATOR_RADIUS_GENE_MAX};
}
function animal(id,points,energy,cap) {
 for(const p of points)p.localReserve=energy/points.length;
 return {
  id,massPoints:points,springs:[],creatureEnergy:energy,currentMaxEnergy:cap,
  surfaceGenes:{hardness:0,bias:0,coat:0,resistance:0,toxin:0},energyCostFromBaseNodes:0,
  energyCostFromPredatorNodes:0,energyGainedFromPredation:0,energyCostFromActuationEvents:0,
  _getDyeEcologyStateAtBodyCenter:()=>({}),_getNodeSenescenceScale:()=>1,
  _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n,
 };
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b].join(' != '));
function trial(kind,speed,offset=0,idle=false){
 const fang=point(70,80,q.weaponRadius,N.PREDATOR),base=point(70-q.supportDistance,80,q.weaponRadius);
 fang.thorn=kind!=='fang';fang.venom=kind==='venom'?1:0;
 const body=animal(1,[fang,base],q.attackerEnergy,q.attackerCap);
 body.springs.push({p1:fang,p2:base,stiffness:q.stiffness,restLength:q.supportDistance});
 const pass=new FangPass(),events=[];
 let loaded,remaining,repairBill=0,basic=0,taken=0,venomReleased=0,inhibition=0,received=0;
 for(let t=1;t<=end;t++) {
   prepareTissuePower(body,154);close(localPower(fang),1);
   let before=body.creatureEnergy;
   SoftBody.prototype._updateEnergyBudget.call(body,DT);
   basic+=before-body.creatureEnergy;
   before=body.creatureEnergy;
   depositShell(body,DT,t,true,154);
   repairBill+=before-body.creatureEnergy;
   const attempt=!idle&&t>q.pre&&t<=last&&(t-q.pre-1)%q.interval===0;
   let load,paidHere=0;
   const grid={surfaceTick:t,observeThorn(...values){load=values[5];paidHere=values[8]},
     observeLoad(...values){load=values[5];paidHere=values[8]},
     observeVenom(a,b,c,d,amount,added){venomReleased+=amount;inhibition+=added}};
   const population=[body];
   if(attempt){
    // Externally imposed collision with a fresh, exposed identical target.
    // The same two-cell attacker, including its stores, persists throughout.
    const target=point(70+q.spacing,80+offset,q.targetRadius);
    population.push(animal(2,[target],q.targetEnergy,q.targetEnergy*2));
   }
   fang.prevPos.x=70-(attempt?speed:0);fang.prevPos.y=80;
   base.prevPos.x=base.pos.x;base.prevPos.y=80;
   before=body.creatureEnergy;
   pass.finish(population,config,grid);
   if(attempt){
    const loss=q.targetEnergy-population[1].creatureEnergy;
    close(loss,paidHere);
    const meal=body.creatureEnergy-before;assert.ok(body.creatureEnergy<q.attackerCap);
    close(meal,kind==='fang'?loss:0);
    received+=meal;taken+=loss;
    prepareTissuePower(population[1],154);
    events.push({t,nextPower:localPower(population[1].massPoints[0]),contact:!!load,loss,meal,work:load?.work??0,width:load?.width??0,penetration:load?.penetration??0,
      root:fang.rootStrain??0,edge:fang.edgeWear??0,stock:fang.venomStock??0,load:population[1].massPoints[0].venomLoad??0});
   }
   if(t===q.pre)loaded={stock:fang.venomStock??0,bill:repairBill};
   if(t===last)remaining={root:fang.rootStrain??0,edge:fang.edgeWear??0,stock:fang.venomStock??0};
   close(fang.localReserve+base.localReserve,body.creatureEnergy);
 }
 const total=basic+repairBill,extra=body.energyCostFromPredatorNodes;
 close(q.attackerEnergy+received-total,body.creatureEnergy);
 close(received,body.energyGainedFromPredation);
 assert.ok(body.creatureEnergy<q.attackerCap&&body.creatureEnergy>0);
 return {kind,idle,speed,offset,contacts:events.filter(e=>e.contact).length,wounds:events.filter(e=>e.loss>0).length,
   total,base:basic-extra,extra,repairBill,received,taken,venomReleased,inhibition,
   loaded,remaining,final:{root:fang.rootStrain??0,edge:fang.edgeWear??0,stock:fang.venomStock??0},events};
}
const series=[];
for(const kind of ['fang','dry','venom']){
 const idle=trial(kind,0,0,true);
 series.push(idle);
 for(const speed of [.003,.005,.008,.012,.02,.06,.12,.2])for(const offset of [0,.6]){
  const x=trial(kind,speed,offset);
  x.incremental=x.total-idle.total;
  x.meanNextPower=x.events.reduce((a,b)=>a+b.nextPower,0)/x.events.length;
  x.contactBalance=x.received-x.incremental;
  x.weaponBalance=x.received-x.repairBill-x.extra;
  series.push(x);
 }
}
writeFileSync(output,JSON.stringify({conditions,series},null,2),{flag:'wx'});
w.dispose();
