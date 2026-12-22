import { images } from './viewImages.mjs';

// Cells are normally drawn over the teeth. Bring just the short portion
// caught between two lips of the victim's torn coating to the surface.
export const embeddedShader = `
  if(kind==31 || kind==34) {
    // In a barb, the neck retains its entry width. Fold the tissue
    // farther back only where the engaged chord overhangs that neck.
    bool barb=kind==34;
    float unit=barb ? bounds.x/2.4 : props.z;
    float neck=props.z/unit, chord=props.w/unit;
    vec2 p=local/unit;
    float edge=.68*aa/unit, depth=barb ? max(0.,chord-neck) : sqrt(props.w);
    float side=sign(p.y), v=abs(p.y);
    float tip=.10+.56*depth;
    float shaft=length(vec2(p.x-clamp(p.x,-1.1,tip),p.y));
    float width=.51-.13*p.x;
    if(barb) {
      shaft=length(vec2(p.x-clamp(p.x,-1.23,.16),p.y));
      width=mix(neck,max(neck,chord),smoothstep(.02,.16,p.x));
    }
    float deep=.19+.7*depth;
    float u=clamp((v-.24)/1.43,0.,1.);
    float fold=.56-(1.-u*u)*(deep+.15*side)-.18*sin(u*5.);
    float inner=barb ? neck+.085 : .32;
    float skin=length(vec2(p.x-fold,v-clamp(v,inner,1.55+.16*side)));
    float thickness=.16+.32*(1.-u)+.06*depth+.06*sin(14.*u+side);
    float rim=disk(skin,thickness,edge);
    float dark=min(shaft-width,skin-thickness);
    float glint=band(p.y+.19,.043,edge);
    vec3 red=mix(vec3(.40,.025,.09),vec3(1.,.23,.17),disk(v,.18,.42+edge));
    red+=vec3(.54,.39,.36)*glint+.13*cos(14.*p.x)*disk(v,.31,.13+edge);
    vec3 ink=mix(vec3(.11,.025,.08),red,disk(shaft,width,edge));
    vec3 cuff=color.rgb*(.47+.61*disk(skin,.12,.22+edge));
    cuff+=vec3(.95,.46,.2)*band(p.x-fold+thickness*.74,.06,edge)*(1.-u);
    cuff+=.44*band(p.x-fold-.03,.038,edge);
    ink=mix(ink,cuff,rim);
    float blend=smoothstep(-1.64,-.78,p.x)*(1.-smoothstep(1.39,1.84,v));
    frag=vec4(ink,color.a*disk(dark,.095,edge+.07)*blend);
    return;
  }
`;

export function canvasEmbedded(ctx, frame, { x, y, unit, depth, color, angle, alpha, shaft, chord }) {
  const pad = unit * 2.4;
  images(frame, x-pad, y-pad, x+pad, y+pad, (dx, dy) => {
    ctx.save();
    ctx.translate(x + dx, y + dy);
    ctx.rotate(angle);
    ctx.scale(unit, unit);
    ctx.globalAlpha *= alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const h = shaft ? Math.max(0, chord-shaft)/unit : Math.sqrt(depth);
    const neck = shaft ? shaft/unit : .435;
    function stroke(tint, width) {
      ctx.lineWidth = width;
      ctx.strokeStyle = tint;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-.96, 0);
    ctx.lineTo(shaft ? .16 : .1 + .56*h, 0);
    stroke('#290918', 2*neck + .31);
    stroke('#ee303f', 2*neck);
    stroke('#ffb499', .18);
    if (h > 0 && shaft) {
      ctx.beginPath();
      ctx.arc(.16, 0, chord/unit, -Math.PI/2, Math.PI/2);
      ctx.fillStyle = '#ee303f';
      ctx.fill();
    }
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(.37 - .7*h - .15*side, (shaft ? neck+.085 : .32)*side);
      ctx.quadraticCurveTo(-.7*h, 1.08*side, .56, 1.55*side + .16);
      stroke('#330f25', .82);
      stroke(color, .55);
      stroke('#ffe4bd', .16);
    }
    ctx.restore();
  });
}
