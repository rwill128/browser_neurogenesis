// Follow a pulse of dissolved material with no dye or simulated force.
// Tag the stock actually present on the shallow shelf at the start. Water
// recovered after that instant is untagged. Withdrawals sample a mixed tile.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {readWorld} from './run-world.mjs';
import {nativeFlowProvider} from './native-flow.mjs';
import {advance,digest} from './replay-world.mjs';
import {MAX_HEADLESS_SCALE} from '../sim-server/public/observatory/dimensions.mjs';
import {maintenancePrice} from '../sim-server/public/full-sim/js/classes/membrane.mjs';
import {faceFlux,SOLUTE_RULES,TRANSPORT_INTERVAL,RECOVERY_SHARE,RECOVERY_INTERVAL} from '../sim-server/public/observatory/solute.mjs';
import {depthBand} from './audit-depth.mjs';

// Explicit upwind transport of the tag. For a positive face flux
// the tag fraction comes from the tile on the left, and vice versa.
// Check the actual unlabelled result as we go, including the GPU path.
export function traceStep(fraction, old, stock, water, scratch) {
  const {size:n,Vx:u,Vy:v}=water;
  const tagged=scratch.tagged??=new Float64Array(old.length);
  const predicted=scratch.predicted??=new Float64Array(old.length);
  predicted.set(old);
  for(let i=0;i<old.length;i++) tagged[i]=fraction[i]*old[i];
  let moved=0;
  for(let row=0;row<old.length;row+=n){
    const below=(row+n)%old.length;
    for(let x=0;x<n;x++){
      const i=row+x,j=x===n-1?row:i+1,k=below+x;
      const east=faceFlux(old[i],old[j],u[i]+u[j]);
      const south=faceFlux(old[i],old[k],v[i]+v[k]);
      const e=east*fraction[east>=0?i:j], s=south*fraction[south>=0?i:k];
      predicted[i]-=east+south;
      predicted[j]+=east;
      predicted[k]+=south;
      tagged[i]-=e+s;
      tagged[j]+=e;
      tagged[k]+=s;
      moved+=Math.abs(east)+Math.abs(south);
    }
  }
  let delta=0, absolute=0, peak=0, total=0;
  for(let i=0;i<stock.length;i++){
    const error=stock[i]-predicted[i];
    delta+=error;
    absolute+=Math.abs(error);
    peak=Math.max(peak,Math.abs(error));
    total+=old[i];
    fraction[i]=predicted[i]>0 ? Math.min(1,Math.max(0,tagged[i]/predicted[i])) : 0;
  }
  assert.ok(peak<=4e-7 && Number.isFinite(absolute),'Face reconstruction disagrees with transport');
  return {moved,peak,delta,absolute,total};
}

function summary(w,fraction){
  const bands={};
  for(const name of ['shelf','slope','offshore'])
    bands[name]={cells:0,stock:0,tag:0,over:0,depends:0};
  const field=w.state.nutrientField, depth=w.state.depthField;
  const threshold=w.fluid.config.REPRO_RESOURCE_MIN_NUTRIENT;
  let max=0, tile=null;
  for(let i=0;i<field.length;i++){
    const key=depthBand(depth[i]), r=bands[key], q=field[i], tag=q*fraction[i];
    r.cells++;r.stock+=q;r.tag+=tag;
    if(q>=threshold){
      r.over++;
      if(q-tag<threshold) r.depends++;
    }
    if(key==='offshore' && tag>max){max=tag;tile=i;}
  }
  return {tick:w.tick,bands,peakOffshore:{tile,tag:max}};
}

