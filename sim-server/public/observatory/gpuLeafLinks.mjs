// Each of the first six neighbors adds its number in percentage points.
// Beyond six, each new neighbor closes half the remaining gap to 30%.
export const LEAF_LINK_LIMIT = .30;
const peak = 6;
const rising = count => count * (count + 1) / 200;
export const leafLinkBonus = count => count <= peak ? rising(count)
  : LEAF_LINK_LIMIT - (LEAF_LINK_LIMIT - rising(peak)) * 2 ** (peak - count);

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
  let n=f32(count);
  if(count<=${peak}u){return n*(n+1.)/200.;}
  return ${LEAF_LINK_LIMIT}-(${LEAF_LINK_LIMIT}-${rising(peak)})*exp2(${peak}.-n);
}`;
