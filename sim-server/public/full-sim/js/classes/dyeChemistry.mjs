// Chemistry reads the same advected RGB field that blocks sight. There is
// no producer ID, immunity to self, or second map of scripted hazard zones.
import { fangEfficiency } from '../engine/fangMechanics.mjs';
import { localPower } from './tissuePower.mjs';
import { surfaceOpenness } from './claspGenes.mjs';
import { NodeType as N } from './constants.js';
import { eyeRow } from './eyeResponses.mjs';

export const DYE_CHEMISTRY_RULES = 149;
const colors = ['Cyan', 'Amber', 'Violet', 'Red'];
const roles = [];
roles[N.PREDATOR] = 'Cyan';
roles[N.EATER] = 'Amber';
roles[N.SWIMMER] = roles[N.JET] = roles[N.FOOT] = 'Violet';
roles[N.PHOTOSYNTHETIC] = 'Red';
export const dyeTarget = nodeType => roles[nodeType];
const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;
const clamp = v => Math.min(1, Math.max(0, v));
export const DYE_BLOCK = .8;
export const dyeActivity = tissue => tissue.dyeLoad ? Math.max(0, 1 - tissue.dyeLoad / DYE_BLOCK) : 1;
export const tissueActivity = tissue => dyeActivity(tissue) * localPower(tissue) * (1 - (tissue.fouling ?? 0)) * fangEfficiency(tissue);
export const feedingActivity = p => tissueActivity(p) * surfaceOpenness(p);

// Keep the existing archive layout, without charging for inactive defences.
export function neutralChemistry() {
  return { Cyan: 0, Amber: 0, Violet: 0, Red: 0 };
}

// Four independent investments. Pay only for the living structures
// protected by each trait. High resistance is expensive even in clear water.
export function seedChemistry(draw) {
  return Object.fromEntries(colors.map(color => [color, draw() ** 2]));
}

export function inheritChemistry(a, b, chance, draw) {
  const genes = {};
  for (const color of colors) {
    let v = (b && draw() < .5 ? b : a)[color];
    if (chance > 0 && draw() < chance) v += (draw() - draw()) * .24;
    genes[color] = clamp(v);
  }
  return genes;
}

export function chemicalUnits(body, p, genes = body.chemistry) {
  if (p.detached || !genes) return 0;
  const color = roles[p.nodeType];
  if (color) return genes[color] ** 2;
  return p.nodeType === N.EYE && body.dyeReceptors && eyeRow(body.dyeReceptors, p)?.enabled ? .16 : 0;
}

export function chemistryMaintenance(body) {
  const genes = body.chemistry;
  if (!genes) return 0;
  let units = (body.muscles?.length ?? 0) * genes.Violet ** 2;
  for (const p of body.massPoints) units += chemicalUnits(body, p, genes);
  return .25 * units;
}

// Subtract gray. The remaining chroma is a mixture of the two adjacent
// vertices on the RGB hue wheel. Require at least a quarter share to
// activate a pathway so near-green signaling plumes can stay harmless.
function dose(component, chroma) {
  const active = component - .25 * chroma - 1;
  return active <= 0 ? 0 : active / (active + 12);
}

// The viewer uses the same thresholds on the displayed RGB sample. Its
// readout describes the water, never the dose already bound to a body.
export function reactionStrength(color, r, g, b, chroma = Math.max(r,g,b) - Math.min(r,g,b)) {
  const component = color === 'Cyan' ? Math.min(g,b) - r
    : color === 'Amber' ? Math.min(r,g) - b
    : color === 'Violet' ? Math.min(r,b) - g
    : color === 'Blue' ? b - Math.max(r,g) : r - Math.max(g,b);
  return dose(component, chroma);
}

function expose(tissue, color, genes, f, i, dt) {
  const r = f.densityR[i], g = f.densityG[i], b = f.densityB[i];
  const old = tissue.dyeLoad || 0;
  if (!old && r === g && g === b) return;
  const chroma = Math.max(r,g,b) - Math.min(r,g,b);
  const toxin = reactionStrength(color, r, g, b, chroma);
  if (!old && !toxin) return;
  const protect = 1 - genes[color];
  const binding = 3 * toxin * protect * protect;
  const clearance = .25 + 3 * reactionStrength('Blue', r, g, b, chroma);
  const load = clamp(old + dt * (binding * (1 - old) - clearance * old));
  tissue.dyeLoad = load > 1e-5 ? load : 0;
}

// Circular tuning. A chemical receptor responds to a band of hues from
// the local water regardless of optical visibility, speed or target type.
export function chemicalSignal(f, i, hue) {
  const r = f.densityR[i], g = f.densityG[i], b = f.densityB[i];
  const hi = Math.max(r,g,b), c = hi - Math.min(r,g,b);
  if (!(c > .05)) return 0;
  const h = hi === r ? (g-b)/c + (g < b ? 6 : 0) : hi === g ? (b-r)/c + 2 : (r-g)/c + 4;
  const gap = Math.abs(h - 6*hue);
  const tuning = Math.max(0, 1 - Math.min(gap, 6-gap) / 1.25);
  return tuning * c / (c + 8);
}

