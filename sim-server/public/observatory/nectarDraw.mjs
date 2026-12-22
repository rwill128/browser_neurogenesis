// Drops swell into one another along the outside edge of the leaf,
// leaving the green tissue visible inside. Both backends use the same
// sites. A paid mouthful appears in the aperture instead.
const beads = [
  [-.76, -.32, .108], [-.59, -.56, .17], [-.31, -.72, .235],
  [.07, -.81, .19], [.48, -.65, .278], [.73, -.34, .152],
  [.84, -.08, .095], [.77, .31, .12],
];
const drops = beads.map(([x,y,r]) =>
  `nectarDrop(p-vec2(${x},${y}),${r}*size,q,gloss);`).join('\n      ');

export const nectarShader = `
void nectarDrop(vec2 v, float r, inout float q, inout float gloss) {
  float f=length(v)-r;
  float h=max(.44*r-abs(q-f),0.);
  q=min(q,f)-h*h/(1.76*r);
  gloss=max(gloss,disk(length(v+r*vec2(.36,.44)),r*.19,.16*r));
}
vec4 nectar(vec2 p, float amount, float a) {
  float size=sqrt(abs(amount)), q=2., gloss=0.;
  if(amount<0.) {
    nectarDrop(p,.48*size,q,gloss);
  } else {
    ${drops}
  }
  vec3 gold=mix(vec3(.99,.43,.035),vec3(1.,.90,.23),disk(q,-.05*size,.11*size));
  gold+=vec3(.16,.22,.35)*band(q+.026*size,.012*size,a);
  gold=mix(gold,vec3(1.,1.,.88),gloss);
  vec3 ink=mix(vec3(.23,.095,.027),gold,disk(q,0.,a));
  return vec4(ink,disk(q,.036*size,a));
}
`;

export function nectarOpacity(p, mark, z) {
  const pixels = p.radius*z;
  return Math.max(0, Math.min(1,(pixels-2)/4,pixels*Math.sqrt(Math.abs(mark)/255)*.34));
}

export function canvasNectar(ctx, p, mark, z) {
  const opacity = nectarOpacity(p,mark,z);
  if (!opacity) return;
  ctx.save();
  ctx.translate(p.pos.x,p.pos.y);
  ctx.scale(p.radius,p.radius);
  ctx.globalAlpha *= opacity;
  const size = Math.sqrt(Math.abs(mark)/255);
  const drops = mark < 0 ? [[0,0,.48]] : beads;
  for (const [extra, color] of [[.036,'#422108'], [0,'#f99512'], [-.04,'#ffdb37']]) {
    ctx.beginPath();
    for (const [x,y,r] of drops) {
      const radius = (r+extra)*size;
      ctx.moveTo(x+radius,y);
      ctx.arc(x,y,radius,0,Math.PI*2);
    }
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.fillStyle = '#ffffdf';
  for (const [x,y,r] of drops) {
    ctx.beginPath();
    ctx.arc(x-.36*r*size,y-.44*r*size,.19*r*size,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}
