import config from '../full-sim/js/config.js';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { POWER_RULES, inspectPower } from '../full-sim/js/classes/tissuePower.mjs';
import { DYE_CHEMISTRY_RULES, dyeActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { toothReach } from '../full-sim/js/classes/livingSurface.mjs';
import { projectFang } from '../full-sim/js/engine/fangPass.mjs';
import { LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { FILTER_RULES } from '../full-sim/js/classes/filterGenes.mjs';
import { fangProjection } from '../full-sim/js/classes/fangControl.mjs';
import { FANG_MECHANICS_RULES, fangEfficiency, rootSupport } from '../full-sim/js/engine/fangMechanics.mjs';
import { WEAPON_RULES, isThorn, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

// Only inspector details carry the projection. A saved contact might have
// ended several ticks ago, before this limb folded or was lost.
export function inspectFangs(body, rules) {
  if (!(rules >= LOAD_RULES) || body.isUnstable || !body._sanitizePredatorRadiusGene) return;
  const power = inspectPower(body, rules);
  let fangs;
  for (let i = 0; i < body.massPoints.length; i++) {
    const p = body.massPoints[i];
    const surface = isSurfaceThorn(p,rules);
    if ((p.nodeType !== NodeType.PREDATOR && !surface) || p.detached) continue;
    const inhibited = rules >= DYE_CHEMISTRY_RULES && !dyeActivity(p);
    const depleted = power?.[i] === 0;
    const fouled = rules >= FILTER_RULES && p.fouling >= 1;
    const controlled = rules >= FANG_MECHANICS_RULES;
    const withdrawn = controlled && !surface && !isThorn(p) && !fangProjection(p);
    const impaired = controlled && !fangEfficiency(p);
    const envenomed = rules >= WEAPON_RULES && p.venomLoad >= 1;
    if (inhibited || depleted || fouled || withdrawn || impaired || envenomed) {
      (fangs ??= []).push({ cell: i+1, dx: 0, dy: 0, tip: 0,
        ...(inhibited && { inhibited }), ...(depleted && { depleted }), ...(fouled && { fouled }),
        ...(withdrawn && { withdrawn }), ...(impaired && { impaired }), ...(envenomed && { envenomed }) });
      continue;
    }
    const t = projectFang(body, p, { EVOLUTION_RULES: rules, PREDATOR_RADIUS_GENE_MAX: config.PREDATOR_RADIUS_GENE_MAX });
    if (!t) (fangs ??= []).push({ cell:i+1,dx:0,dy:0,tip:0,unsupported:true });
    else (fangs ??= []).push({ cell: i+1, dx: t.ux*t.length, dy: t.uy*t.length, tip: t.tip,
      ...(controlled && t.tip && { axial:rootSupport(body,p,t.ux,t.uy).axial }) });
  }
  return fangs;
}

function valid(fangs, body, rules) {
  // Coordinates and cell radii in the view packet have Float32 precision.
  if (!Array.isArray(fangs) || !fangs.length || fangs.length > body.massPoints.length) return false;
  let prior = 0;
  for (const t of fangs) {
    if (!Number.isSafeInteger(t?.cell) || t.cell <= prior || ![t.dx,t.dy,t.tip].every(Number.isFinite)) return false;
    const p = body.massPoints[t.cell - 1];
    if (!p || (p.nodeType !== NodeType.PREDATOR && !isSurfaceThorn(p,rules)) || !(p.radius > 0)) return false;
    if (t.inhibited !== undefined && (t.inhibited !== true || t.tip !== 0)) return false;
    if (t.depleted !== undefined && (!(rules >= POWER_RULES) || t.depleted !== true || t.tip !== 0)) return false;
    if (t.fouled !== undefined && (!(rules >= FILTER_RULES) || t.fouled !== true || t.tip !== 0)) return false;
    if (t.envenomed !== undefined && (!(rules >= WEAPON_RULES) || t.envenomed !== true || t.tip !== 0)) return false;
    for (const state of [t.withdrawn,t.impaired,t.unsupported])
      if (state !== undefined && (!(rules >= FANG_MECHANICS_RULES) || state !== true || t.tip !== 0)) return false;
    if (t.tip === 0) {
      if (t.dx || t.dy) return false;
    } else {
      const reach = (Math.hypot(t.dx,t.dy) + t.tip) / p.radius;
      const thorn = rules >= WEAPON_RULES && (isThorn(p) || isSurfaceThorn(p,rules));
      if (!(reach >= 1-1e-6 && reach <= toothReach(p,rules)+1e-6 &&
          t.tip >= (thorn ? .089999 : .199999)*p.radius && t.tip <= (thorn ? .210001 : .780001)*p.radius))
        return false;
    }
    prior = t.cell;
  }
  return true;
}

export function fangPanel(body, fangs, rules, reading) {
  if (!(rules >= LOAD_RULES) || !valid(fangs, body, rules)) return '';
  const rows = fangs.map(t => {
    if (t.envenomed) return reading('Cell ' + t.cell, 'Disabled by venom');
    if (t.unsupported) return reading('Cell ' + t.cell, 'No outward support');
    if (t.withdrawn) return reading('Cell ' + t.cell, 'Withdrawn');
    if (t.impaired) return reading('Cell ' + t.cell, 'Disabled · see wear and toxin');
    if (t.fouled) return reading('Cell ' + t.cell, 'Fully fouled');
    if (t.depleted) return reading('Cell ' + t.cell, t.inhibited ? 'Low reserves and cyan' : 'Low reserves');
    if (t.inhibited) return reading('Cell ' + t.cell, 'Disabled by cyan');
    const r = body.massPoints[t.cell-1].radius;
    const beyond = Math.max(0, Math.hypot(t.dx,t.dy) + t.tip - r);
    return reading('Cell ' + t.cell, t.tip ? (2*t.tip).toFixed(2) + ' wide · ' +
      (beyond < .005 ? '&lt;0.01' : beyond.toFixed(2)) + ' beyond rim' : 'Cell only');
  });
  const title = body.massPoints.some(p=>isThorn(p) || isSurfaceThorn(p,rules)) ? 'Tip reach' : 'Fang reach';
  return '<section class="block fang-reach"><div class="sectionhead"><h2>'+title+'</h2><small>World units</small></div>' +
    rows.join('') + '<p>In close Natural view, amber rings show each rounded tip at ' +
    (rules >= FANG_MECHANICS_RULES ? 'its current extension. ' : 'full reach for this pose. ') +
    'Tissue or rock can block a tip. See Recent bites for the latest recorded bite on coating, if available.</p></section>';
}

// This is the end of the search, not where an impact necessarily occurs.
// The ring depicts the actual radius. No minimum glyph size or drawn blade.
export function drawFangs(ctx, world, v, id) {
  if (id == null || v.z < 2 || !(world.rules >= LOAD_RULES)) return false;
  const body = world.living.get(id);
  if (!body) return false;
  const fangs = world.buffers ? (id === world.selectedId && world.development?.fangs) : inspectFangs(body, world.rules);
  if (!valid(fangs, body, world.rules)) return false;
  let drawn = false;
  for (const { cell, dx, dy, tip, depleted, unsupported, withdrawn } of fangs) {
    const p = body.massPoints[cell-1], r = tip*v.z;
    const x = v.w/2 + v.z * wrapDelta(p.pos.x - v.x, world.width);
    const y = v.h/2 + v.z * wrapDelta(p.pos.y - v.y, world.height);
    const endX = x+v.z*dx, endY = y+v.z*dy;
    const label = p.radius*v.z >= (cell < 10 ? 11 : 14);
    if (!tip && !label) continue;
    const span = toothReach(p,world.rules)*p.radius*v.z;
    if (x+span < 0 || y+span < 0 || x-span > v.w || y-span > v.h) continue;
    ctx.save();
    if (tip) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(endX,endY);
      ctx.strokeStyle = '#ffcd76cf';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(endX,endY,r,0,2*Math.PI);
      ctx.fillStyle = '#ffc96838';
      ctx.fill();
      ctx.strokeStyle = '#151425db';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = '#ffcd76';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (label) {
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#241317';
      ctx.fillStyle = tip ? '#ffe0a5' : '#dce5f4';
      const marked = unsupported || withdrawn || p.toxinLoad || p.rootStrain || p.edgeWear || p.venomLoad || isThorn(p) || isSurfaceThorn(p,world.rules);
      const textY = marked ? y - p.radius*v.z - 6 : depleted ? y - p.radius*v.z*.54 : y;
      ctx.strokeText(String(cell),x,textY);
      ctx.fillText(String(cell),x,textY);
    }
    ctx.restore();
    drawn = true;
  }
  return drawn;
}
