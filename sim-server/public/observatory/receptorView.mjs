import { splitSightPair } from './splitSight.mjs';
import { drawSites, siteMarks } from './traceSiteView.mjs';
import { retinalPanel } from './retinalView.mjs';
import { RETINAL_RULES } from '../full-sim/js/classes/retinalMotion.mjs';
import { EYE_REACH } from './dimensions.mjs';
import { foodMark } from './foodView.mjs';
import { chaseMark } from './chaseWatch.mjs';
import { spacingMark, drawSpacing } from './spacingWatch.mjs';
import { habitatMark, drawHabitat } from './habitatWatch.mjs';
import { courseMark, drawCourse } from './courseWatch.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { NodeType, EyeTargetType } from '../full-sim/js/classes/constants.js';
import { iris, validAxis, opticalReading, drawIris, labelEyes } from './apertureView.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { MIN_RESPONSE, receptorGain } from '../full-sim/js/classes/photoreceptor.mjs';

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
function pct(n) {
  const display = (n*100).toFixed(n > 0 && n < .01 ? 3 : n > 0 && n < .1 ? 2 : 1);
  // Don't round a subthreshold light reading up to the detection line.
  return (n < MIN_RESPONSE && Number(display) >= 100*MIN_RESPONSE ? '&lt;' : '') + display + '%';
}
const targets = ['Loose food', 'Other animal', 'Seed'];

// Copy the completed scan, before the next tick replaces it. The bearing
// is in map coordinates and the range is a fraction of this eye's reach.
// Keep this with selected details. No rays go in the population packet.
export function inspectEyes(body, rules) {
  if (!(rules >= RECEPTOR_RULES && fraction(body.surfaceGenes?.sensitivity))) return;
  const eyes = [];
  const directional = rules >= DIRECTIONAL_RULES;
  if (directional && !fraction(body.surfaceGenes.directionality)) return;
  for (let i = 0; i < body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (p.nodeType !== NodeType.EYE || p.pigmentReady === undefined) continue;
    const food = p.eyeTargetType === EyeTargetType.PARTICLE;
    const target = p.seesTarget ? food ? (p.eyeSeedCoat >= 0 ? 2 : 0) : 1 : -1;
    eyes.push({ cell: i + 1, food, target, ready: p.pigmentReady, light: p.eyeIrradiance,
      ...(directional && {axisX:p.eyeAxisX, axisY:p.eyeAxisY}),
      x: p.eyeScanX, y: p.eyeScanY, signal: p.eyeTransmission, direction: p.nearestTargetDirection, range: p.nearestTargetMagnitude });
  }
  if (eyes.length) return { sensitivity: body.surfaceGenes.sensitivity,
    ...(directional && {directionality:body.surfaceGenes.directionality}), eyes };
}

function valid(p, body) {
  return p && Number.isSafeInteger(p.cell) && body.massPoints[p.cell-1]?.nodeType === NodeType.EYE &&
    typeof p.food === 'boolean' && [p.ready, p.light, p.signal, p.range].every(fraction) &&
    Number.isFinite(p.direction) && Math.abs(p.direction) <= Math.PI &&
    (p.target === -1 ? !p.light && !p.signal && !p.range && !p.direction :
      (p.food ? p.target === 0 || p.target === 2 : p.target === 1) &&
      p.light > 0 && p.signal >= MIN_RESPONSE && p.signal <= p.ready + 1e-12);
}

