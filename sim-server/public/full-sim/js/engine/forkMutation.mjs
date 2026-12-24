// Split an actual inherited spring. Only the rest mesh is edited. The
// live creature, repair templates and control channels are built normally.
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { growthNodeTypes } from '../classes/growthPairs.mjs';
import { NodeType, MovementType } from '../classes/constants.js';
import { clearGeometry } from './inheritedGeometry.mjs';
import { segment as piece } from './intercalation.mjs';
import { expressOrgan, reflected, rowOf } from './organPattern.mjs';
import { depthOf, sectionOf } from './segmentPlan.mjs';
import { room } from './linkGenes.mjs';
import { SHAFT_FORK_RULES, birthDepth, shaftOwner, unusedGroup } from './shaftForks.mjs';

const distance = (a,b) => Math.hypot(a.relX-b.relX,a.relY-b.relY);

// Match actual edges by material rows, independent of array order, pose,
// or which tissues are currently expressed. A cross-brace between rays
// has no proximal end, so can only acquire a local fork.
function describe(points, edge, link) {
  let a=edge.p1Index, b=edge.p2Index;
  const p=points[a], q=points[b], r=rowOf(p), s=rowOf(q);
  let key, reverse=false;
  if (p.fork || q.fork) {
    const on=shaftOwner(p.fork,q.fork);
    // A side branch runs from its pivot to its tip. Order other edges
    // consistently even when the newer pivot has the larger address.
    reverse = r>s;
    if (on && p.fork?.role) reverse=true;
    if (on && q.fork?.role) reverse=false;
    if ((r || p.frameSite===0) && (s || q.frameSite===0) && r!==s)
      key='f/'+Math.min(r,s)+'/'+Math.max(r,s);
  } else if (p.frameSite !== undefined && q.frameSite !== undefined &&
      (!r || !s || (Math.abs(p.frameSite)>>4) === (Math.abs(q.frameSite)>>4)) &&
      Math.abs((r&7)-(s&7))===1) {
    reverse=(r&7)>(s&7);
    key='r/'+Math.min(r,s)+'/'+Math.max(r,s);
  } else if (p.segmentSite && q.segmentSite && sectionOf(p)===sectionOf(q) &&
      Math.abs(depthOf(p)-depthOf(q))===1) {
    reverse=depthOf(p)>depthOf(q);
    key='s/'+Math.min(r,s)+'/'+Math.max(r,s);
  }
  if (reverse) [a,b]=[b,a];
  const handedSite = points[a].fork && !points[b].fork ? points[a] : points[b];
  const hand=reflected(handedSite) ? -1 : 1;
  return {a,b,link,key,hand};
}

function organ(source, spec, x, y, mass, area, type) {
  const p=newOrganLocus(structuredClone(source));
  p.fork=spec;
  p.relX=x;
  p.relY=y;
  p.mass=mass;
  p.radius=Math.sqrt(area);
  if (type!==undefined && type!==p.nodeType) {
    p.nodeType=type;
    if (type===NodeType.SWIMMER || type===NodeType.FOOT) p.movementType=MovementType.NEUTRAL;
    p.neuronDataBlueprint=type===NodeType.NEURON ? {hiddenLayerSize:8} : null;
  }
  return p;
}