function sense(p, receptor, f, x, y) {
  const value = (u, v) => chemicalSignal(f, f.IX(u,v), receptor.hue);
  // Attenuate this receptor once. The surrounding samples describe the
  // water gradient, which does not change as the receiving cell recovers.
  const power = localPower(p);
  const signal = power ? value(x, y) * power : 0;
  if (!signal && !p.dyeSignal) return;
  p.dyeSignal = signal;
  // A centered slope at the grid resolution. A uniform plume conveys
  // concentration without fabricating a bearing toward its source.
  p.dyeX = signal ? signal * (value(x+1,y) - value(x-1,y)) / Math.SQRT2 : 0;
  p.dyeY = signal ? signal * (value(x,y+1) - value(x,y-1)) / Math.SQRT2 : 0;
}

export function sampleChemistry(body, f, dt, cells) {
  const genes = body.chemistry;
  if (!genes || !f?.densityR) return;
  for (let j = 0; j < body.massPoints.length; j++) {
    const p = body.massPoints[j];
    if (p.detached) continue;
    const color = roles[p.nodeType];
    if (color) {
      const i = cells ? cells.index(j) : f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
      expose(p, color, genes, f, i, dt);
    } else if (p.nodeType === N.EYE && body.dyeReceptors) {
      const receptor = eyeRow(body.dyeReceptors, p);
      if (receptor?.enabled)
        sense(p, receptor, f, Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
    }
  }
  if (body.muscles) for (const edge of body.muscles) {
    // Connected tissue is kept on a continuous local chart across a seam.
    const a = edge.p1.pos, b = edge.p2.pos;
    expose(edge, 'Violet', genes, f,
      f.IX(Math.floor((a.x + b.x) / (2*f.scaleX)), Math.floor((a.y + b.y) / (2*f.scaleY))), dt);
  }
}

export function chemistryFlags(body) {
  if (!body.chemistry) return 0;
  let bits = 0;
  for (const p of body.massPoints) {
    if (p.detached) continue;
    if (p.dyeLoad >= .08) bits |= 1;
    if (p.dyeSignal >= .05) bits |= 2;
  }
  if (body.muscles?.some(s => s.dyeLoad >= .08)) bits |= 1;
  return bits;
}

export function inspectChemistry(body) {
  if (!body.chemistry) return;
  const cells = [], sensors = [], muscles = [];
  const g = body.modulation?.gene;
  const active = g?.enabled && g.reliance && body.massPoints.some(p => !p.detached && p.nodeType === N.NEURON);
  body.massPoints.forEach((p,index) => {
    if (p.detached) return;
    const color = roles[p.nodeType];
    if (color) cells.push({ index, color, load: p.dyeLoad ?? 0, activity: dyeActivity(p) });
    if (p.nodeType !== N.EYE || !body.dyeReceptors) return;
    const r = eyeRow(body.dyeReceptors, p);
    if (r?.enabled) sensors.push({ index, signal: p.dyeSignal ?? 0, hue: r.hue * 360,
      drive: r.drive, steer: Math.PI * r.steer, inherited: r.inherited?.slice() ?? null,
      learned: active ? (r.learned ?? r.inherited)?.slice() ?? Array(6).fill(0) : null });
  });
  if (body.muscles) for (const s of body.muscles) if (s.dyeLoad > 0)
    muscles.push({ a: body.massPoints.indexOf(s.p1), b: body.massPoints.indexOf(s.p2),
      load: s.dyeLoad, activity: dyeActivity(s) });
  return { resistance: { ...body.chemistry }, cells, sensors, muscles };
}

export function validChemistry(genes, live) {
  return !!genes && Object.keys(genes).length === 4 &&
    colors.every(k => unit(genes[k]) && (!live || genes[k] === live[k]));
}

export function validExposure(b, enabled, dyes = true) {
  if (enabled ? !validChemistry(b.chemistry) : b.chemistry !== undefined) return false;
  // Without a chemistry pass a nonzero dose would never wash out.
  if (!dyes && ((enabled && colors.some(k => b.chemistry[k] !== 0)) ||
      b.dyeReceptors?.some(r => r.enabled) || b.springs.some(s => s.dyeLoad))) return false;
  const canSample = enabled && b.id >= 0 && b.absoluteAgeTicks > 0;
  for (const p of b.massPoints) {
    if (!dyes && (p.dyeLoad || p.dyeSignal || p.dyeAffinity || p.dyeStock)) return false;
    if (p.dyeLoad !== undefined && !(canSample && roles[p.nodeType] && unit(p.dyeLoad))) return false;
    if (p.dyeSignal !== undefined || p.dyeX !== undefined || p.dyeY !== undefined) {
      if (!canSample || !unit(p.dyeSignal) || p.nodeType !== N.EYE || !b.dyeReceptors ||
          !eyeRow(b.dyeReceptors,p)?.enabled || !Number.isFinite(p.dyeX) || !Number.isFinite(p.dyeY) ||
          Math.hypot(p.dyeX,p.dyeY) > p.dyeSignal + 1e-10) return false;
    }
  }
  return b.springs.every(s => s.dyeLoad === undefined || (canSample && unit(s.dyeLoad) && b.muscles?.includes(s)));
}
