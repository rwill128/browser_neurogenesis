// Geometry study of a fivefold body with two thorns per shoulder.
// This fixture is never a founder or a mutation template.
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';

export const config = {
  EVOLUTION_RULES:201, VARY_ANATOMY:true, GROWTH_MAX_POINTS_PER_CREATURE:48,
  GROWTH_MIN_POINT_CLEARANCE_FACTOR:1.4, NEW_SPRING_REST_LENGTH_MAX:14, GROWTH_DISTANCE_MAX:9
};

export function star(rays=5) {
  const blueprintPoints=[],blueprintSprings=[];
  const cell=(relX,relY,radius,nodeType,frameSite) => blueprintPoints.push({
    relX,relY,nodeType,radius,frameSite,policyLocus:'locus/100/'+blueprintPoints.length,
    ...(frameSite && {organRepeat:true}),mass:.65,thorn:nodeType===N.PREDATOR,
    venom:.4,fangAngle:0,fangSwing:0,touchTurn:0,
    neuronDataBlueprint:nodeType===N.NEURON ? {hiddenLayerSize:8} : null
  })-1;
  const connect=(a,b) => {
    const p=blueprintPoints[a],q=blueprintPoints[b];
    blueprintSprings.push({p1Index:a,p2Index:b,restLength:Math.hypot(q.relX-p.relX,q.relY-p.relY),
      stiffness:1500,damping:3,contractility:.2,barb:.32,photo:.4,mouth:.54,girth:.35});
  };
  const center=cell(0,0,2,N.NEURON,0), ring=[];
  for (let i=0;i<rays;i++) {
    const key=(i+1)*16, theta=2*Math.PI*i/rays-1.89;
    const x=7.4*Math.cos(theta), y=7.4*Math.sin(theta);
    const shoulder=cell(x,y,1.48,N.PHOTOSYNTHETIC,key+1);
    ring.push(shoulder);
    connect(center,shoulder);
    for (const [reach,turn,row] of [[11,.32,2],[8.5,.90,10]]) {
      const tip=cell(x+reach*Math.cos(theta+turn),y+reach*Math.sin(theta+turn),1.14,N.PREDATOR,key+row);
      connect(shoulder,tip);
    }
  }
  if (rays>2) ring.forEach((i,k)=>connect(i,ring[(k+1)%rays]));
  return {blueprintPoints,blueprintSprings};
}
