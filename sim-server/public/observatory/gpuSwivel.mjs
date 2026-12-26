import { NodeType } from '../full-sim/js/classes/constants.js';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { Founder } from './founders.mjs';

// Resident-only role. Tissue IDs share a four-bit field with the thorn
// sentinel (-1), so 14 is the last ID in the current pigment encoding.
export const SWIVEL = 14;
// Rows are vec4f. Cell and edge pools can grow independently. All references
// stored by genes are local to the animal, including dormant stages.
export const SWIVEL_ROWS=5, EXTENSOR_ROWS=3;
export const SWIVEL_STORAGE='Articular bearings', EXTENSOR_STORAGE='Telescoping springs';

export function tissueLocus(site) {
  const f=site?.frameSite, s=site?.segmentSite;
  return f ? Math.abs(f)%16+1 : s ? 32+Math.abs(s) : 0;
}

// compileBody shares the CPU founder's original points and springs. Copy
// only changed points and reconnect their springs and angular constraints,
// without changing any vertex, spring, bend or future bud index.
function differentiate(body,sites) {
  const changed=new Map();
  const copy=o=>Object.create(Object.getPrototypeOf(o),Object.getOwnPropertyDescriptors(o));
  for(const j of sites) {
    const p=body.massPoints[j];
    const pivot=Object.assign(copy(p),{nodeType:SWIVEL,thorn:false});
    changed.set(p,pivot);
    body.massPoints[j]=pivot;
  }
  const remap=(row,keys)=>{
    if(!keys.some(k=>changed.has(row[k])))return row;
    const result=copy(row);
    for(const k of keys)result[k]=changed.get(row[k])??row[k];
    return result;
  };
  body.springs=body.springs.map(s=>remap(s,['p1','p2']));
  if(body.bends)body.bends=body.bends.map(b=>remap(b,['a','b','c']));
}

// Independent stream for each opening plan. Never modify explicit contact
// fixtures, shrink an existing mesh or prescribe what the limb should do.
export function seedSwivels(bodies,seed) {
  for(const body of bodies) {
    if(!(body instanceof Founder) || !body.core || body.core!==body.blueprintPoints?.length ||
      !body.blueprintPoints.every((p,i)=>p.nodeType===body.massPoints[i].nodeType))continue;
    const draw=mulberry32(seed ^ 0x53574956 ^ Math.imul(body.id,0x9e3779b9));
    if(draw()>=.2)continue;
    const cells=body.massPoints.slice(0,body.core);
    const adjacent=new Map(cells.map(p=>[p,[]]));
    for(const {p1,p2} of body.springs) {
      if(!adjacent.has(p1) || !adjacent.has(p2) || p1===p2)continue;
      adjacent.get(p1).push(p2);
      adjacent.get(p2).push(p1);
    }
    // A lone tooth cannot feed without a gut. Never spend a founder's
    // last mouth or chloroplast on a joint. Descendants are unrestricted.
    const intake=p=>p.nodeType===NodeType.EATER || p.nodeType===NodeType.PHOTOSYNTHETIC;
    const feeds=cells.filter(intake).length;
    const sites=[];
    for(const [j,p] of cells.entries()) {
      if(p.nodeType===NodeType.PREDATOR || p.thorn || (intake(p) && feeds===1))continue;
      const links=adjacent.get(p);
      // A pivot needs both a support and an arm. Also allow a longer
      // branch with a second joint between the pivot and the tip.
      if(links.length>=2 && links.some(q=>adjacent.get(q).length<=2))sites.push(j);
    }
    if(!sites.length)continue;
    const first=sites[Math.floor(draw()*sites.length)];
    const locus=tissueLocus(body.blueprintPoints[first]);
    if(locus && draw()<.6) {
      const group=sites.filter(j=>tissueLocus(body.blueprintPoints[j])===locus);
      if(group.length*2<=body.core && (!feeds || group.filter(j=>intake(cells[j])).length<feeds)) {
        differentiate(body,group);
        continue;
      }
    }
    differentiate(body,[first]);
  }
}
