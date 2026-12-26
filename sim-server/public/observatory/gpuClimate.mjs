import { EPOCH_LENGTH } from './epochs.mjs';

// One clock for both resources. Local delays belong to the bed, while
// weather and the source under stress change each epoch.
export const climateShader = world => /* wgsl */`
fn climate(now:u32, delay:u32, sunlight:bool) -> f32 {
  let start = ${world.regionalStart ?? world.epochOrigin ?? 0}u;
  let origin = ${world.epochOrigin ?? 0}u;
  let t = select(now, now-delay, now >= start);
  if (t < origin || (now >= start && now < start+delay)) { return 1.; }
  let length = ${EPOCH_LENGTH}u;
  let phase = (t-origin) / length;
  if (((phase & 1u) == 0u) != sunlight) { return 1.; }
  var h = ${world.seed >>> 0}u ^ ((phase + 1u) * 0x9e3779b9u);
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  let weather = f32(h ^ (h >> 16u)) / 4294967296.;
  let u = f32((t-origin) % length);
  let rate = min(u / 7000., (f32(length)-u) / (f32(length)-7000.));
  return mix(1., select(.08 + .14*weather,.18 + .16*weather,sunlight), smoothstep(0.,1.,rate));
}`;