export function forkShaft(body,config,{link, at=.5, angle=Math.PI/2, length=1,
    sides=1, repeat=true, differentiate=false, bend=0}) {
  const {blueprintPoints:ps,blueprintSprings:edges}=body;
  if (!(config.EVOLUTION_RULES>=SHAFT_FORK_RULES) || body.planChange || !edges[link] ||
      !Number.isInteger(link) || !(at>0 && at<1 && length>0) ||
      ![angle,bend,length,at].every(Number.isFinite) || ![1,2].includes(sides)) return false;
  const source=describe(ps,edges[link],link);
  const group=unusedGroup(ps);
  const matches=repeat && source.key
    ? edges.map((e,i)=>describe(ps,e,i)).filter(x=>x.key===source.key) : [source];
  const copies=matches.length;
  if (ps.length+copies*(1+sides)>config.GROWTH_MAX_POINTS_PER_CREATURE) return false;
  const points=ps.slice(), springs=edges.slice();
  // Divide the endpoints' existing mass and area. A shared hub gives
  // away its share once, divided among all participating spokes.
  const uses=new Map(), fraction=(1+sides)/(3+sides);
  for (const {a,b} of matches) for (const i of [a,b]) uses.set(i,(uses.get(i)??0)+1);
  for (const i of uses.keys())
    points[i]={...ps[i],mass:ps[i].mass*(1-fraction),radius:ps[i].radius*Math.sqrt(1-fraction)};

  const templates=[], max=config.NEW_SPRING_REST_LENGTH_MAX;
  // Type zero is a real tissue (fang). Only false means copy the tip.
  const type=differentiate===false ? undefined : differentiate;
  if (type!==undefined && !growthNodeTypes(config).includes(type)) return false;
  for (const [k,{a,b,link:i,hand}] of matches.entries()) {
    const u=ps[a], v=ps[b], s=edges[i];
    const dx=v.relX-u.relX, dy=v.relY-u.relY, span=Math.hypot(dx,dy);
    const copy=hand*(k+1), j=points.length;
    const share=(x,y)=>(x/uses.get(a)+y/uses.get(b))*fraction/(1+sides);
    const mass=share(u.mass,v.mass), area=share(u.radius**2,v.radius**2);
    const x=u.relX+at*dx-hand*bend*dy, y=u.relY+at*dy+hand*bend*dx;
    const on=shaftOwner(u.fork,v.fork);
    const pivot=organ(u,{group,copy,role:0,...(on && {on})},x,y,mass,area);
    points.push(pivot);
    // A straight split preserves axial compliance and unloaded length.
    // A curved stalk adds only its actual extra length at the same strain.
    springs[i]=piece(s,a,j,distance(u,pivot)/span);
    springs.push(piece(s,j,b,distance(v,pivot)/span));
    const reach=Math.min(span*length,max,config.GROWTH_DISTANCE_MAX ?? max);
    for (let role=1;role<=sides;role++) {
      const bearing=Math.atan2(dy,dx)+hand*angle*(role===1 ? 1 : -1);
      const tip=organ(v,{group,copy,role},x+reach*Math.cos(bearing),y+reach*Math.sin(bearing),mass,area,type);
      springs.push({...s,p1Index:j,p2Index:points.length,restLength:reach});
      points.push(tip);
    }
    // Each new row can specialize without changing the original organ.
    // Inherited exceptions to a tissue pattern stay independent.
    if (copies>1) for (let role=0;role<=sides;role++) {
      const p=points[j+role];
      if (!(role ? v : u).organRepeat && type===undefined) continue;
      p.organRepeat=true;
      const template=templates[role] ??= p;
      if (template!==p) expressOrgan(p,template);
    }
  }

  const clearance=Math.max(1,config.GROWTH_MIN_POINT_CLEARANCE_FACTOR ?? 1);
  for (let i=ps.length;i<points.length;i++) for (let j=0;j<i;j++)
    if (distance(points[i],points[j]) < clearance*(points[i].radius+points[j].radius)) return false;
  if (!clearGeometry(points,springs)) return false;
  for (const e of springs) {
    const {p1Index:a,p2Index:b}=e;
    if (a<ps.length && b<ps.length) continue;
    if (!(e.restLength>=points[a].radius+points[b].radius && e.restLength<=max &&
          Number.isFinite(e.stiffness+e.damping)) || !room(points,e)) return false;
  }
  body.blueprintPoints=points;
  body.blueprintSprings=springs;
  body.planChange={shaftFork:{group,copies,sides,depth:birthDepth(body,ps.length)}};
  return true;
}

// Reuse a portion of the residual point-add draw. At zero mutation and
// in historical worlds even the selection draws are absent. Weight sites
// by exposed span, independently of organ type, diet or fitness.
export function varyShaftFork(body,config,chance,draw,rng) {
  const {blueprintPoints:ps,blueprintSprings:edges}=body;
  if (!(config.EVOLUTION_RULES>=SHAFT_FORK_RULES && config.VARY_ANATOMY &&
        chance>0 && draw>=chance && draw>=1-chance*.7) || body.planChange ||
      ps.length+2>config.GROWTH_MAX_POINTS_PER_CREATURE) return false;
  let sum=0;
  const spans=edges.map(e=>{
    const a=ps[e.p1Index], b=ps[e.p2Index];
    const gap=Math.min(distance(a,b),e.restLength)-a.radius-b.radius;
    sum+=Math.max(0,gap)**2;
    return sum;
  });
  if (!sum) return false;
  const target=rng()*sum;
  const link=spans.findIndex(v=>v>target);
  const sides=rng()<.24 ? 2 : 1;
  const repeat=rng()<.8;
  const at=.32+.36*rng(), angle=(rng()<.5?-1:1)*(.75+1.49*rng());
  const length=.48+.77*rng(), bend=rng()<.5 ? 0 : (rng()-.5)*.32;
  let differentiate=false;
  if (rng()<.24) {
    const tip=describe(ps,edges[link],link).b;
    const pool=growthNodeTypes(config).filter(t=>t!==ps[tip].nodeType);
    differentiate=pool[Math.floor(rng()*pool.length)];
  }
  const added=forkShaft(body,config,{link,at,angle,length,bend,sides,repeat,differentiate});
  body._bumpMutationStat?.(added ? 'shaftFork' : 'shaftForkBlocked');
  return added;
}
