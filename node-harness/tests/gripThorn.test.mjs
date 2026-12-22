import {strict as assert} from 'node:assert';
import test from 'node:test';
import {gripThorn} from '../../scripts/grip-thorn.mjs';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';

function fixture(fail=false){
 const config={EVOLUTION_RULES:166,WORLD_WIDTH:100,WORLD_HEIGHT:100};
 const p=x=>({pos:{x,y:1},prevPos:{x,y:1},radius:1,nodeType:2,adhesion:1,localReserve:3,
   invMass:1,permeability:0,preference:.5,selectivity:0,signature:.5,cleaning:.4,dyeLoad:.2});
 const body=(id,...massPoints)=>({id,massPoints,creatureEnergy:3*massPoints.length,currentMaxEnergy:5*massPoints.length,
   energyGainedFromPhotosynthesis:0,energyGainedFromPredation:0,energyGainedFromEating:0,energyCostFromBaseNodes:0});
 const a=body(1,p(2)),b=body(2,p(4),p(18)),c=body(3,p(20));
 const pass=new ClaspPass(),grid={};
 const left=a.massPoints[0],right=b.massPoints[0],near=b.massPoints[1],other=c.massPoints[0];
 left.impactLoad=.2;left.pressureX=.5;
 const w={living:new Map([a,b,c].map(x=>[x.id,x])),state:{spatialGrid:grid,claspPass:pass},rules:166,tick:0,
   fluid:{config},step(){
     const t=++w.tick;
     if(t===2)for(const q of [right,other]){q.pos.x+=.3;q.prevPos.x+=.25}
     if(t===3)right.pos.x+=4;
     pass.consider(b,right,a,left);pass.consider(c,other,b,near);
     pass.finish(this.state,config,1/60);
     if(fail)throw Error('interrupted');
   }};
 return {w,left,right,near,other,pass,grid};
}
const run=(f,mode,ticks=2,start)=>gripThorn(f.w,{x:1,y:2,ticks,mode,start,parallel:false});
test('pull cancellation restores exact Verlet coordinates and original pressure fields, with no changes to third-party grip',async()=>{
 const n=fixture(),s=fixture(),p=fixture(),v=fixture();
 const normal=await run(n,'natural'),slack=await run(s,'slack');
 await run(p,'pressureOnly');await run(v,'velocityOnly');
 assert.deepEqual(normal.impulses,slack.impulses);
 assert.equal(slack.impulses[0].p.pressure,0);assert(slack.impulses[1].p.pressure>0);
 assert.deepEqual(n.near,s.near);assert.deepEqual(n.other,s.other);
 assert.notEqual(n.left.prevPos.x,2);
 assert.equal(s.left.prevPos.x,2);assert.equal(s.right.prevPos.x,4.25);
 assert.equal(s.left.impactLoad,.2);assert.equal(s.left.pressureX,.5);
 assert(!('pressureY' in s.left));assert(!('impactLoad' in s.right));
 assert.equal(p.left.prevPos.x,2);assert.equal(p.left.impactLoad,n.left.impactLoad);
 assert.equal(v.left.prevPos.x,n.left.prevPos.x);assert.equal(v.left.impactLoad,.2);
 assert.equal(normal.a.pairCost,slack.a.pairCost);
 assert.equal(normal.a.washes,slack.a.washes);assert(normal.a.washes>0);
});
test('omission affects only requested pair while normal link breakup remains active in slack arm',async()=>{
 const a=fixture(),s=fixture();
 const apart=await run(a,'apart'),slack=await run(s,'slack',3);
 assert.equal(apart.contacts,0);assert.equal(apart.wounds.length,0);
 assert.equal(apart.frames.at(-1).links.length,1);
 assert(slack.frames.at(-1).links.every(c=>c.a!==1&&c.b!==1));
 assert.equal(slack.contacts,2);assert(apart.disks.length===2);
 const q=await run(fixture(),'apart',2,2);
 assert.equal(q.contacts,1);assert.equal(q.first,1);assert.equal(q.latest,1);
});
test('temporary hooks are restored on failure',async()=>{
 const f=fixture(true);
 await assert.rejects(run(f,'slack'),/interrupted/);
 assert.deepEqual(Object.getOwnPropertyNames(f.grid),[]);
 assert(!Object.hasOwn(f.pass,'consider'));
});
