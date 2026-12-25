import { NodeType } from '../classes/constants.js';
import { toothAxis, considerSurface } from '../classes/livingSurface.mjs';
import { FANG_REACH_RULES, applyExtension, socketAngle } from './fangMechanics.mjs';
import { considerLinks } from './linkCuts.mjs';
import { usesFilterWeb } from '../classes/filterGenes.mjs';
import { filterSpan, considerFilter } from './filterCuts.mjs';

// Fraction of the possible stroke obstructed by the animal's own tissue.
// A closed socket can still sense the fold. This only queries the current
// shape, without using contact outcomes, the environment or the motor state.
export function foldSignal(body, fang, config) {
  if (fang.nodeType !== NodeType.PREDATOR || fang.thorn || fang.detached || !body.springs?.length) return 0;
  const strength = body._sanitizePredatorRadiusGene(fang.predatorRadiusGene) / config.PREDATOR_RADIUS_GENE_MAX;
  const rules = config.EVOLUTION_RULES;
  const straight = rules >= FANG_REACH_RULES && body.spatialGrid?.straightWeapon?.(body,fang);
  const angle = straight ? 0 : socketAngle(fang, rules);
  const tooth = applyExtension(toothAxis(body, fang, strength, true, rules), fang, angle, 1);
  if (!tooth) return 0;
  // As in the contact solver an intact mesh is already in one continuous
  // image, including when an arm lies across the periodic world seam.
  const { x, y } = fang.pos;
  const rim = fang.radius - tooth.tip;
  const reach = tooth.length + tooth.tip;
  for (let i = 0; i < body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (p === fang || p.detached) continue;
    const dx = p.pos.x - x, dy = p.pos.y - y, d2 = dx*dx + dy*dy;
    const r = reach + p.radius;
    if (d2 > r*r) continue;
    considerSurface(tooth, {bodyRef:body, pointRef:p, originalIndex:i}, dx, dy, d2, p.radius);
    if (tooth.first <= rim) return 1;
  }
  const span = usesFilterWeb(rules) && filterSpan(body);
  if (span) considerFilter(tooth, span, x, y);
  // A folded link may cross the stroke with both ends outside its reach.
  // The contact routine excludes struts attached to the socket itself.
  if (body.springs.length > 1) considerLinks(tooth, fang, body, x, y);
  if (tooth.first <= rim) return 1;
  if (!(tooth.first < tooth.length)) return 0;
  return (tooth.length - tooth.first) / (tooth.length - rim);
}
