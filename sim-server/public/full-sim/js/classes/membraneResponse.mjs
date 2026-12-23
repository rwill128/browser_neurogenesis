import { rowOf } from '../engine/organPattern.mjs';
import { mulberry32 } from '../engine/random.mjs';

export const RESPONSE_RULES=162;
export const RESPONSE_FIELDS=Object.freeze(['poreBias','washBias']);
const signed=x=>Number.isFinite(x) && Math.abs(x)<=1;
const bound=x=>Math.max(-1,Math.min(1,x));

export const validResponse=p=>!!p && signed(p.poreBias) && signed(p.washBias);
export const sameResponse=(a,b)=>a.poreBias===b.poreBias && a.washBias===b.washBias;
export function copyResponse(target,source){
  target.poreBias=source?.poreBias??0;
  target.washBias=source?.washBias??0;
  return target;
}

// Only new material without a parental recipe gets a founder draw. An
// explicitly inherited zero stays neutral. Keep rows mirrored on admission.
export function seedResponse(body,seed){
  const draw=mulberry32(seed ^ 0x47524144 ^ Math.imul(body.id,0x9e3779b1));
  const value=()=>draw()<.5?0:2*draw()-1;
  const rows=[];
  for(const p of body.blueprintPoints){
    const row=rowOf(p);
    if(!validResponse(p)){
      if(row && rows[row])copyResponse(p,rows[row]);
      else {p.poreBias=value();p.washBias=value()}
    }
    if(row)rows[row]??=p;
  }
}

// Direct and pollen births draw on a separate channel. At this point
// the embryo's living cells still correspond to germline positions.
export function mutateResponse(body,rate,draw){
  if(!(rate>0) || !body.blueprintPoints?.length)return;
  const sites=body.blueprintPoints;
  for(let i=0;i<sites.length;i++){
    const p=sites[i];
    for(const key of RESPONSE_FIELDS){
      if(draw()>=rate/3)continue;
      p[key]=bound(p[key]+(2*draw()-1)*(draw()<.1?2:.48));
      if(body.massPoints?.[i])body.massPoints[i][key]=p[key];
    }
  }
}

// A passive rectifier can inhibit one direction of diffusion. Neither
// response can push energy uphill or bypass a closed surface. Positive
// favors outward flow. Compute the direction AFTER both wash payments.
export function poreGate(a,p,b,q){
  if(!p.poreBias && !q.poreBias)return 1;
  const x=p.localReserve/(a.currentMaxEnergy/a.massPoints.length);
  const y=q.localReserve/(b.currentMaxEnergy/b.massPoints.length);
  const sign=Math.sign(x-y);
  return (1+Math.min(0,sign*p.poreBias))*(1-Math.max(0,sign*q.poreBias));
}

// A secretion can be limited by the cell's own available reserves.
// Positive slopes favor a full cell, negative slopes favor a depleted
// one. A zero response uses the original rate. Work still has a cost.
export function washGate(body,p){
  if(!p.washBias)return 1;
  const fill=Math.min(1,Math.max(0,p.localReserve/(body.currentMaxEnergy/body.massPoints.length)));
  return 1-Math.abs(p.washBias)*(p.washBias>0?1-fill:fill);
}
