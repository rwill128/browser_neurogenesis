import { NodeType } from '../full-sim/js/classes/constants.js';
import { FANG_CONTROL_RULES, FANG_BIAS_RULES, fangProjection } from '../full-sim/js/classes/fangControl.mjs';
import { toxinCapacity } from '../full-sim/js/classes/fangDefense.mjs';
import { makeShapeReader } from './displayGeometry.mjs';
import { recognizesKin } from './weaponState.mjs';
import { WEAPON_RULES, FANG_UPKEEP_RULES, isThorn, isSurfaceThorn, tissueBasalRate, validFangBias } from '../full-sim/js/classes/weaponGenes.mjs';
import { JAW_RULES, validBend } from '../full-sim/js/classes/jawGenes.mjs';
import { socketAngle } from '../full-sim/js/engine/fangMechanics.mjs';
import { usesRhythm } from './adaptiveView.mjs';
import { facingTips } from './tipView.mjs';
import { tissueName } from './tissues.mjs';
import { fangInset, socketPose } from './fangInset.mjs';
import { HIT_TICKS } from './thornHits.mjs';
import { MOTOR_GAIN_RULES } from '../full-sim/js/classes/motorGains.mjs';
import { KIN_RULES } from '../full-sim/js/classes/kinGene.mjs';
import { FAMILY_TICKS, lastSpared, recentRelative } from '../full-sim/js/engine/kinRecognition.mjs';
import { changedSample, inheritedInputs, inspectLocalMotor, localComparison } from './localMotorView.mjs';

export const kinChoices = [
  ['kinFang','Fang that spares kin'],
  ['sparedRelative','Spared a relative in the last '+FAMILY_TICKS+' ticks'],
];
export const defenseChoices = [
  ...kinChoices,
  ['fangBrace','Fang on a triangle'],
  ['fangWithdrawn','Fang withdrawn at least halfway'],
  ['fangWorn','Fang edge worn'],
  ['fangStrain','Fang root under strain'],
  ['fangPoison','Toxin in a fang'],
  ['toxinStored','Toxin stored in tissue'],
  ['selfHit','Recent self-injury'],
  ['selfWound','Injured by own fang or thorn'],
];
export const defenseKeys = new Set(defenseChoices.map(([key]) => key));

const read = makeShapeReader();
const isFang = p => p.nodeType === NodeType.PREDATOR && !p.detached;
const mobile = p => isFang(p) && !isThorn(p);
const joins = (s,p) => s.p1 === p ? s.p2 : s.p2 === p ? s.p1 : null;

// A triangle is a topological observation. Two supports can still face
// opposite ways, flex, or fold until they cancel the projection.
export function fangLinks(shape, p) {
  const links = [];
  for (const s of shape.springs) {
    const q = joins(s,p);
    if (q && !s.detached && !q.detached && !links.includes(q)) links.push(q);
  }
  if (links.length > 1) for (const s of shape.springs) {
    if (s.detached || s.p1 === s.p2 || !links.includes(s.p1) || !links.includes(s.p2)) continue;
    return { links, pair:[shape.massPoints.indexOf(s.p1)+1,shape.massPoints.indexOf(s.p2)+1] };
  }
  return { links };
}

function affected(key,extension,wear,strain,load,loss) {
  switch (key) {
    case 'fangWithdrawn': return extension <= .5;
    case 'fangWorn': return wear > 0;
    case 'fangStrain': return strain > 0;
    case 'fangPoison': return load > 0;
    case 'selfWound': return loss > 0;
    default: return false;
  }
}

// The cumulative loss survives a save. Only a recent witness can tell us
// which weapon did it and when. A thorn can also scrape without injury.
function latestSelfHit(world,id) {
  const valid = h => h.a===id && h.loss>0 && h.tick<=world.tick && h.tick>world.tick-HIT_TICKS;
  const fang = world.selfHits?.findLast(valid);
  const thorn = world.thornHits?.findLast(h=>h.a===h.b && valid(h));
  return thorn && (!fang || thorn.tick>fang.tick) ? thorn : fang;
}