function diagram(p) {
  const seen = p.target >= 0;
  const x = (66 + 48*p.range*Math.cos(p.direction)).toFixed(2);
  const y = (66 + 48*p.range*Math.sin(p.direction)).toFixed(2);
  const mint = '#79efd2', gold = '#ffce77', blue = '#8fc8fc';
  const scale = (label, n, color, y, threshold = false) =>
    `<text x="132" y="${y}" fill="#c6d6eb">${label}</text>
      <text x="273" y="${y}" fill="${color}" text-anchor="end">${n === null ? '—' : pct(n)}</text>
      <rect x="132" y="${y+7}" width="141" height="5" rx="2.5" fill="#293f53"/>
      ${n ? `<rect x="132" y="${y+7}" width="${(141*n).toFixed(3)}" height="5" rx="1" fill="${color}"/>` : ''}
      ${threshold ? `<path d="M${132+141*MIN_RESPONSE} ${y+4}v11" stroke="white" stroke-width="1.4"/>` : ''}`;
  const label = seen ? targets[p.target] + ' at ' + pct(p.range) + ' of visual range' : 'No target detected';
  return `<figure class="contact-diagram">
    <svg viewBox="0 0 288 132" role="img" aria-label="${label}. Pigment ready ${pct(p.ready)}.">
      ${iris(p)}
      <circle cx="66" cy="66" r="48" fill="#102839" stroke="#395d70"/>
      <circle cx="66" cy="66" r="24" stroke="#386171" stroke-dasharray="2 4" fill="none"/>
      <path d="M18 66h96M66 18v96" stroke="#315162" stroke-width=".9"/>
      ${seen ? `<path d="M66 66L${x} ${y}" stroke="${gold}" stroke-dasharray="3 3" stroke-width="1.5"/>` : ''}
      <circle cx="66" cy="66" r="6.5" stroke="${blue}" stroke-width="2" fill="#091627"/>
      <circle cx="66" cy="66" r="2.5" fill="${blue}"/>
      ${seen ? `<circle cx="${x}" cy="${y}" r="8" fill="${gold}" fill-opacity=".14"/>
        <circle cx="${x}" cy="${y}" r="4.1" fill="${gold}" stroke="#312f30"/>` : ''}
      ${scale('Target light', seen ? p.light : null, gold, 22)}
      ${scale('Eye signal', seen ? p.signal : null, mint, 61, true)}
      ${scale('Pigment ready', p.ready, blue, 100)}
    </svg>
    <figcaption>${label}. ${seen ? 'Gold marks the last bearing and distance from the eye. ' : ''}${p.axisX !== undefined ? 'The blue rim is thickest where this eye collects the most light. ' : ''}The white mark is the 3% detection threshold.</figcaption>
  </figure>`;
}

export function focusedEye(body, data) {
  if (!fraction(data?.sensitivity) ||
    !Array.isArray(data.eyes) || !data.eyes.length || !data.eyes.every(p => valid(p, body) &&
      (data.directionality === undefined ? p.axisX === undefined && p.axisY === undefined :
        validAxis(p,data.directionality) && Number.isFinite(p.x) && Number.isFinite(p.y)))) return;
  // Prefer the faintest actual detection. When all eyes are blank, show
  // the most depleted eye and make no claim about objects within range.
  return data.eyes.reduce((a,b) => (b.light ? (!a.light || b.light < a.light) :
    (!a.light && b.ready < a.ready)) ? b : a);
}

export function visionPanel(body, data, reading, rules, world) {
  if (!(rules >= RECEPTOR_RULES)) return '';
  const focus = focusedEye(body,data);
  if (!focus || ((rules >= DIRECTIONAL_RULES) !== (data.directionality !== undefined))) return '';
  const pair = rules >= DIRECTIONAL_RULES && splitSightPair(data.eyes,world?.width,world?.height);
  const note = focus.ready < MIN_RESPONSE ? 'Too little pigment remains for this eye to detect even a fully lit target.' :
    focus.light && focus.light < MIN_RESPONSE ? 'This much light falls below the threshold of an all-around eye at 1× gain.' :
    'Bright water depletes pigment. In darker water it recovers.';
  return `<section class="block vision">
    <div class="sectionhead"><h2>Vision</h2><small>Cell ${focus.cell} · ${focus.food ? 'Food eye' : 'Body eye'}</small></div>
    ${diagram(focus)}
    ${reading('Inherited gain', receptorGain(data.sensitivity).toFixed(1) + '×')}
    ${opticalReading(focus,data,reading)}
    ${data.eyes.length > 1 ? data.eyes.map(p => reading('Cell ' + p.cell,
      p.target < 0 ? 'No detection' : targets[p.target] + ' · ' + pct(p.signal))).join('') : ''}
    ${pair ? reading('Targets of eyes '+pair.a.cell+' and '+pair.b.cell, pair.distance.toFixed(1)+' units apart') : ''}
    ${rules >= RETINAL_RULES && data.eyes.some(p => p.cell === data.retinal?.cell) ? retinalPanel(data.retinal,reading) : ''}
    <p>${note}</p>
  </section>`;
}

