import { LINK_RULES, linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { HIT_TICKS } from './linkPacket.mjs';

export const showLinkTissue = (layer,z,rules) => layer === 0 && z > .38 && rules >= LINK_RULES;

// At world scale the pores and serrations would overlap the cells.
// Keep the existing thin strand, colored by its strongest live surface.
export const linkColors = ['#ffd479','#b4fa58','#549bff','#ff763b','#fc63da'];
export function compactLinkColor(s) {
  if (s.girth === undefined || s.detached) return;
  const mouth = s.mouth ?? 0, coat = s.coat ?? s.armor ?? 0;
  const strength = Math.max(mouth, coat, s.photo ?? 0, s.barb ?? 0);
  if (!(strength > 0)) return;
  if (strength === mouth) return linkColors[0];
  if (strength === s.photo) return linkColors[1];
  if (strength === coat) return linkColors[2];
  return linkColors[s.venomStock > 0 ? 4 : 3];
}

// Four five-bit strengths and a venom flag fit in one highp instance
// float. Keep the organism's tint available for the underlying fiber.
const bits = x => x > 0 ? Math.max(1, Math.round(31*x)) : 0;
const cutColor = [1,.76,.34], stingColor = [.99,.40,.91], feedColor = [1,.83,.47];

export function showLinks(springs, z, tick, tint, alpha, quad, ctx) {
  for (const s of springs) {
    if (s.girth === undefined || s.detached) continue;
    const a = s.p1.pos, b = s.p2.pos;
    const dx = b.x-a.x, dy = b.y-a.y;
    const distance = Math.hypot(dx,dy);
    const half = .5*(distance - s.p1.radius - s.p2.radius);
    const mouth = s.mouth ?? 0;
    const cut = tick-s.cutTick, sting = tick-s.stingTick, feed = mouth > 0 ? tick-s.feedTick : NaN;
    if (half <= 0 && !(cut < HIT_TICKS || sting < HIT_TICKS || feed < HIT_TICKS)) continue;
    const angle = Math.atan2(dy,dx);
    const coat = s.coat ?? s.armor, stock = s.venomStock ?? 0;
    // Give colored surfaces a readable stroke at ordinary zoom. Stay
    // inside each end cell and resolve the physical radius up close.
    const tissue = coat > 0 || s.photo > 0 || s.barb > 0 || mouth > 0;
    const r = Math.max(.58/z, linkRadius(s),
      tissue ? Math.min(1.45/z,.49*Math.min(s.p1.radius,s.p2.radius)) : 0);
    if (half > 0) {
      const t = (s.p1.radius+half)/distance;
      const x = a.x+dx*t, y = a.y+dy*t;
      if (quad) quad(37,x,y,half,r+1/z,tint,alpha,angle,r,
        bits(s.photo) + 32*bits(coat) + 1024*bits(s.barb) + 32768*bits(mouth) + (stock > 0 ? 1048576 : 0));
      else canvasLink(ctx,x,y,angle,half,r,tint,s.photo,coat,s.barb,stock,mouth,z);
    }
    // Show the contact point even on a very short or folded span. The
    // fray beneath it stays attached to the last fiber wound after it fades.
    if (cut >= 0 && cut < HIT_TICKS) {
      hit(quad,ctx,angle,a.x+dx*s.cutAt,a.y+dy*s.cutAt,r,z,alpha,cut,false);
    }
    if (sting >= 0 && sting < HIT_TICKS) {
      hit(quad,ctx,angle,a.x+dx*s.stingAt,a.y+dy*s.stingAt,r,z,alpha,sting,true);
    }
    if (feed >= 0 && feed < HIT_TICKS) {
      swallow(quad,ctx,a.x+dx*s.feedAt,a.y+dy*s.feedAt,r,z,alpha,feed);
    }
  }
}

function swallow(quad,ctx,x,y,r,z,alpha,age) {
  const fade = 1-age/HIT_TICKS;
  const size = r + (1+4*fade)/z;
  if (quad) return quad(41,x,y,size+1/z,size+1/z,feedColor,alpha*fade,0,size);
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.beginPath();
  ctx.arc(x,y,.8*size,0,2*Math.PI);
  ctx.lineWidth = Math.max(.16*size,1/z);
  ctx.strokeStyle = '#ffd479';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x,y,.36*size,0,2*Math.PI);
  ctx.fillStyle = '#fffde8';
  ctx.fill();
  ctx.restore();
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

function canvasLink(ctx,x,y,angle,half,r,tint,photo,coat,barb,stock,mouth,z) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  const tip = stock > 0 ? '#fc63da' : '#ff763b';
  ctx.fillStyle = photo > 0 ? '#b4fa58' : mouth > 0 ? '#ffd479' :
    coat > 0 ? '#398bff' : barb > 0 ? tip : tint;
  ctx.fillRect(-half,-r,2*half,2*r);
  if (mouth > 0) {
    const n = Math.max(1,Math.floor(half/(1.65*r))), w = half/n;
    const width = photo > 0 ? .68*w : w;
    for (let i=0; i<n; ++i) {
      const u = -half+(2*i+1)*w;
      ctx.fillStyle = '#ffd479';
      ctx.beginPath();
      ctx.ellipse(u,0,width,r,0,0,2*Math.PI);
      ctx.fill();
      if (r*z > 1.1) {
        ctx.fillStyle = '#060c19';
        ctx.beginPath();
        ctx.ellipse(u,0,width*.62,r*(.26+.22*mouth),0,0,2*Math.PI);
        ctx.fill();
      }
    }
  }
  if (coat > 0) {
    ctx.fillStyle = photo > 0 || mouth > 0 ? '#398bff' : '#78d8ff';
    const rim = r*(.23+.22*coat);
    ctx.fillRect(-half,-r,2*half,rim);
    ctx.fillRect(-half,r-rim,2*half,rim);
  }
  if (barb > 0) {
    const n = Math.max(1,Math.floor(half/r)), w = half/n;
    ctx.fillStyle = coat > 0 || photo > 0 || mouth > 0 ? tip : '#fff4ad';
    ctx.beginPath();
    for (let i=0; i<n; ++i) for (let side=-1; side<=1; side+=2) {
      const u = -half+(2*i+1)*w;
      ctx.moveTo(u-w,side*r);
      ctx.lineTo(u,side*r*(.54-.30*barb));
      ctx.lineTo(u+w,side*r);
    }
    ctx.fill();
  }
  ctx.restore();
}

