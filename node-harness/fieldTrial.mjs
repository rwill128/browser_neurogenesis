// This function runs inside a separate copy of the complete world. The
// prelude always runs intact. Identify material cells at the end of the
// prelude, then withhold force writes, never commands, searches or bills.
export async function fieldTrial(w,{actor,partner,cell,ticks,prelude=0,mode='normal',parallel=true,poses=false}) {
  if(!(w.rules>=158 && Number.isSafeInteger(actor) && Number.isSafeInteger(partner) &&
      actor!==partner && Number.isSafeInteger(cell) && cell>=1 && Number.isSafeInteger(ticks) &&
      ticks>0 && Number.isSafeInteger(prelude) && prelude>=0 && ['normal','once','pair','elsewhere'].includes(mode)))
    throw Error('Expected two different animals, a field cell and a positive observation window.');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const root=parallel?'./full-sim/js/':'../sim-server/public/full-sim/js/';
  const {NodeType:N}=await import(root+'classes/constants.js');
  const {wrapDelta}=await import(root+'engine/topology.mjs');
  const grid=w.state.spatialGrid;
  if(grid.omitFieldForce || grid.observeFieldForce)throw Error('Run in a private world without a field observer.');
  async function step(){
    w.step();
    if(parallel){await w.fluid.settled();if(!w.fluid.solver)throw Error('WebGPU lost')}
  }
  for(let i=0;i<prelude;i++)await step();
  const a=w.living.get(actor),b=w.living.get(partner),p=a?.massPoints[cell-1];
  if(!a || !b || !p || p.detached || (p.nodeType!==N.ATTRACTOR && p.nodeType!==N.REPULSOR))
    throw Error('Missing live field cell or partner at the intervention boundary.');
  const from=w.tick,rows=[];
  // Identity survives spring edits and renumbering. Capture only the two
  // measured bodies, after each complete step. Never interpolate contacts.
  let capture;
  if(poses){
    const {isThorn}=await import(root+'classes/weaponGenes.mjs');
    const ids=new Map();
    capture=body=>{
      const sites=body.massPoints.map(q=>{
        if(!ids.has(q))ids.set(q,ids.size);
        return [ids.get(q),q.nodeType,!!isThorn(q),q.pos.x,q.pos.y,q.radius];
      });
      const links=body.springs.filter(s=>!s.detached).map(s=>[ids.get(s.p1),ids.get(s.p2)]);
      return {sites,links};
    };
  }
  const side=(u,v)=>u===actor && v===partner || u===partner && v===actor;
  const links=()=>w.clasps.filter(r=>side(r.a,r.b)).map(r=>({...r}));
  const initial=links();
  const charge=()=>p.nodeType===N.ATTRACTOR?a.energyCostFromAttractorNodes:a.energyCostFromRepulsorNodes;
  let row,extra,withheld=0;
  function omit(body,site,other,q,x,y,effort,reach){
    const hit=site===p && body===a && other===b;
    // A disjoint same-tick force is a sensitivity check. Select the first
    // active site in solver order without looking at any subsequent result.
    if(w.tick===from+1 && !extra && body!==a && body!==b && other!==a && other!==b){
      extra={a:body.id,b:other.id,i:body.massPoints.indexOf(site),j:other.massPoints.indexOf(q)};
      if(mode==='elsewhere'){withheld++;return true}
    }
    if(!hit)return false;
    row.target=other.massPoints.indexOf(q)+1;
    row.targetType=q.nodeType;
    row.proposed={x,y,effort,reach};
    row.command=p.currentExertionLevel;
    row.power=p.localPower??1;
    row.costToDate=charge();
    row.local=p.localReserve;
    if(mode==='pair' || mode==='once' && w.tick===from+1){
      row.omitted=true;
      withheld++;return true;
    }
    return false;
  }
  function observe(body,site,other,q,x,y,effort,reach){
    if(site===p && other===b)row.force={x,y,effort,reach};
    if(side(body.id,other.id))row.writes++;
  }
  // Record actual withdrawals, including after release. Leave the world's
  // existing wound observer in the loop so its history still advances.
  const priorWound=grid.observePartnerWound;
  function wound(body,other,site,q,removed,credited,thorn){
    if(side(body.id,other.id)) (row.strikes??=[]).push({
      tick:w.tick,attacker:body.id,target:other.id,removed,credited,thorn,
      from:body.massPoints.indexOf(site),to:other.massPoints.indexOf(q),
      attached:w.clasps.some(r=>side(r.a,r.b))
    });
    return priorWound?.apply(this,arguments);
  }
  const point=c=>[c.pos.x,c.pos.y,c.force.x,c.force.y];
  const end=c=>w.living.get(c.id)===c ? {energy:c.creatureEnergy,cells:c.massPoints.length,
    young:c.observation.offspring,center:c.getAveragePosition()} : null;
  const undo=[];
  try{
    for(const [key,value] of [['observeFieldForce',observe],['omitFieldForce',omit],['observePartnerWound',wound]]){
      const prior=Object.getOwnPropertyDescriptor(grid,key);
      Object.defineProperty(grid,key,{value,configurable:true});
      undo.push(()=>prior?Object.defineProperty(grid,key,prior):delete grid[key]);
    }
    for(let i=0;i<ticks;i++){
      row={tick:w.tick+1,writes:0};
      const before=charge();
      await step();
      row.fieldBill=charge()-before;
      row.a=end(a);row.b=end(b);row.links=links();
      if(capture)row.poses=[row.a&&capture(a),row.b&&capture(b)];
      if(row.a && row.b){
        const u=row.a.center,v=row.b.center;
        row.distance=Math.hypot(wrapDelta(u.x-v.x,w.width),wrapDelta(u.y-v.y,w.height));
        if(!p.detached && a.massPoints.includes(p))row.actuator=point(p);
        // Copy centers before the next step can reuse cached vectors.
        row.a.center=[u.x,u.y];row.b.center=[v.x,v.y];
      }else{
        if(row.a)delete row.a.center;
        if(row.b)delete row.b.center;
      }
      rows.push(row);
      if(i===0 && (!row.target || !(row.force || row.omitted) || mode==='elsewhere' && !extra))
        throw Error('The first tick did not contain the requested interaction.');
    }
  }finally{for(const restore of undo.reverse())restore()}
  return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,actor,partner,cell,mode,
    role:p.nodeType===N.ATTRACTOR?'Attractor':'Repulsor',initial,extra,withheld,rows};
}
