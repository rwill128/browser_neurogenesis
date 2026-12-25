import { wrap } from '../engine/topology.mjs';

// Two rings of local readings shared by every enabled preference and motor.
// The short baseline resolves narrow shores. The longer one can pick up a
// nearby bank even if the animal is currently in uniform water.
export const HABITAT_RANGE = 48;
const d = Math.SQRT1_2;
const dx = [1,d,0,-d,-1,-d,0,d];
const dy = [0,d,1,d,0,-d,-1,-d];
const ground = new Float64Array(17), depth = new Float64Array(17), sky = new Float64Array(17);

function interpolate(field, a,b,c,e, u,v) {
  const top = field[a] + u*(field[b]-field[a]);
  return top + v*(field[c] + u*(field[e]-field[c]) - top);
}

// Use ambient light (as on the Light map) before competition between
// collectors. Local weather and projected rock shade follow the live sky.
// Scratch planes are never retained by the observer or animal.
function sample(i, fluid, x,y, light, gain, bed, land) {
  const n = fluid.size;
  const s = wrap(x/fluid.scaleX-.5,n), t = wrap(y/fluid.scaleY-.5,n);
  const col = Math.floor(s), row = Math.floor(t);
  const a = row*n+col, b = col+1===n ? a+1-n : a+1;
  const down = row+1===n ? n-n*n : n;
  const u = s-col, v = t-row;
  if (land) ground[i] = interpolate(land,a,b,a+down,b+down,u,v);
  if (bed) depth[i] = interpolate(bed,a,b,a+down,b+down,u,v);
  if (light) {
    let value = interpolate(light,a,b,a+down,b+down,u,v)*gain;
    if (fluid.climate) value *= fluid.climate.lightAt(x,y);
    if (fluid.reefs?.light) value *= fluid.reefs.light.transmission(x,y);
    sky[i] = Math.min(1,Math.max(0,value));
  }
}

function response(field, target, weight, wetOnly) {
  const value = field[0], error = target-value;
  let x = 0, y = 0;
  if (error && weight) {
    // A sample beyond the target also brackets suitable habitat. Count
    // contrast in the right direction, with a preference for nearby slopes.
    const sign = Math.sign(error);
    for (let i=0;i<8;i++) {
      if (wetOnly && ground[i+1]>=.5) continue;
      const close = Math.max(0,sign*(field[i+1]-value));
      const far = wetOnly && ground[i+9]>=.5 ? 0 : Math.max(0,sign*(field[i+9]-value));
      const contrast = 1.5*close + .5*far;
      x += dx[i]*contrast;
      y += dy[i]*contrast;
    }
    // Taper at the desired value and on flat terrain. A uniform field
    // cannot supply a bearing, even with a large unmet preference.
    const scale = weight*Math.abs(error) / Math.sqrt((error*error+.04**2)*(x*x+y*y+.065**2));
    x *= scale;
    y *= scale;
  }
  return {value,x,y};
}

export function habitatCourse(body, g, fluid, config, center) {
  if (!fluid?.size) return null;
  const light = g.sunSense && (body.lightField ?? fluid.lightField);
  const land = (g.landSense || g.waterSense) && fluid.land;
  const bed = g.waterSense && fluid.depthField;
  if (!light && !(land && g.landSense) && !bed) return null;
  const {x:cx,y:cy} = center;
  const gain = config.globalLightMultiplier ?? 1;
  sample(0,fluid,cx,cy,light,gain,bed,land);
  // Zero depth on a dry island is not shallow water.
  const water = bed && (!land || ground[0]<.5);
  if (!light && !(land && g.landSense) && !water) return null;
  for (let i=0;i<8;i++) {
    sample(i+1,fluid,cx+12*dx[i],cy+12*dy[i],light,gain,water && bed,land);
    sample(i+9,fluid,cx+HABITAT_RANGE*dx[i],cy+HABITAT_RANGE*dy[i],light,gain,water && bed,land);
  }
  const sun = light ? response(sky,g.sunTarget,g.sunWeight,false) : null;
  const shore = land && g.landSense ? response(ground,g.landTarget,g.landWeight,false) : null;
  const sea = water ? response(depth,g.waterTarget,g.waterWeight,!!land) : null;
  // Opposing preferences return unused steering to food, prey, neighbors
  // and rhythm. Aligned requests still cannot buy more than one stroke.
  let x = (sun?.x ?? 0)+(shore?.x ?? 0)+(sea?.x ?? 0);
  let y = (sun?.y ?? 0)+(shore?.y ?? 0)+(sea?.y ?? 0);
  let weight = Math.sqrt(x*x+y*y);
  if (weight>1) {
    for (const r of [sun,shore,sea]) if (r) { r.x /= weight; r.y /= weight; }
    x /= weight;
    y /= weight;
    weight = 1;
  }
  const cue = {x,y,weight,sun,land:shore,water:sea};
  body.spatialGrid?.observeHabitat?.course?.(body,cue);
  return cue.off ? null : cue;
}
