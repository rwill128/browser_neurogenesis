// R127. A finite-volume step after food, birth and cell withdrawals.
// Half the material is mobile at any instant. The other half is in
// rapid exchange with the bed. The same local recovery target remains
// attached to the terrain. All current worlds have periodic boundaries.
export const SOLUTE_RULES = 127;
export const TRANSPORT_INTERVAL = 4;
export const MOBILE_SHARE = .5;
export const RECOVERY_INTERVAL = 12;
export const RECOVERY_SHARE = .02275;
export const SOLUTE_LIMIT = 2; // world MAX_NUTRIENT_VALUE

// Distance, in grid cells, per unit of the sum of endpoint velocities.
// A face samples the average velocity of the two neighboring cells.
const factor = Math.fround(.5 * MOBILE_SHARE * TRANSPORT_INTERVAL * 96 / 60);

// Both adjacent cells must compute exactly the same signed transfer.
// Each face can draw up to 1/4 of the donor and fill up to 1/4 of the
// receiving space. With four faces even a converging flow cannot overfill
// or empty a cell. A blocked transfer stays on the upstream side.
export function faceFlux(a,b,velocitySum) {
  const q = Math.fround(Math.fround(velocitySum) * factor);
  return q >= 0 ? Math.min(Math.fround(q*a), .25*a, .25*(SOLUTE_LIMIT-b))
    : -Math.min(Math.fround(-q*b), .25*b, .25*(SOLUTE_LIMIT-a));
}

// The CPU pass visits each face once, carrying east and south fluxes to
// the next cell. Keep the input intact until the whole step is complete.
export function carryNutrients(field, water, scratch = {}) {
  const {size:n, Vx:u, Vy:v} = water;
  const result = scratch.next ??= new Float32Array(n*n);
  const north = scratch.north ??= new Float32Array(n);
  const last = n*(n-1);
  for (let x=0; x<n; x++)
    north[x] = faceFlux(field[last+x],field[x],v[last+x]+v[x]);
  for (let start=0; start<n*n; start+=n) {
    const bottom = start===last ? 0 : start+n;
    const end = start+n-1;
    let west = faceFlux(field[end],field[start],u[end]+u[start]);
    for (let x=0; x<n; x++) {
      const i = start+x, k = bottom+x, j = i===end ? start : i+1;
      const a = field[i];
      const east = faceFlux(a,field[j],u[i]+u[j]);
      const south = faceFlux(a,field[k],v[i]+v[k]);
      const dx = Math.fround(west-east), dy = Math.fround(north[x]-south);
      result[i] = Math.max(0, Math.min(SOLUTE_LIMIT, a+Math.fround(dx+dy)));
      north[x] = south;
      west = east;
    }
  }
  field.set(result);
}

// Uses the solver's idle scratch after projection. Separate destination
// and source planes allow one writer per cell and no floating atomics.
export const soluteKernel = /* wgsl */ `
fn soluteFlux(a: f32, b: f32, velocities: f32) -> f32 {
  let q = velocities * ${factor};
  let upstream = select(b, a, q >= 0.0);
  let room = ${SOLUTE_LIMIT}.0 - select(a, b, q >= 0.0);
  let amount = min(abs(q)*upstream, 0.25 * min(upstream, room));
  return select(-amount, amount, q >= 0.0);
}

@compute @workgroup_size(8, 8)
fn carry(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let p = vec2i(id.xy);
  let i = cell(p);
  let k = neighbors(p);
  let m = cfg.size * cfg.size;
  let a = temp[i];
  let west = soluteFlux(temp[k.x], a, field[k.x]+field[i]);
  let east = soluteFlux(a, temp[k.y], field[i]+field[k.y]);
  let north = soluteFlux(temp[k.z], a, field[m+k.z]+field[m+i]);
  let south = soluteFlux(a, temp[k.w], field[m+i]+field[m+k.w]);
  temp[m+i] = clamp(a + ((west-east)+(north-south)), 0.0, ${SOLUTE_LIMIT}.0);
}
`;
