import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { HIT_TICKS } from './linkPacket.mjs';

// Four six-bit channels fit exactly in one highp instance float. Leave
// the organism's tint available for the fiber under the living surface.
const bits = x => x > 0 ? Math.max(1, Math.round(63*x)) : 0;
const cutColor = [1,.76,.34], stingColor = [.99,.40,.91];

export function showLinks(springs, z, tick, tint, alpha, quad, ctx) {
  for (const s of springs) {
    if (s.girth === undefined || s.detached) continue;
    const a = s.p1.pos, b = s.p2.pos;
    const dx = b.x-a.x, dy = b.y-a.y;
    const distance = Math.hypot(dx,dy);
    const half = .5*(distance - s.p1.radius - s.p2.radius);
    const cut = tick-s.cutTick, sting = tick-s.stingTick;
    if (half <= 0 && !(cut < HIT_TICKS || sting < HIT_TICKS)) continue;
    const angle = Math.atan2(dy,dx);
    const r = Math.max(.58/z, linkRadius(s));
    if (half > 0) {
      const t = (s.p1.radius+half)/distance;
      const x = a.x+dx*t, y = a.y+dy*t;
      const coat = s.coat ?? s.armor, stock = s.venomStock ?? 0;
      if (quad) quad(37,x,y,half,r+1/z,tint,alpha,angle,r,
        bits(s.photo) + 64*bits(coat) + 4096*bits(s.barb) + 262144*bits(stock));
      else canvasLink(ctx,x,y,angle,half,r,tint,s.photo,coat,s.barb,stock);
    }
    // Show the contact point even on a very short or folded span. The
    // fray beneath it stays attached to the last fiber wound after it fades.
    if (cut >= 0 && cut < HIT_TICKS) {
      hit(quad,ctx,angle,a.x+dx*s.cutAt,a.y+dy*s.cutAt,r,z,alpha,cut,false);
    }
    if (sting >= 0 && sting < HIT_TICKS) {
      hit(quad,ctx,angle,a.x+dx*s.stingAt,a.y+dy*s.stingAt,r,z,alpha,sting,true);
    }
  }
}

function hit(quad,ctx,angle,x,y,r,z,alpha,age,sting) {
  const fade = 1-age/HIT_TICKS;
  const size = (r + 2.4/z) * ((sting ? 2.5 : 1.9) - .76*fade);
  const tilt = angle + (sting ? .65 : -.65);
  if (quad) return quad(38,x,y,size,size,sting ? stingColor : cutColor,
    alpha*fade,tilt,size,.58/z);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(tilt);
  ctx.globalAlpha *= fade;
  ctx.beginPath();
  ctx.moveTo(0,-size);
  ctx.lineTo(.23*size,0);
  ctx.lineTo(0,size);
  ctx.lineTo(-.23*size,0);
  ctx.closePath();
  ctx.lineWidth = 1/z;
  ctx.strokeStyle = sting ? '#fc66e8' : '#ffc257';
  ctx.stroke();
  ctx.fillStyle = '#fffde8';
  ctx.fill();
  ctx.restore();
}

function canvasLink(ctx,x,y,angle,half,r,tint,photo,coat,barb,stock) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.fillStyle = tint;
  ctx.fillRect(-half,-r,2*half,2*r);
  if (coat > 0) {
    ctx.fillStyle = '#398bff';
    ctx.fillRect(-half,-r,2*half,2*r);
    ctx.fillStyle = tint;
    const core = r*(.77-.47*coat);
    ctx.fillRect(-half,-core,2*half,2*core);
  }
  if (barb > 0) {
    const n = Math.max(1,Math.floor(half/r)), w = half/n;
    ctx.fillStyle = stock > 0 ? '#fc63da' : '#ff763b';
    ctx.beginPath();
    for (let i=0; i<n; ++i) for (let side=-1; side<=1; side+=2) {
      const u = -half+(2*i+1)*w;
      ctx.moveTo(u-w,side*r);
      ctx.lineTo(u,side*r*(.54-.30*barb));
      ctx.lineTo(u+w,side*r);
    }
    ctx.fill();
  }
  if (photo > 0) {
    const core = r*(.22+.52*photo);
    ctx.fillStyle = '#b4fa58';
    ctx.fillRect(-half,-core,2*half,2*core);
  }
  ctx.restore();
}

export const linkShader = `
  if(kind==37) {
    float r=props.z, y=local.y/r, v=abs(y), edge=.75*aa/r;
    highp int bits=int(props.w);
    float photo=float(bits&63)/63., coat=float((bits>>6)&63)/63.;
    float barb=float((bits>>12)&63)/63., stock=float(bits>>18)/63.;
    float n=max(1.,floor(bounds.x/r));
    float along=abs(fract((local.x/bounds.x+1.)*.5*n)*2.-1.);
    float detail=smoothstep(.7,2.1,r*camera.w);
    float width=1.;
    vec3 c=color.rgb*(.8-.24*y)+.20*band(y+.45,.04,edge);
    if(photo>0.) {
      float seed=length(vec2(along,y*1.35));
      vec3 leaf=mix(vec3(.15,.68,.29),vec3(.82,1.,.26),disk(seed,.67,.14));
      vec3 green=mix(vec3(.66,.94,.22),leaf,detail);
      c=mix(c,green,(.78+.22*photo)*disk(v,.80+.20*photo,edge*.45));
    }
    if(coat>0.) {
      vec3 blue=mix(vec3(.10,.37,.96),vec3(.52,.87,1.),band(v-.82,.05,edge*.42));
      float rim=mix(.42+.4*coat,1.-disk(v,.77-.47*coat,edge*.54),detail);
      c=mix(c,blue,rim);
    }
    if(barb>0.) {
      // The teeth indicate a continuous barbed surface. They fit inside
      // its contact radius and don't create fictitious reach or blind spots.
      float tooth=1.-along;
      width-=detail*.38*along;
      float bite=mix(.46+.48*barb,disk(1.-v,(.46+.30*barb)*tooth,.48*edge),detail);
      vec3 tip=stock>0. ? vec3(1.,.27,.78) : vec3(1.,.42,.16);
      tip+=vec3(.0,.42,.20)*tooth*detail*band(v-.88,.09,edge);
      c=mix(c,tip,bite);
    }
    float cover=disk(v,width,edge);
    if(compressSkin) cover*=1.-.8*texelFetch(surfaces,ivec2(gl_FragCoord.xy),0).b;
    frag=vec4(c,color.a*cover);
    return;
  }
  if(kind==39) {
    // Each recoiling strand ends in a fine, bright point.
    float t=.5+.5*local.x/max(.0001,bounds.x);
    float width=props.z*(.66-.60*t*t);
    vec3 tip=mix(color.rgb*vec3(.85,.58,.46),color.rgb,smoothstep(.0,.55,t));
    tip=mix(tip,vec3(1.,.95,.65),smoothstep(.65,1.,t));
    frag=vec4(tip,disk(abs(local.y),max(.42*aa,width),aa*.72)*color.a);
    return;
  }
  if(kind==38) {
    vec2 p=abs(local)/props.z;
    float q=4.*p.x+p.y;
    float flare=disk(q,1.,2.*props.w/props.z);
    frag=vec4(mix(color.rgb,vec3(1.,.99,.92),flare),color.a*max(flare,.62*disk(d/props.z,.54,.46)));
    return;
  }
`;
