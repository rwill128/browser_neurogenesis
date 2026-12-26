import { stencil } from './gpuGreen.mjs';

// One saved word per body. Zero identifies an unseeded legacy slot,
// one silences the sense and ±(2 + weight) selects the gradient sign.
export function decodeGreenResponse(word) {
  return Math.abs(word)>2 ? Math.sign(word)*(Math.abs(word)-2) : 0;
}

export const greenGene = /* wgsl */`
@group(0) @binding(2) var<storage,read_write> smell:array<f32>;
fn sensitivity(key:u32)->f32 {
  return select(-1.,1.,draw(key^1415u)<.5)*(2.25+.75*draw(key^1416u));
}
`;

export const inheritGreen = /* wgsl */`
  var sense=smell[job.parent];
  if(mutated(1414u,job.seed)){
    sense=select(sensitivity(job.seed),1.,abs(sense)>=2.);
  }else if(abs(sense)>=2.){
    let strength=clamp(vary(abs(sense),1416u,job.seed),2.,3.);
    sense=select(1.,-1.,mutated(1415u,job.seed))*sign(sense)*strength;
  }
  smell[job.child]=sense;
`;

// All active fangs vote in the same units. The sight of a target is
// unnecessary. The field wraps at the seam and samples are ten world
// units away on each axis, even when the fluid cells are rectangular.
export const greenSampling = scene => /* wgsl */`
@group(0) @binding(5) var<storage> green:array<f32>;
@group(0) @binding(6) var<storage> smell:array<f32>;
${stencil(scene)}
fn concentration(p:vec2f)->f32 {
  let q=stencil(p);let k=q.sites;
  return dot(q.weights,vec4f(green[k.x],green[k.y],green[k.z],green[k.w]));
}
fn sampleGreen(body:u32,p:vec2f) {
  let gene=smell[body];
  if(abs(gene)<=2.){return;}
  let dx=vec2f(10.,0.); let dy=dx.yx;
  let gradient=vec2f(concentration(p+dx)-concentration(p-dx),
                     concentration(p+dy)-concentration(p-dy));
  let contrast=length(gradient);
  let gain=sign(gene)*(abs(gene)-2.)*smoothstep(.002,.075,contrast);
  // Accumulate fixed-point vectors to make the result independent of
  // invocation order. Even 64 fully active fangs fit easily in i32.
  let vote=vec2i(round(65536.*gain*gradient/max(1e-8,contrast)));
  let k=SCENT+3u*body;
  atomicAdd(&grid[k],bitcast<u32>(vote.x));
  atomicAdd(&grid[k+1u],bitcast<u32>(vote.y));
  atomicAdd(&grid[k+2u],1u);
}
`;