export function defenseMatch(world,body,key) {
  if (!(world.rules >= FANG_CONTROL_RULES)) return false;
  if (key==='kinFang' || key==='sparedRelative') {
    if (!(world.rules>=KIN_RULES)) return false;
    if (world.buffers) return !!body[key];
    return body.massPoints.some(p=>p.spareKin && (key==='kinFang' ? mobile(p) :
      recognizesKin(p,world.rules) && recentRelative(p,world.tick)));
  }
  if (key==='selfHit') return !!latestSelfHit(world,body.id);
  if (key === 'fangBrace') {
    const shape = read(body);
    return shape.massPoints.some(p => isFang(p) && !isThorn(p) && fangLinks(shape,p).pair);
  }
  // All other tests can scan a recording without decoding a single mesh.
  if (world.buffers) {
    const row = body.fangState;
    if (!row) return false;
    if (key === 'toxinStored') return row[1];
    for (let k=2; k<row.length; k+=6)
      if (affected(key,row[k+1],row[k+2],row[k+3],row[k+4],row[k+5])) return true;
    return false;
  }
  if (key === 'toxinStored') return body.massPoints.some(p => !p.detached && p.toxinStock > 0);
  return body.massPoints.some(p => !p.detached && affected(key,fangProjection(p),p.edgeWear,
    p.rootStrain,p.toxinLoad,p.selfWound));
}

function inspectKin(p,rules) {
  if (!recognizesKin(p,rules)) return null;
  // Snapshot the witness. Later contacts must not rewrite a paused frame.
  const last = p.spareKin && lastSpared(p);
  const relative = last && recentRelative(p,last.tick);
  return { spareKin:p.spareKin, ...(last && {last:{...last}}),
    ...(relative && relative.tick<last.tick && {relative:{...relative}}) };
}

const kinRoles = {parent:'Parent', child:'Offspring', sibling:'Sibling', similar:'Surface match'};
function sparedName(last,body,tick) {
  if (!last || !Number.isSafeInteger(last.tick) || last.tick<1 || !(last.tick<=tick) ||
      !Number.isSafeInteger(last.id) || last.id<0) return;
  if (last.reason==='self') return last.id===body.id ? 'Own tissue' : undefined;
  if (last.id!==body.id && typeof last.reason==='string' && Object.hasOwn(kinRoles,last.reason))
    return kinRoles[last.reason]+' #'+last.id;
}

export function inspectDefense(body,rules) {
  if (!(rules >= FANG_CONTROL_RULES) || !body.surfaceGenes) return;
  const {toxin,resistance,retraction} = body.surfaceGenes;
  const capacity = toxinCapacity(toxin);
  if (!capacity && !body.massPoints.some(p=>isFang(p) || isSurfaceThorn(p,rules))) return;
  // Keep the inherited setting in the selected animal's detail only.
  // The physical travel already crosses the worker boundary in fangState.
  return { capacity, resistance, retraction,
    ...(rules >= FANG_BIAS_RULES && body.massPoints.some(mobile) &&
      { fangBias:body.massPoints.map(p => mobile(p) ? p.fangBias : null) }),
    ...(rules >= MOTOR_GAIN_RULES && body.massPoints.some(mobile) &&
      { local:body.massPoints.map(p => mobile(p) ? inspectLocalMotor(p) : null) }),
    ...(rules >= KIN_RULES && body.massPoints.some(p=>recognizesKin(p,rules)) &&
      { kin:body.massPoints.map(p=>inspectKin(p,rules)) }),
    ...(rules >= JAW_RULES && body.massPoints.some(mobile) &&
      { turns:body.massPoints.map(p => mobile(p) ? [p.fangSwing,p.touchTurn] : null) }),
    ...(capacity && { stock:body.massPoints.map(p => p.toxinStock ?? 0) }) };
}

const percent = n => n > 0 && n < .01 ? '&lt;1%' : n < 1 && n > .99 ? '&gt;99%' : Math.round(100*n)+'%';
const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
const energy = n => n>0 && n<.01 ? '&lt;0.01' : n.toFixed(2);
const signedBias = n => n===0 ? '0.00' : (n<0 ? '−' : '+') +
  (Math.abs(n)<.01 ? Math.abs(n).toPrecision(1) : Math.abs(n).toFixed(2));

function turn(angle) {
  // Report the shorter turn when an active socket bends past 180°.
  if (angle>Math.PI) angle-=2*Math.PI;
  if (angle<-Math.PI) angle+=2*Math.PI;
  if (!angle) return '0°';
  return (Math.round(Math.abs(angle)*180/Math.PI) || '&lt;1')+'° '+(angle<0?'left':'right');
}

