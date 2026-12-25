import { geometryReader } from './geometryObservers.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { pointRole } from './displayGeometry.mjs';

// One physical force pair per emitting site per tick. A scratch row is
// reused across ticks, never serialized in a world or handed to a reader.
// An ID alone would let a replacement cell inherit a shed cell's arrows.
const sessions=new WeakMap();
export const FIELD_VIEW_RULES=158;
const stride=10;
export function startFieldForces(world){
  const grid=world.state?.spatialGrid;
  if(world.fieldOrgans===false || !(world.rules>=FIELD_VIEW_RULES) || !grid || sessions.has(world) || grid.observeFieldForce)return;
  const state={tick:-1,count:0,rows:[]};
  function observe(a,p,b,q,x,y,effort,reach){
    if(state.tick!==world.tick){
      // Release unused point references when a busy population thins out.
      state.rows.length=state.count;
      state.tick=world.tick;
      state.count=0;
    }
    const r=state.rows[state.count++]??={};
    r.a=a.id;r.p=p;r.b=b.id;r.q=q;
    r.x=x;r.y=y;r.effort=effort;r.reach=reach;
    r.fixed=(p.isFixed?1:0)|(q.isFixed?2:0);
    r.command=p.currentExertionLevel;
  }
  Object.defineProperty(grid,'observeFieldForce',{value:geometryReader(observe),configurable:true});
  sessions.set(world,state);
}

export function snapshotForces(world){
  const s=sessions.get(world);
  if(!s || s.tick!==world.tick)return;
  const values=[];
  for(let k=0;k<s.count;k++){
    const r=s.rows[k];
    if(r.p.detached || r.q.detached)continue;
    const i=world.living.get(r.a)?.massPoints.indexOf(r.p);
    const j=world.living.get(r.b)?.massPoints.indexOf(r.q);
    if(!(i>=0 && j>=0))continue;
    values.push(r.a,i,r.b,j,r.x,r.y,r.effort,r.reach,r.fixed,r.command);
  }
  if(values.length)return values;
}

export function readForces(data,view,points){
  if(data===undefined)return;
  if(view.fieldOrgans===false || !(view.rules>=FIELD_VIEW_RULES) || !Array.isArray(data) || !data.length ||
      data.length%stride || data.length>points*stride)throw Error('Invalid field forces.');
  const seen=new Set(),rows=[];
  for(let k=0;k<data.length;k+=stride){
    const a=data[k],i=data[k+1],b=data[k+2],j=data[k+3],x=data[k+4],y=data[k+5];
    const effort=data[k+6],reach=data[k+7],fixed=data[k+8],command=data[k+9];
    const source=pointRole(view.living.get(a),i),target=pointRole(view.living.get(b),j);
    const key=a+'/'+i;
    if(!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a<0 || b<0 || a===b ||
        (source!==N.ATTRACTOR && source!==N.REPULSOR) || target===undefined ||
        !Number.isFinite(x) || !Number.isFinite(y) || !(x || y) ||
        !Number.isFinite(command) || !Number.isFinite(effort) || !(effort>.01 && effort<=command && command<=1) ||
        !Number.isFinite(reach) || reach<=0 || !Number.isInteger(fixed) || fixed<0 || fixed>2 ||
        !Number.isFinite(Math.hypot(x,y)) || seen.has(key))throw Error('Invalid field force.');
    seen.add(key);
    rows.push({a,i,b,j,x,y,effort,reach,fixed,command,pull:source===N.ATTRACTOR});
  }
  return rows;
}
