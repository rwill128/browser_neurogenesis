// The droplet area follows stored dye. A puncture folds the upper lip
// down and splits it open. Only payment of the wall debt closes that gap.
export const reservoirShader = `
  if(kind==32) {
    vec2 p=local/bounds.x;
    float a=.7*aa/bounds.x, tear=sqrt(props.w);
    float radius=.735*sqrt(props.z), edge=length(p);
    float fold=1.-abs(fract(2.6*p.x+.38)*4.-2.);
    float lip=p.y+.97-tear*(.95+.13*fold-.23*p.x);
    float split=max(abs(p.x)-.70*tear,lip);
    float wall=min(.894-edge,split);
    vec3 plum=vec3(.23,.025,.135), dark=vec3(.057,.014,.086);
    vec3 ink=mix(dark,plum,disk(edge,.85,a));
    if(radius>0.) {
      vec2 u=p-vec2(0.,(.735-radius)*.63);
      float q=length(u);
      float shine=disk(length(u+radius*vec2(.37,.45)),radius*.19,a);
      vec3 dye=color.rgb*(1.13-.35*q/radius-.25*u.y/radius);
      dye+=vec3(.22,.32,.37)*band(q-.9*radius,.026,a)+.64*shine;
      ink=mix(ink,dye,disk(q,radius,a));
    }
    vec3 pink=vec3(.99,.27,.62)+vec3(.18,.36,.24)*band(wall+.021,.017,a);
    ink=mix(ink,pink,band(wall,.073,a));
    ink=mix(ink,dark,disk(split,-.067,a));
    frag=vec4(ink,color.a*disk(edge,.96,a));
    return;
  }
`;

export function reservoirOpacity(p, z) {
  return Math.min(1, (p.radius * z - 2) / 4);
}

export function canvasReservoir(ctx, p, { fill, torn, rgb }, z) {
  const opacity = reservoirOpacity(p, z);
  if (!(opacity > 0)) return;
  const r = p.radius * .75, t = Math.sqrt(torn);
  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);
  ctx.scale(r, r);
  ctx.globalAlpha *= opacity;
  function disk(x, y, radius, ink) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2*Math.PI);
    ctx.fillStyle = ink;
    ctx.fill();
  }
  disk(0, 0, .96, '#280920');
  if (fill) {
    const radius = .735 * Math.sqrt(fill), y = (.735-radius)*.63;
    disk(0, y, radius, 'rgb(' + rgb.map(c => Math.round(c*255)).join(',') + ')');
    disk(-.37*radius, y-.45*radius, .19*radius, '#ffffffaf');
  }
  const gap = Math.asin(.7*t/.89), top = -Math.PI/2;
  function lip() {
    for (let i=-3; i<=3; i++) ctx.lineTo(i*t*.2, -.89+t*(.93+.11*(i%2 ? 1 : -1)-.04*i));
    ctx.closePath();
  }
  if (t) {
    ctx.beginPath();
    ctx.arc(0, 0, .89, top+gap, top-gap, true);
    lip();
    ctx.fillStyle = '#140621';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, .89, top+gap, top-gap+2*Math.PI);
  if (t) lip();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#f34b9b';
  ctx.lineWidth = .15;
  ctx.stroke();
  ctx.strokeStyle = '#ffb9d8';
  ctx.lineWidth = .046;
  ctx.stroke();
  ctx.restore();
}
