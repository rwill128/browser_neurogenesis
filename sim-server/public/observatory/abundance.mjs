import { PERIODIC_RULES, wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';
// Display only. Adjacent 200×200 windows overlap by 160 units. Sliding the
// whole window inward at a wall keeps all samples on the same area scale.
export const ABUNDANCE_LAYER = 9;
export const sampleStep = 40;
export function abundanceOverview(world, view) {
  const fit = Math.min(view.w / world.width, view.h / world.height);
  return view.z < 0.85 || view.z <= fit;
}
export const groups = ['All', 'Light', 'Food', 'Prey'];
export const gripGroups = ['All','Gripped','Sent','Washed'];
// Both maps reuse the four texture channels. Living grips can overlap:
// one animal may send on two links and wash on a third in the same tick.
export const gripBank = 4;
const activityCache = new WeakMap();
const cache = new WeakMap();

function gripMasks(world) {
  const masks=new Map();
  for(const {a,b,flow,scrubA,scrubB} of world.clasps??[]) {
    // scrubB is material removed from B by A. A positive flow leaves A.
    masks.set(a,(masks.get(a)??0)|2|(flow>0?4:0)|(scrubB>0?8:0));
    masks.set(b,(masks.get(b)??0)|2|(flow<0?4:0)|(scrubA>0?8:0));
  }
  return masks;
}

export function matchesAbundance(world,body,group) {
  const channel=group%gripBank;
  if(!channel)return true;
  if(group<gripBank)return leadingSource(body)===channel;
  return !!(abundance(world,group).masks.get(body.id)&(1<<channel));
}

// Only run on a deliberate jump. Use the very same center as the dots,
// then follow the partner on the active link, even for multiple grips.
export function nearestGrip(world,view,group) {
  if(group<=gripBank||group>=2*gripBank)return;
  const channel=group-gripBank,periodic=world.rules>=PERIODIC_RULES;
  let choice,best=Infinity;
  function offer(id,partner) {
    const body=world.living.get(id);
    if(!body||!world.living.has(partner))return;
    const p=body.getAveragePosition();
    const dx=periodic?wrapDelta(p.x-view.x,world.width):p.x-view.x;
    const dy=periodic?wrapDelta(p.y-view.y,world.height):p.y-view.y;
    const r=dx*dx+dy*dy;
    if(r<best){best=r;choice={body,partner}}
  }
  for(const r of world.clasps??[]){
    if(channel===1||(channel===2?r.flow>0:r.scrubB>0))offer(r.a,r.b);
    if(channel===1||(channel===2?r.flow<0:r.scrubA>0))offer(r.b,r.a);
  }
  return choice;
}

export function leadingSource(b) {
  const light = b.energyGainedFromPhotosynthesis ?? 0,
    food = b.energyGainedFromEating ?? 0,
    prey = b.energyGainedFromPredation ?? 0;
  if (!light && !food && !prey) return 0;
  return light >= food && light >= prey ? 1 : food >= prey ? 2 : 3;
}

function makeMap(world) {
  const width = world.width / sampleStep,
    height = world.height / sampleStep;
  const size = width * height * 4;
  const pad = world.rules >= PERIODIC_RULES ? 2 : 0;
  return {
    width,
    height,
    pad,
    sums: new Uint32Array((width + 1 + 2 * pad) * (height + 1 + 2 * pad) * 4),
    counts: new Uint32Array(size),
    pixels: new Uint8Array(size),
  };
}

// One visit per body, regardless of its cell count. Prefix sums keep the
// cost bounded even if all animals move into one corner of a giant basin.
export function abundance(world,group=0) {
  const activity=group>=gripBank;
  const store=activity?activityCache:cache;
  let field = store.get(world);
  const version = world.version ?? world.tick;
  if (!field || field.width * sampleStep !== world.width || field.height * sampleStep !== world.height ||
      !!field.pad !== (world.rules >= PERIODIC_RULES)) {
    field = makeMap(world);
    store.set(world, field);
  } else if (field.version === version) return field;
  field.marks = null;
  const { width, height, sums, counts, pixels } = field;
  const { pad } = field;
  const stride = (width + 1 + 2 * pad) * 4;
  sums.fill(0);
  const masks=field.masks=activity?gripMasks(world):null;
  const totals=field.totals=[0,0,0,0];
  for (const body of world.population) {
    let { x, y } = body.getAveragePosition();
    if (pad) {
      x = wrap(x, world.width);
      y = wrap(y, world.height);
    }
    if (!(x >= 0 && x <= world.width && y >= 0 && y <= world.height)) continue;
    const i = Math.min(width - 1, Math.floor(x / sampleStep)),
      j = Math.min(height - 1, Math.floor(y / sampleStep));
    const k = (j + pad + 1) * stride + 4 * (i + pad + 1);
    sums[k]++;
    totals[0]++;
    if(masks){
      const mask=masks.get(body.id);
      if(mask)for(let c=1;c<=3;c++)if(mask&(1<<c)){sums[k+c]++;totals[c]++}
    }else{
      const source=leadingSource(body);
      if(source){sums[k+source]++;totals[source]++}
    }
  }
  // A two-bin halo supplies wrapped 5×5 windows. Copy only the
  // perimeter before integrating, never a second population or map.
  if (pad) {
    const edge = 4 * pad;
    for (let y = 0; y < height; y++) {
      const row = (y + pad + 1) * stride + 4;
      sums.copyWithin(row, row + width * 4, row + width * 4 + edge);
      sums.copyWithin(row + width * 4 + edge, row + edge, row + edge * 2);
    }
    sums.copyWithin(stride, (1 + height) * stride, (1 + height + pad) * stride);
    sums.copyWithin((1 + height + pad) * stride, (1 + pad) * stride, (1 + 2 * pad) * stride);
  }
  for (let y = 1; y <= height + 2 * pad; y++) {
    const stop = (y + 1) * stride;
    for (let k = y * stride + 4; k < stop; k++) {
      sums[k] += sums[k - 4] + sums[k - stride] - sums[k - stride - 4];
    }
  }
  let k = 0;
  for (let y = 0; y < height; y++) {
    const a = (pad ? y : Math.max(0, Math.min(height - 5, y - 2))) * stride;
    for (let x = 0; x < width; x++) {
      const start = a + (pad ? x : Math.max(0, Math.min(width - 5, x - 2))) * 4;
      for (let j = start; j < start + 4; j++, k++) {
        const total = sums[j + 5 * stride + 20] - sums[j + 20] - sums[j + 5 * stride] + sums[j];
        counts[k] = total;
        pixels[k] = Math.min(255, total);
      }
    }
  }
  field.version = version;
  return field;
}

// Sparse patches can be a single organism. Mark its actual position so
// the whole sampling footprint isn't mistaken for the size of an animal.
// Assemble only when a filter is first requested on a particular frame.
export function sparseMembers(world, group) {
  const field = abundance(world,group);
  if (!field.marks) {
    const marks = [[], [], [], []];
    for (const body of world.population) {
      const mask=field.masks ? field.masks.get(body.id) : (1<<leadingSource(body))&14;
      if(!mask)continue;
      let { x, y } = body.getAveragePosition();
      if (field.pad) {
        x = wrap(x, world.width);
        y = wrap(y, world.height);
      }
      if (!(x >= 0 && x <= world.width && y >= 0 && y <= world.height)) continue;
      const i = Math.min(field.width - 1, Math.floor(x / sampleStep));
      const j = Math.min(field.height - 1, Math.floor(y / sampleStep));
      for(let c=1;c<=3;c++)
        if((mask&(1<<c)) && field.counts[4*(j*field.width+i)+c]<=4)marks[c].push(x,y);
    }
    field.marks = marks;
  }
  return field.marks[group%gripBank];
}

export function sampleAbundance(world, x, y,group=0) {
  const periodic = world.rules >= PERIODIC_RULES;
  if (periodic) {
    x = wrap(x, world.width);
    y = wrap(y, world.height);
  }
  if (!(x >= 0 && x <= world.width && y >= 0 && y <= world.height)) return;
  const { width, height, counts } = abundance(world,group);
  const i = periodic ? Math.floor(x / sampleStep) : Math.max(2, Math.min(width - 3, Math.floor(x / sampleStep)));
  const j = periodic ? Math.floor(y / sampleStep) : Math.max(2, Math.min(height - 3, Math.floor(y / sampleStep)));
  const k = (j * width + i) * 4;
  return { x: (i - 2) * sampleStep, y: (j - 2) * sampleStep, totals: counts.slice(k, k + 4) };
}

// The GPU samples counts between the fixed windows. Canvas uses the
// same scale and stops at the window centers, then interpolates colors.
export const levels = [0, 1, 4, 12, 32, 80];
export const shades = ['#071125', '#224274', '#156e94', '#29ad9e', '#abe58e', '#fff0a9'];
const rgb = shades.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const colors = Array.from({ length: levels.at(-1) + 1 }, (_, n) => {
  const k = levels.findIndex((level, j) => j > 0 && n <= level);
  const t = (n - levels[k - 1]) / (levels[k] - levels[k - 1]);
  return [...rgb[k - 1].map((v, j) => Math.round(v + (rgb[k][j] - v) * t)), 255];
});
export function paintAbundance(field, group, target) {
  const maximum = colors.length - 1;
  const channel=group%gripBank;
  for (let i = 0; i < target.length; i += 4) {
    const n=field.counts[i+channel];
    target.set(colors[Math.min(maximum,n)],i);
    if(group>gripBank&&!n){
      const v=Math.min(1,field.counts[i]/12);
      target[i]+=Math.round(19*v);
      target[i+1]+=Math.round(21*v);
      target[i+2]+=Math.round(23*v);
    }
  }
}
export const abundanceShader = `
uniform sampler2D abundanceMap;
uniform int dietGroup;
vec3 abundanceColor(vec2 uv){
  vec4 counts=texture(abundanceMap, uv)*255.;
  float count=counts[dietGroup%4];
  vec3 c=vec3(${rgb[0].join(',')})/255.;
  ${levels
    .slice(1)
    .map(
      (n, i) =>
        'c=mix(c,vec3(' +
        rgb[i + 1].join(',') +
        ')/255.,clamp((count-' +
        levels[i] +
        '.)/' +
        (n - levels[i]) +
        '.,0.,1.));',
    )
    .join('\n  ')}
  if(dietGroup>4)c+=(vec3(19.,21.,23.)/255.)*min(1.,counts.r/12.)*max(0.,1.-count);
  float height=count*.25;
  float delta=fwidth(height);
  float d=abs(fract(height+.5)-.5);
  float line=(1.-smoothstep(.01,.01+max(.0001,delta),d))*smoothstep(.002,.018,delta)*(1.-smoothstep(.18,.5,delta));
  return c+vec3(.085,.13,.15)*line*step(.5,height);
}
`;