// The mesh and food can both move after sensing. Project the actual scan
// origin and its measured vector into one periodic image. Never substitute
// a nearby particle, the current eye position or the camera's depth sample.
export function scanRays(world, v, body, includeBlank = false) {
  if (!body || !(world.rules >= RECEPTOR_RULES) || !world.living.has(body.id)) return [];
  const data = world.buffers ? (world.selectedId === body.id ? world.development?.vision : null)
    : inspectEyes(body, world.rules);
  if (!Array.isArray(data?.eyes)) return [];
  const rays = [];
  for (const p of data.eyes) {
    if (!valid(p, body) || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const directional = world.rules >= DIRECTIONAL_RULES && validAxis(p,data.directionality);
    if (p.target < 0 && !(includeBlank && directional)) continue;
    const x = v.w/2 + v.z * wrapDelta(p.x - v.x, world.width);
    const y = v.h/2 + v.z * wrapDelta(p.y - v.y, world.height);
    const length = v.z * EYE_REACH * p.range;
    const radius = body.massPoints[p.cell-1].radius * v.z;
    if (!(radius > 0 && [x,y,radius,length].every(Number.isFinite))) continue;
    rays.push({ x, y, radius, length, angle: p.direction, dim: p.light < MIN_RESPONSE,
      ...(directional && {axisX:p.axisX, axisY:p.axisY, cell:p.cell, blank:p.target < 0}) });
  }
  return rays;
}

export function visionLayer(canvas) {
  let ctx;
  return (world, v, body, chemical, picker, tracked = body) => {
    const rays = v.z >= 1 && body ? scanRays(world, v, body, true) : [];
    // A small tracked body may be below the eye diagram's zoom threshold.
    const course = tracked && courseMark(world,v,tracked);
    const chase = tracked && chaseMark(world,v,tracked);
    const spacing = tracked && spacingMark(world,v,tracked);
    const habitat = tracked && habitatMark(world,v,tracked);
    const mark = !course && v.z >= 1 && body && foodMark(world,v,body);
    const sites = chemical && siteMarks(world,v,chemical,picker);
    canvas.hidden = !rays.length && !mark && !course && !chase && !spacing && !habitat && !sites?.length;
    if (canvas.hidden) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(v.w*dpr), h = Math.round(v.h*dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx ??= canvas.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,v.w,v.h);
    if (sites) drawSites(ctx,sites);
    for (const p of rays) if (p.axisX !== undefined) {
      ctx.save();
      ctx.translate(p.x,p.y);
      drawIris(ctx,p);
      ctx.restore();
    }
    for (const { x,y,radius,length,angle,dim,blank } of rays) {
      if (blank) continue;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      const start = radius+3, end = length-9;
      if (end > start) {
        ctx.beginPath();
        ctx.moveTo(start, 0);
        ctx.lineTo(end, 0);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#05101c99';
        ctx.stroke();
        ctx.setLineDash([4,4]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = dim ? '#a9e4ff' : '#d5edffb8';
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(0,0,start,0,2*Math.PI);
      ctx.strokeStyle = '#88ceff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(length,0,7,0,2*Math.PI);
      ctx.strokeStyle = '#081321d9';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#ffcf72';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    labelEyes(ctx,rays);
    ctx.restore();
    if (spacing) drawSpacing(ctx,spacing);
    if (course) drawCourse(ctx,course);
    if (chase) drawCourse(ctx,chase);
    if (habitat) drawHabitat(ctx,habitat);
    if (mark) {
      ctx.save();
      ctx.translate(mark.x,mark.y);
      ctx.beginPath();
      for (const x of [-1,1]) for (const y of [-1,1]) {
        ctx.moveTo(x*6,y*13);
        ctx.lineTo(x*13,y*13);
        ctx.lineTo(x*13,y*6);
      }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#061725';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = mark.bitten ? '#78ebd1' : '#ffd080';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  };
}