export function defensePanel(world,body,development,reading) {
  if (!(world.rules >= FANG_CONTROL_RULES)) return;
  const detail = development?.defense;
  const pair = facingTips(world,body);
  const hit = latestSelfHit(world,body.id);
  const current=!world.buffers || (world.selectedId===body.id && world.development===development);
  const bias = current && world.rules >= FANG_BIAS_RULES && Array.isArray(detail?.fangBias) &&
    detail.fangBias.length === body.massPoints.length &&
    body.massPoints.every((p,i)=>isFang(p) && !isThorn(p) ? validFangBias(detail.fangBias[i]) : detail.fangBias[i]===null)
    ? detail.fangBias : null;
  let socket;
  const vision = usesRhythm(world.controller);
  const local = bias && world.rules >= MOTOR_GAIN_RULES && Array.isArray(detail?.local) &&
    detail.local.length===body.massPoints.length ? detail.local : null;
  const turns = current && world.rules >= JAW_RULES && Array.isArray(detail?.turns) &&
    detail.turns.length===body.massPoints.length ? detail.turns : null;
  const kin = current && world.rules >= KIN_RULES && Array.isArray(detail?.kin) &&
    detail.kin.length===body.massPoints.length &&
    body.massPoints.every((p,i)=>recognizesKin(p,world.rules) ? typeof detail.kin[i]?.spareKin==='boolean' : detail.kin[i]===null)
    ? detail.kin : null;
  let last, lastCell;
  let rows='', armed=0, triangles=0, thorns=0, surfaces=0, poisoned=false, strained=false, envenomed=false;
  if (hit) {
    const name=i=>tissueName(body.massPoints[i])+' '+(i+1);
    const source=isSurfaceThorn(body.massPoints[hit.i],world.rules) ? 'Thorn on '+name(hit.i) : name(hit.i);
    rows += '<div class="own-wound">'+reading(source+' → '+name(hit.j),energy(hit.loss)+' lost')+
      '<p>Self-injury at tick '+hit.tick.toLocaleString('en-US')+'. At 125% zoom or closer, look for the red ring with three rays in Natural view with Bite feedback on.</p></div>';
  }
  if (pair) {
    rows += reading('Fangs '+pair.a+' and '+pair.b,Math.round(pair.angle)+'° apart') +
      reading('Gap between tips',pair.gap.toFixed(2)+' units') +
      '<p>The tips point toward one another. The gap uses their current extension, before anything blocks them. This measures orientation alone.</p>';
  }
  for (let i=0; i<body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (p.selfWound > 0) rows += reading('Cell '+(i+1)+' · total self-injury', energy(p.selfWound)+' lost');
    if (p.venomLoad > 0) {
      rows += reading('Cell '+(i+1)+' · venom load',percent(p.venomLoad));
      envenomed=true;
    }
    const surface = isSurfaceThorn(p,world.rules);
    if (!isFang(p) && !surface) continue;
    const thorn = surface || isThorn(p);
    if (surface) surfaces++;
    if (thorn) thorns++;
    else armed++;
    const {links,pair} = fangLinks(body,p);
    if (pair) triangles++;
    const reach = Array.isArray(development?.fangs) && development.fangs.find(t=>t?.cell===i+1);
    if(current && !thorn && (!socket || hit?.i===i))socket=socketPose(body,reach,links,world.rules) ?? socket;
    rows += reading((surface?'Surface thorn · '+tissueName(p)+' ':thorn?'Thorn ':'Fang ')+(i+1),reach?.unsupported === true ? 'No outward support' :
      thorn ? 'Fixed' : !fangProjection(p) ? 'Withdrawn' : percent(fangProjection(p))+' extended');
    if (!thorn && world.rules >= FANG_UPKEEP_RULES)
      rows += reading('Base upkeep',percent(tissueBasalRate(1,p,world.rules))+' of a normal cell');
    if (bias && !thorn) {
      if (reach?.unsupported) rows += reading('Socket travel',percent(fangProjection(p)));
      rows += reading('Extension bias',signedBias(bias[i]));
      if (local) {
        rows += inheritedInputs(local[i],vision,true);
        const sample = changedSample(local[i],world.tick,vision,true);
        if (sample && (!last || sample.tick>last.tick)) { last=sample; lastCell=i+1; }
      }
    }
    if (kin?.[i]) {
      const {spareKin,last,relative} = kin[i];
      rows += reading('Spare kin',spareKin ? 'On' : 'Off');
      const spared = spareKin && sparedName(last,body,world.tick);
      if (spared) rows += reading(last.tick===world.tick ? 'Spared now' : 'Last spared',spared);
      if (spared && relative?.tick>world.tick-FAMILY_TICKS && relative.tick<last.tick &&
          ['parent','child','sibling'].includes(relative.reason)) {
        const name = sparedName(relative,body,world.tick);
        if (name) rows += reading('Recently spared',name);
      }
    }
    if (world.rules >= JAW_RULES && !thorn) {
      rows += reading('Inherited reach',(p.fangReach ?? 1).toFixed(2)+'×') +
        reading('Rest → now',turn(p.fangAngle)+' → '+turn(socketAngle(p,world.rules)));
      const traits=turns?.[i];
      if (Array.isArray(traits) && traits.length===2 && validBend(traits[0]) && validBend(traits[1]))
        rows += reading('Motor turn',turn(traits[0])) + reading('Touch turn',turn(traits[1]));
    } else if (world.rules >= WEAPON_RULES && p.fangAngle) rows += reading('Socket angle',turn(p.fangAngle));
    if (thorn && !surface) rows += reading('Venom',p.venom > 0 ? percent((p.venomStock ?? 0)/p.venom)+' full' : 'No production');
    rows += reading('Support',pair ? 'Triangle with '+pair.join(' and ') :
      links.length+' joint'+(links.length === 1 ? '' : 's'));
    if (Number.isFinite(reach?.axial) && reach.axial>0)
      rows += reading('Axial compliance',reach.axial.toFixed(2));
    if (p.edgeWear > 0) rows += reading('Edge wear',percent(p.edgeWear));
    if (p.rootStrain > 0) {
      rows += reading('Root strain',percent(p.rootStrain));
      strained=true;
    }
    if (p.toxinLoad > 0) {
      rows += reading('Toxin load',percent(p.toxinLoad));
      poisoned=true;
    }
  }
  if (armed || thorns) {
    if (last) rows += localComparison(last,'Fang '+lastCell,true);
    if (local) rows += '<p>↑ favors extension and ↓ favors withdrawal. Fold measures how much of the full stroke would hit the animal’s own tissue.</p>';
    if (armed && fraction(detail?.retraction)) rows += reading(bias ? 'Shared withdrawal' : 'Withdrawal bias',percent(detail.retraction));
    if (fraction(detail?.resistance)) rows += reading('Resistance trait',percent(detail.resistance));
    if (armed && bias) rows += '<p>Positive bias favors extension and negative bias favors withdrawal. All fangs share a withdrawal setting. ' +
      (usesRhythm(world.controller) ? 'Rhythm, touch and sight can change the command.' :
        'Each fang adds its bias to its neural command.') + ' Local energy limits how far the tip moves.</p>';
    if (turns) rows += '<p>Motor turn shows the direction a full extension command favors. Withdrawal reverses it. Touch on the fang or a joined cell can add to that turn or oppose it.</p>';
    if (surfaces) rows += '<p>A surface thorn grows from a working cell. Its short ivory point can stop a fang or cut tissue. The point carries no venom and takes no food.</p>';
    if (thorns>surfaces) rows += '<p>Fixed thorns can cut tissue and filters. They take no food. Violet shows stored venom. Ivory means the thorn is dry or empty.</p>';
    if (armed) rows += '<p>Extension is the fraction of available travel. Opposing joints can cancel it. A triangle means two neighbors of the fang are also joined. Lower axial compliance means less give under the same head-on force.</p>';
    if (strained) rows += '<p>Root strain records fatigue from recoil and weakens the next strike.</p>';
    if (poisoned) rows += '<p>The lime mark means toxin entered the tip. The load weakens attacks and fades over time.</p>';
  }
  if (envenomed) rows += '<p>Pink dots mark tissue hit by a venomous thorn. A 50% load halves the power available from local reserves. The dose fades as the cell clears it.</p>';
  const stock = detail?.stock;
  if (fraction(detail?.capacity) && detail.capacity && Array.isArray(stock) &&
      stock.length === body.massPoints.length && stock.every(fraction)) {
    let total=0, mass=0, best=0;
    for (let i=0; i<stock.length; i++) {
      const size = body.massPoints[i].radius**2;
      mass += size;
      total += size*stock[i];
      if (stock[i]>stock[best]) best=i;
    }
    if (mass>0) rows += reading('Toxin stores', percent(Math.min(1,total/(mass*detail.capacity)))+' full');
    if (total>0 && stock.length>1 && stock.some(n=>stock[best]-n>.001))
      rows += reading('Highest concentration','Cell '+(best+1));
    rows += '<p>Making toxin costs energy. A puncture releases some into the attacking fang. Larger cells can hold more.</p>';
  }
  if (!rows) return;
  const title = thorns ? (armed ? 'Fangs and thorns' : 'Thorns') : armed ? 'Fang mechanics' : 'Tissue defense';
  const summary = hit ? 'Self-injury' : envenomed ? 'Venom' : pair ? 'Facing fangs' : thorns ? thorns+' thorn'+(thorns===1?'':'s') :
    poisoned ? 'Toxin in fang' : strained ? 'Root strain' : triangles ? 'Triangle' :
    armed ? armed+' fang'+(armed===1?'':'s') : stock ? 'Toxin stores' : 'Self-injury';
  return { title, summary, html:'<section class="block" id="fangMechanics" tabindex="-1"><div class="sectionhead"><h2>'+
    title+'</h2><small>'+summary+'</small></div>'+(socket?fangInset(socket):'')+rows+'</section>' };
}
