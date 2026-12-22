import { palette } from './pigment.mjs';
import { BLEACHED, validRemnantIndex } from './remnantView.mjs';

// No separate sprite lifetime or trajectory. Food shrinks as it is eaten
// and its torn membrane erodes as the particle decays. At long range the
// standard food mark underneath stays visible throughout the transition.
export function remnantPose(p, z) {
  if (!validRemnantIndex(p.remnant) || !(p.remains || p.detritusEnergy > 0)) return;
  const life = Math.fround(p.life), size = Math.fround(p.size);
  if (!(life > BLEACHED && life <= 1 && size > 0 && size * z > .75)) return;
  const fresh = (life - BLEACHED) / (1 - BLEACHED);
  const r = size * (.25 + .75 * Math.sqrt(fresh));
  const alpha = Math.min(1, fresh * 3.5, (size * z - .75) * .8);
  return { x: p.pos.x, y: p.pos.y, r, fresh, alpha, color: palette[p.remnant],
    angle: 2.399963 * p.remnant + 2.1 * size };
}

export function canvasRemnant(ctx, dx, dy, pose) {
  const { x, y, r, fresh, alpha, color, angle } = pose;
  ctx.save();
  ctx.translate(x + dx, y + dy);
  ctx.rotate(angle);
  ctx.scale(r, r);
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16;
    const scallop = .85 + .07 * Math.sin(5 * a) + .08 * Math.sin(9 * a)
      - .16 * Math.max(0, Math.sin(13 * a)) ** 2;
    ctx.lineTo(scallop * Math.cos(a), scallop * Math.sin(a));
  }
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-.17, -.1, .58 - fresh * .18, 0, 2 * Math.PI);
  ctx.fillStyle = '#261829';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-1, .33);
  ctx.lineTo(-.4, -.05);
  ctx.lineTo(.35, .04);
  ctx.lineTo(1, -.34);
  ctx.lineWidth = .27;
  ctx.strokeStyle = '#261829';
  ctx.stroke();
  ctx.fillStyle = '#ffe187';
  for (const [u, v, radius] of [[.11, -.09, .19], [.34, .1, .09], [-.48, .12, .08]]) {
    ctx.beginPath();
    ctx.arc(u, v, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

// Keep a scalloped edge of parent pigment around exposed gold food.
// The missing wedge, open cavity and loose grains distinguish this from
// a living organ or a dormant seed even with motion paused.
export const remnantShader = `
  if(kind==30) {
    vec2 p=local/props.z;
    float fresh=props.w, edge=.72*aa/props.z;
    float a=atan(p.y,p.x+.00001);
    float nick=max(0.,sin(13.*a));
    float rim=.85+.07*sin(5.*a)+.08*sin(9.*a)-.16*nick*nick;
    float r=length(p);
    float contour=disk(r,rim,edge);
    float hollow=disk(length(p+vec2(.17,.1)),.58-.18*fresh,edge);
    float crack=band(p.y+.3*p.x-.11*sin(6.*p.x),.14,edge);
    float shell=contour*(1.-max(hollow,crack));
    float fleck=noise(12.*p);
    vec3 skin=color.rgb*(.47+.51*fleck-.27*p.y+.13*sin(11.*a));
    skin+=.24*band(r-rim+.09,.052,edge);
    vec3 ink=mix(vec3(.057,.033,.076)+.21*color.rgb*fleck,skin,shell);
    float crumbs=max(disk(length(p-vec2(.11,-.09)),.19,.08+edge),
      max(disk(length(p-vec2(.34,.1)),.09,edge),disk(length(p+vec2(.48,-.12)),.08,edge)));
    ink=mix(ink,vec3(1.,.84,.48)+.17*fleck,crumbs);
    float cover=contour*(1.-crack*smoothstep(.46,.76,r));
    frag=vec4(ink,color.a*cover);
    return;
  }
`;
