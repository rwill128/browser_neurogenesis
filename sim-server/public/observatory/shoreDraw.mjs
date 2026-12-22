// One stationary, periodic map. Use the grounded fraction that governs
// traction for the waterline, and actual elevation for the shaded relief.
// The shader samples between cell centres on the same grid as the solver.
export function shoreTexture({ land, elevation }) {
  const pixels = new Uint8ClampedArray(2 * land.length);
  for (let i = 0, j = 0; i < land.length; i++) {
    pixels[j++] = 255 * land[i];
    pixels[j++] = 127.5 * (1 + elevation[i]);
  }
  return pixels;
}

// Canvas fallback. Tint the depth raster in place, then let the same
// regional sky darken land and water together. Keep diagnostic maps raw.
export function paintShore({ size: n, land, elevation }, pixels) {
  for (let i = 0, j = 0; i < land.length; i++, j += 4) {
    const h = elevation[i], g = land[i];
    if (h <= -.20 && !g) continue;
    if (g < .5) {
      const shallows = Math.max(0, Math.min(1, 1 + h * 5));
      pixels[j] += 37 * shallows + 132 * g;
      pixels[j+1] += 74 * shallows + 97 * g;
      pixels[j+2] += 66 * shallows + 68 * g;
    } else {
      const x = i % n, y = (i-x) / n;
      const nw = ((y+n-1)%n)*n + (x+n-1)%n;
      const se = ((y+1)%n)*n + (x+1)%n;
      const slope = elevation[se] - elevation[nw];
      const shade = 19 * slope / (.18 + Math.abs(slope));
      const sand = Math.max(0, 1 - h * 6);
      const stone = Math.max(0, h - .28);
      pixels[j] = 49 + 119 * sand + 44 * stone + shade;
      pixels[j+1] = 59 + 75 * sand + 12 * stone + shade;
      pixels[j+2] = 42 + 47 * sand + 26 * stone + shade;
    }
  }
}

export const shoreShader = `
uniform sampler2D shoreMap;
uniform bool tidelands;
vec3 shoreline(vec2 uv, vec3 water, float light, float ambient, float fog, out float grounded) {
  vec2 bed=texture(shoreMap,uv).rg;
  float g=bed.r, h=bed.g*2.-1.;
  grounded=smoothstep(.16,.5,g);
  float aa=clamp(.62*fwidth(g),.001,.38);
  if(h<=-.20 && g==0.) return water;
  // Relief facing the light in the upper left. Measure a whole terrain
  // sample on each side, independent of the camera and pixel density.
  vec2 stepUV=1./vec2(textureSize(shoreMap,0));
  float rise=2.*(texture(shoreMap,uv+stepUV).g-texture(shoreMap,uv-stepUV).g);
  float slope=rise/(.18+abs(rise));
  // Dry material has no drifting particles. Its grain and color stay
  // fixed as currents turn or the observer seeks through a recording.
  float detail=smoothstep(.34,1.2,camera.z);
  float near=smoothstep(1.,4.,camera.z);
  float grit=seaNoise(uv,.35,3.);
  float fleck=seaNoise(uv,1.54,7.)-.5;
  float stone=seaNoise(uv,.084,grit*.34);
  float loam=seaNoise(uv,.024,.76*stone);
  float grainy=(grit-.5)*detail+fleck*.55*near;
  float dapple=(loam-.5)+.65*(stone-.5)+.68*grainy;
  vec3 soil=mix(vec3(.096,.179,.14),vec3(.286,.227,.150),smoothstep(.06,.55,h+dapple*.26));
  soil=mix(soil,vec3(.32,.28,.236),smoothstep(.38,.72,h+dapple*.22));
  soil+=vec3(.125,.129,.080)*dapple+vec3(.045,.052,.018)*light;
  // Broad banks of damp soil give way to a finer, lighter strand.
  float beach=1.-smoothstep(.002,.126,h-.060*dapple);
  vec3 strand=mix(vec3(.41,.287,.179),vec3(.68,.552,.35),stone+.48*grainy);
  strand-=vec3(.096,.075,.057)*band(g-.55,.03,.16);
  soil=mix(soil,strand,beach);
  soil+=vec3(.14,.117,.079)*slope;
  // Paired highlights and shadow on stationary grains. Fade out before
  // they alias into the same scale as edible particles.
  float gritLight=grain(pos+.07,.82,0.,.245)-grain(pos-.07,.82,0.,.275);
  soil+=vec3(.175,.154,.108)*gritLight*near;
  float shoal=smoothstep(-.20,.0,h);
  vec3 shallows=mix(water,vec3(.082,.464,.457)*ambient,shoal*(.56+.3*fog));
  shallows+=vec3(.112,.202,.133)*g*ambient;
  vec3 col=mix(shallows,soil*ambient,smoothstep(.494-aa,.506+aa,g));
  // The foam breaks up just offshore. Only the reflections animate.
  // Measure the transition in the same grounded fraction as the feet.
  float froth=clamp(.49+.95*grainy+.45*(stone-.5),0.,1.);
  float width=.015+.05*froth;
  float crest=band(g-.482,.002,width+aa);
  float lace=band(g-.385+.05*froth,0.,.009+.026*froth+aa);
  float sparkle=.92+.08*sin(time*2.+stone*13.);
  float glint=.69*crest+lace*.59*froth*detail;
  col=mix(col,vec3(.78,.965,.825)*ambient,glint*(.56+.58*froth)*sparkle);
  return col;
}
`;