export const linkShader = `
  if(kind==37) {
    float r=props.z, y=local.y/r, v=abs(y), edge=.75*aa/r;
    highp int bits=int(props.w);
    float photo=float(bits&31)/31., coat=float((bits>>5)&31)/31.;
    float barb=float((bits>>10)&31)/31., mouth=float((bits>>15)&31)/31.;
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
    if(mouth>0.) {
      float pores=max(1.,floor(bounds.x/(1.65*r)));
      float u=abs(fract((local.x/bounds.x+1.)*.5*pores)*2.-1.);
      if(photo>0.) u/=.68;
      float lip=length(vec2(u,y));
      vec3 amber=mix(vec3(1.,.70,.23),vec3(1.,.95,.64),band(lip-.56,.09,edge));
      float throat=length(vec2(u/.62,y/(.26+.22*mouth)));
      amber=mix(amber,vec3(.024,.047,.10),detail*disk(throat,1.,edge));
      c=mix(c,amber,photo>0. ? disk(lip,1.,edge*.52) : 1.);
    }
    if(coat>0.) {
      vec3 blue=mix(vec3(.10,.37,.96),vec3(.52,.87,1.),band(v-.82,.08,edge*.42));
      float rim=1.-disk(v,.77-.22*coat,edge*.54);
      if(photo==0. && mouth==0.) rim=max(rim,.68+.32*coat);
      c=mix(c,blue,rim);
    }
    if(barb>0.) {
      // Teeth mark a continuous barbed surface. A mixed link keeps
      // the center open to show the other tissue between its teeth.
      float tooth=1.-along;
      bool bare=mouth==0. && photo==0. && coat==0.;
      if(bare) width-=detail*.38*along;
      float bite=disk(1.-v,(.46+.30*barb)*tooth,.48*edge);
      if(bare) bite=max(bite,.70+.30*barb);
      vec3 tip=bits>=1048576 ? vec3(1.,.27,.78) : vec3(1.,.42,.16);
      tip+=vec3(.0,.42,.20)*tooth*detail*band(v-.88,.09,edge);
      c=mix(c,tip,bite);
    }
    float cover=disk(v,width,edge);
    if(compressSkin) cover*=1.-.8*texelFetch(surfaces,ivec2(gl_FragCoord.xy),0).b;
    frag=vec4(c,color.a*cover);
    return;
  }
  if(kind==41) {
    float u=d/props.z, edge=.65*aa/props.z;
    float core=disk(u,.36,edge), rim=band(u-.80,max(.08,edge),edge);
    frag=vec4(mix(color.rgb,vec3(1.,.99,.92),core),color.a*max(core,rim));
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
