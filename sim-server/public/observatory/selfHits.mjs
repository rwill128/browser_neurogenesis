import {NodeType} from '../full-sim/js/classes/constants.js';
import {FANG_MECHANICS_RULES} from '../full-sim/js/engine/fangMechanics.mjs';
import {isThorn} from '../full-sim/js/classes/weaponGenes.mjs';
import {pointRole} from './displayGeometry.mjs';
import {recordedThorn} from './weaponState.mjs';
import {HIT_TICKS} from './thornHits.mjs';

// A self-bite is an actual withdrawal, never a meal. Thorns have their
// own observer, which already includes punctures of their owner's body.
const sessions=new WeakMap();
export function startSelfHits(world){
  const grid=world.state?.spatialGrid;
  if(!grid||!(world.rules>=FANG_MECHANICS_RULES)||sessions.has(world)||'observeSelfStrike' in grid)return;
  const recent=new Map(),ids=new WeakMap();
  let next=0,pruned=-1;
  function tag(p){
    if(!ids.has(p))ids.set(p,++next);
    return ids.get(p);
  }
  function trim(){
    if(pruned===world.tick)return;
    pruned=world.tick;
    for(const [key,row] of recent){
      if(row.tick>world.tick-HIT_TICKS)break;
      recent.delete(key);
    }
  }
  function struck(body,p,q,tooth,load,before,after,loss){
    if(!(loss>0)||tooth.thorn||isThorn(p))return;
    trim();
    const key=tag(p)+'/'+tag(q);
    recent.delete(key);
    recent.set(key,{body,p,q,tick:world.tick,loss,angle:Math.atan2(-load.ny,-load.nx)});
  }
  Object.defineProperty(grid,'observeSelfStrike',{value:struck,configurable:true,writable:true});
  sessions.set(world,{recent,trim});
}

export function snapshotSelfHits(world){
  const h=sessions.get(world);
  if(!h)return;
  h.trim();
  let rows;
  for(const {body,p,q,tick,loss,angle} of h.recent.values()){
    if(p.detached||q.detached||world.living.get(body.id)!==body||p.nodeType!==NodeType.PREDATOR||isThorn(p))continue;
    const i=body.massPoints.indexOf(p),j=body.massPoints.indexOf(q);
    if(i>=0&&j>=0&&i!==j)(rows??=[]).push({a:body.id,i,j,tick,loss,angle});
  }
  return rows;
}

// selfWound is a lifetime counter on the victim, including self-thorns.
// It must cover this loss, but on its own cannot date or identify a hit.
function wound(body,j){
  if(!body.source?.points)return body.massPoints[j].selfWound;
  const row=body.fangState;
  if(row)for(let k=2;k<row.length&&row[k]<=j;k+=6)if(row[k]===j)return row[k+5];
}

export function readSelfHits(rows,view,points){
  if(rows===undefined)return;
  const invalid=()=>{throw Error('Invalid self-bite.')};
  if(!(view.rules>=FANG_MECHANICS_RULES)||!Array.isArray(rows)||!rows.length||rows.length>points*HIT_TICKS)invalid();
  const strokes=new Set(),pairs=new Set();
  let last=view.tick-HIT_TICKS;
  for(const r of rows){
    if(!r||!Number.isSafeInteger(r.a)||!Number.isSafeInteger(r.tick)||r.tick<1||
       r.tick<=view.tick-HIT_TICKS||r.tick<last||r.tick>view.tick||!(r.loss>0&&Number.isFinite(r.loss))||
       !Number.isFinite(r.angle)||Math.abs(r.angle)>Math.PI||r.i===r.j)invalid();
    const body=view.living.get(r.a);
    if(pointRole(body,r.i)!==NodeType.PREDATOR||pointRole(body,r.j)===undefined||
       (body.source?.points?recordedThorn(body.weaponState,r.i):isThorn(body.massPoints[r.i]))||
       !(wound(body,r.j)>=r.loss))invalid();
    const key=r.a+'/'+r.i+'/';
    if(strokes.has(key+r.tick)||pairs.has(key+r.j))invalid();
    strokes.add(key+r.tick);pairs.add(key+r.j);
    last=r.tick;
  }
  return rows;
}
