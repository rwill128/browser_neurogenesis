// A leaf converts its own sunlight more efficiently when directly joined
// to other living leaves. Each new neighbor halves the remaining headroom.
export const LEAF_LINK_LIMIT = .16;
export const leafLinkBonus = count => LEAF_LINK_LIMIT * (1 - 2 ** -count);

// The vascular graph stores body-local neighbor indices. One pair of
// 32-bit masks covers the full 64-cell mesh and ignores duplicate braces.
export const leafLinkWGSL = (bodyCapacity, graph='graph', live='live') => /* wgsl */`
fn leafNeighborCount(i:u32,first:u32)->u32 {
  let range=vec2u(${graph}[${bodyCapacity+2}u+3u*i].xy);
  var seen=vec2u();
  for(var j=range.x;j<range.y;j++){
    let lane=u32(${graph}[j].x);
    let other=first+lane;
    if(other!=i && ${graph}[${bodyCapacity}u+3u*other].y>0. && ${live}[other].z>0.){
      seen[lane/32u]|=1u<<(lane%32u);
    }
  }
  let totals=countOneBits(seen);
  return totals.x+totals.y;
}
fn leafLinkBonus(count:u32)->f32 {
  return ${LEAF_LINK_LIMIT}*(1.-exp2(-f32(count)));
}`;
