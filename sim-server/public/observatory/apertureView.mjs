import { angularGain } from '../full-sim/js/classes/eyeAperture.mjs';

// Display the eye's angular response, independent of detection range.
// A band of constant thickness denotes uniform collection. The thickest
// part always points along the axis at the instant the eye sampled.
const samples = 72;
const circle = Array.from({ length:samples }, (_,i) => {
  const a = 2*Math.PI*i/samples;
  return [Math.cos(a),Math.sin(a)];
});
const f = n => n.toFixed(2);
export const validAxis = (p, limit) => Number.isFinite(limit) && limit >= 0 && limit <= 1 &&
  Number.isFinite(p.axisX) && Number.isFinite(p.axisY) && Math.hypot(p.axisX,p.axisY) <= limit + 1e-12;

function edge(p, radius, band, visit) {
  const scale = band / angularGain(p.axisX,p.axisY,p.axisX,p.axisY);
  for (let i=0; i<samples; i++) {
    const [x,y] = circle[i];
    const r = radius + scale*angularGain(p.axisX,p.axisY,x,y);
    visit(r*x,r*y,i);
  }
}

export function iris(p) {
  if (p.axisX === undefined) return '';
  let path = '';
  edge(p,51,12,(x,y,i) => { path += (i?'L':'M')+f(x)+' '+f(y); });
  path += 'ZM51 0';
  for (const [x,y] of circle) path += 'L'+f(51*x)+' '+f(51*y);
  return '<path d="'+path+'Z" transform="translate(66 66)" '+
    'fill-rule="evenodd" fill="#7bd5ff" fill-opacity=".73"/>';
}

export function opticalReading(p, data, reading) {
  if (p.axisX === undefined) return '';
  const strength = Math.hypot(p.axisX,p.axisY);
  const at = angularGain(p.axisX,p.axisY,Math.cos(p.direction),Math.sin(p.direction));
  const factor = n => n > 0 && n < .005 ? '&lt;0.01×' : f(n)+'×';
  return reading('Inherited directionality', Math.round(100*data.directionality)+'%') +
    reading('Peak collection', factor(angularGain(strength,0,1,0))) +
    (p.target < 0 ? '' : reading('At this bearing',factor(p.range ? at : 1)));
}

// A short band around each eye, including eyes that failed to detect
// anything. Long gold rays are reserved for actual detections.
export function drawIris(ctx, p) {
  const inner = p.radius + 4;
  const band = Math.min(16, Math.max(6,p.radius*.78));
  ctx.beginPath();
  edge(p,inner,band,(x,y,i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath();
  ctx.moveTo(inner,0);
  ctx.arc(0,0,inner,0,2*Math.PI,true);
  ctx.fillStyle = '#7bd5ffad';
  ctx.fill('evenodd');
  ctx.beginPath();
  ctx.arc(0,0,inner,0,2*Math.PI);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#a2e2ffb3';
  ctx.stroke();
}

// Place the eye's number on its outgoing ray. Keep short rays, nearby
// eye rims and previously numbered rays free of overlapping labels.
export function labelEyes(ctx, rays) {
  if (rays.length < 2) return;
  const labels = [];
  for (const p of rays) {
    if (p.blank || !p.cell || p.radius < 7) continue;
    const r = p.radius + Math.min(16, Math.max(6,p.radius*.78)) + 18;
    if (p.length < r + 23) continue;
    const x = p.x + r*Math.cos(p.angle), y = p.y + r*Math.sin(p.angle);
    if (rays.some(q => p !== q && Math.hypot(q.x-x,q.y-y) < q.radius+20) ||
        labels.some(q => Math.hypot(q.x-x,q.y-y) < 24)) continue;
    labels.push({x,y});
    ctx.beginPath();
    ctx.arc(x,y,p.cell > 99 ? 13 : 10,0,2*Math.PI);
    ctx.fillStyle = '#061a2bea';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#8fd7ffac';
    ctx.stroke();
    ctx.fillStyle = '#cbecff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 11px system-ui';
    ctx.fillText(String(p.cell),x,y+.5);
  }
}
