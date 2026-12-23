import { AFFINITY_RULES, AFFINITY_COLORS, affinityAt } from '../full-sim/js/classes/dyeAffinity.mjs';
import { DYE_FLOW_TICKS, dyeFlowAges } from '../full-sim/js/classes/dyeFlow.mjs';
import { DYE_LAYER, dyeColors } from './dyeField.mjs';

const colors = AFFINITY_COLORS.map(name => {
  const css = dyeColors[name];
  return { css, rgb:css.slice(1).match(/../g).map(pair => parseInt(pair,16)/255) };
});

export const showFlow = (world,layer,z) => world.rules >= AFFINITY_RULES &&
  z >= 1.5 && (layer === 0 || layer === DYE_LAYER);

// A symmetric pulse shows attraction or repulsion without implying a
// bearing. Draw short stationary ticks for idle bands on the selection.
export function showAffinity(points,tick,z,alpha,selected,quad,ctx) {
  for (const p of points) {
    if (!p.dyeAffinity || p.detached || p.radius*z < 4) continue;
    const ages = dyeFlowAges(p,tick);
    if (!selected && !ages) continue;
    let count = 0;
    for (let j=0; j<6; j++)
      if (selected ? affinityAt(p.dyeAffinity,j) : ages >> (5*j) & 31) ++count;
    const copies = count === 1 ? 3 : count < 4 ? 2 : 1;
    const r = Math.max(3/z,Math.min(7/z,p.radius*.32));
    const phase = ((tick + Math.round(3*p.radius)) % DYE_FLOW_TICKS) / DYE_FLOW_TICKS;
    let slot = 0;
    for (let j=0; j<6; j++) {
      const age = ages >> (5*j) & 31, strength = affinityAt(p.dyeAffinity,j);
      if (!strength || (!selected && !age)) continue;
      const inward = strength > 0;
      const radius = 1.18*p.radius + r*(age ? 1.3 + 1.1*(inward ? 1-phase : phase) : .83);
      const fade = alpha * (age ? 1-(age-1)/DYE_FLOW_TICKS : .83);
      for (let k=0; k<copies; ++k) {
        const a = (slot/count + k)*2*Math.PI/copies - Math.PI/2;
        const x = p.pos.x + radius*Math.cos(a), y = p.pos.y + radius*Math.sin(a);
        const turn = inward ? a+Math.PI : a;
        if (quad) quad(40,x,y,1.5*r,1.5*r,colors[j].rgb,fade,turn,r,+!!age);
        else canvasArrow(ctx,x,y,r,turn,colors[j].css,fade,!!age);
      }
      ++slot;
    }
  }
}

function canvasArrow(ctx,x,y,r,angle,color,alpha,active) {
  const u = r * Math.cos(angle), v = r * Math.sin(angle);
  const a = active ? .42 : 0;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x-a*u+.75*v,y-a*v-.75*u);
  ctx.lineTo(x+a*u,y+a*v);
  ctx.lineTo(x-a*u-.75*v,y-a*v+.75*u);
  ctx.strokeStyle = '#081223';
  ctx.lineWidth = .96*r;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = .49*r;
  ctx.stroke();
  ctx.restore();
}

export const affinityShader = `
  if(kind==40) {
    vec2 q=vec2(local.x,abs(local.y))/props.z;
    float a=.42*props.w;
    vec2 delta=vec2(-2.*a,.75);
    q.x-=a;
    float dist=length(q-delta*clamp(dot(q,delta)/dot(delta,delta),0.,1.));
    float edge=.75*aa/props.z;
    vec3 tint=mix(vec3(.03,.07,.14),color.rgb,disk(dist,.245,edge));
    frag=vec4(tint,color.a*disk(dist,.48,edge));
    return;
  }
`;