export async function traceNutrients(w,{ticks=600,every=60,snapshot,exclude}={}){
  assert.ok(w.habitat==='archipelago' && w.rules>=SOLUTE_RULES);
  assert.ok([ticks,every].every(n=>Number.isSafeInteger(n)&&n>0));
  const start=w.tick,f=w.fluid,grid=w.state.spatialGrid,stock=w.state.nutrientField;
  const fraction=new Float64Array(stock.length),before=stock.slice(),previous=stock.slice(),scratch={};
  const rows=[], users=new Map();
  for(let i=0;i<stock.length;i++)if(depthBand(w.state.depthField[i])==='shelf'&&stock[i]>0)fraction[i]=1;
  const original=f.carry;
  let moved=0,peak=0,delta=0,absolute=0,total=0,passes=0,wait=false;
  function inspect(){
    const row=summary(w,fraction);rows.push(row);
    snapshot?.(w,fraction,row,users);
  }
  inspect();
  const taggedAtStart=rows[0].bands.shelf.tag;
  assert.ok(!Object.hasOwn(f,'carry') && !('observeRecycling' in grid) && !('quoteMaintenance' in grid),'Requires a private world');
  // Increases at the bed dilute the tagged fraction. Decreases remove a
  // proportional amount. All live consumption is downstream of recovery.
  function share(i){
    if(w.tick%RECOVERY_INTERVAL) return fraction[i];
    const target=w.targetNutrients;
    const old=previous[i],after=Math.fround(old+(target[i]-old)*RECOVERY_SHARE);
    return after>old ? fraction[i]*old/after : fraction[i];
  }
  function observe(b,p,trait,was,now,dt,reused,price,charged,raw,delivered,i){
    if(depthBand(w.state.depthField[i])!=='offshore')return;
    const supply=dt*(1-reused)*delivered, tag=supply*share(i);
    if(!(tag>0)) return;
    let r=users.get(b.id);
    if(!r)users.set(b.id,r={id:b.id,tag:0,peak:0});
    r.tag+=tag;
    if(tag>r.peak) Object.assign(r,{peak:tag,tick:w.tick,tile:i,cell:b.massPoints.indexOf(p)+1});
  }
  // Control the cost of work for this one animal only. Its neural inputs,
  // physical supply and nutrient withdrawals still use the actual water.
  const focal=exclude===undefined ? undefined : w.living.get(exclude);
  if(exclude!==undefined)assert.ok(focal,'Price intervention requires a living animal at the start');
  let changed=0,first,deathTick;
  function quote(b,p,z,n,normal) {
    if(b!==focal||depthBand(z)!=='offshore')return;
    const i=f.IX(Math.floor(p.pos.x/f.scaleX),Math.floor(p.pos.y/f.scaleY));
    const alternative=Math.max(f.config.MIN_NUTRIENT_VALUE,stock[i]*(1-share(i))*f.config.globalNutrientMultiplier);
    if(!(alternative<n))return;
    const price=maintenancePrice(b.surfaceGenes,b.tunedDepth,z,alternative,w.rules);
    first??={tick:w.tick,cell:b.massPoints.indexOf(p)+1,i,n,alternative,normal,price};
    changed++;
    return price;
  }
  if(focal)Object.defineProperty(grid,'quoteMaintenance',{configurable:true,value:quote});
  Object.defineProperty(grid,'observeRecycling',{configurable:true,value:observe});
  // Observe only nutrient stock. Pass every co-transported field through
  // unchanged, including the independent food trace from R131 onward.
  f.carry=function(field,...others){
    assert.ok(!wait);
    wait=true;
    before.set(field);
    return original.call(this,field,...others);
  };
  try{
    while(w.tick<start+ticks){
      if(!((w.tick+1)%RECOVERY_INTERVAL)) previous.set(stock);
      await advance(w,!!w.fluid.solver);
      if(focal&&!w.living.has(exclude))deathTick??=w.tick;
      if(!(w.tick%RECOVERY_INTERVAL))for(let i=0;i<stock.length;i++)fraction[i]=share(i);
      assert.equal(wait,w.tick%TRANSPORT_INTERVAL===0);
      if(wait){
        const r=traceStep(fraction,before,stock,f,scratch);
        moved+=r.moved;total+=r.total;peak=Math.max(peak,r.peak);
        delta+=r.delta;absolute+=r.absolute;passes++;wait=false;
      }
      if((w.tick-start)%every===0||w.tick===start+ticks)inspect();
    }
  } finally {
    delete f.carry;
    delete grid.observeRecycling;
    if(focal)delete grid.quoteMaintenance;
  }
  const offshoreReceipts=[...users.values()].sort((a,b)=>b.tag-a.tag);
  return {seed:w.seed,rules:w.rules,scale:w.scale,start,tick:w.tick,taggedAtStart,passes,
    moved,total,peak,delta,absolute,rows,offshoreReceipts,
    ...(focal&&{intervention:{exclude,changed,first,deathTick,alive:w.living.has(exclude),age:focal.absoluteAgeTicks,
      reserve:focal.creatureEnergy,offspring:focal.observation.offspring}}),digest:await digest(w)};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {values:v}=parseArgs({options:{resume:{type:'string'},'exclude-from-price':{type:'string'},ticks:{type:'string'},every:{type:'string'},
    'native-gpu':{type:'boolean'},help:{type:'boolean'}}});
  if(v.help||!v.resume){
    console.error('node scripts/trace-nutrients.mjs --resume WORLD.ngz [--ticks 600 --every 60 --exclude-from-price ID --native-gpu]');
    if(!v.help)process.exitCode=1;
  }else{
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try{
      assert.equal(!!w.fluid.solver,!!gpu);
      console.log(JSON.stringify(await traceNutrients(w,{ticks:Number(v.ticks??600),every:Number(v.every??60),
        exclude:v['exclude-from-price']===undefined?undefined:Number(v['exclude-from-price'])})));
    }finally{w.dispose()}
  }
}
