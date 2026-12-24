import { NodeType as N, EyeTargetType } from '../full-sim/js/classes/constants.js';
import { DYE_CHEMISTRY_RULES } from '../full-sim/js/classes/dyeChemistry.mjs';
import { BEARING_RULES, EYE_RESPONSE_RULES, eyeRow } from '../full-sim/js/classes/eyeResponses.mjs';
import { motionPhenotype } from '../full-sim/js/classes/geneticMotion.mjs';
import { TOUCH_RULES, expressedTouch } from '../full-sim/js/classes/touchResponse.mjs';
import { validMotion } from '../full-sim/js/classes/motionGene.mjs';

const unit=x=>Number.isFinite(x) && x>=0 && x<=1;
const gain=x=>Number.isFinite(x) && Math.abs(x)<=1;

function ceiling({drive,senses,terms,neural,pulse,touch,depth=0,trend=0,gradient=0,local=0}){
  // Leave room for roundoff in the two sums, products and normalization.
  // All inhibitory or absent senses have an exact ceiling of zero.
  const safe=senses>0?senses+8*Number.EPSILON*(terms+1):0;
  // Group the additions exactly as the motor does near zero drive.
  const site=local>0?local+8*Number.EPSILON*(terms+1):0;
  return drive+safe+neural+pulse+touch+(depth+(trend+gradient))+site;
}

// applyGeneticMotion uses shared baseline drive for the swimmers and jets,
// with local phase and contact responses. Allow every favorable input to
// coincide, even if the clocks, visibility or geometry would prevent it.
// This bounds a NEW command. Losing an eye need not erase a held stroke.
export function inspectMotorReach(body,rules){
  if(!Number.isSafeInteger(rules) || rules<147 || !validMotion(body?.motionGene, undefined, rules) || !Array.isArray(body.massPoints))return;
  const g=motionPhenotype(body.motionGene);
  const separate=rules>=EYE_RESPONSE_RULES, chemical=rules>=DYE_CHEMISTRY_RULES;
  const direct=rules>=BEARING_RULES;
  if(separate!==Array.isArray(body.eyeResponses) || chemical!==Array.isArray(body.dyeReceptors))return;
  let touch=0, motors=0, held=false, neuron=false, senses=0, terms=0;
  let bearing=false, foodEye=false, bodyEye=false, foodGain=0, bodyGain=0;
  for(const p of body.massPoints){
    // The legacy strongest-sighting loop can still consume a detached
    // eye's last reading until it leaves the array.
    if(!separate && p.detached && p.nodeType===N.EYE && p.seesTarget)return;
    if(p.detached)continue;
    if(p.nodeType===N.SWIMMER || p.nodeType===N.JET){
      motors++;
      if(direct){
        foodGain=Math.max(foodGain,p.foodGain??0);
        bodyGain=Math.max(bodyGain,p.bodyGain??0);
      }
      touch=Math.max(touch,rules>=TOUCH_RULES?expressedTouch(g.touch,p.touchBias):g.touch);
      if(p.currentExertionLevel>0)held=true;
    }
    if(p.nodeType===N.NEURON)neuron=true;
    if(p.nodeType!==N.EYE)continue;
    // Rules 147 use one strongest sighting and a shared signed gain.
    // Later combineEyes divides by max(1, sum of nonnegative signals).
    // The direct drive is therefore bounded by the largest positive
    // coefficient across ALL living eyes and enabled chemical receptors.
    const row=separate && eyeRow(body.eyeResponses,p);
    const sight=separate?row?.drive:g.sight;
    if(!gain(sight))return;
    if(direct){
      if(!gain(row.radial)||!gain(row.lateral))return;
      if(row.radial || row.lateral)bearing=true;
      if(row.target===EyeTargetType.PARTICLE)foodEye=true;
      else if(row.target===EyeTargetType.FOREIGN_BODY_POINT)bodyEye=true;
    }
    senses=Math.max(senses,sight);
    terms++;
    if(chemical){
      const r=eyeRow(body.dyeReceptors,p);
      if(typeof r?.enabled!=='boolean' || !gain(r.drive) || !r.enabled && p.dyeSignal>0)return;
      if(r.enabled){senses=Math.max(senses,r.drive);terms++}
    }
  }
  if(!motors)return;
  // All learned eye readouts and exploration are inside modulate's tanh.
  // Allow the full inherited gain regardless of current power or weights.
  const gene=body.modulation?.gene;
  if(body.modulation && (typeof gene?.enabled!=='boolean' || !unit(gene.reliance)))return;
  const neural=neuron && gene?.enabled?gene.reliance:0;
  const report={motors,held,drive:g.drive,senses,terms,neural,pulse:g.pulse,touch};
  if(direct){
    // Only the scalar local response contributes to the rhythm. A
    // separate push from sight can start a stroke even at zero rhythm.
    report.local=Math.max(foodEye?foodGain:0,bodyEye?bodyGain:0);
    report.bearing=bearing;
  }
  // This is the best case over all tiles. An inhibitory response can
  // disappear in the shallows, even for a motor currently in deep water.
  if(g.depthDrive!==undefined)report.depth=Math.max(0,g.depthDrive);
  // Both the trend and its spatial counterpart range from −1 to +1.
  // Negative gains can raise effort on a shallowing path or a motor on
  // the shallower side. Steering changes alone cannot start a stroke.
  if(g.trendDrive!==undefined){
    report.trend=Math.abs(g.trendDrive);
    report.gradient=Math.abs(g.gradientDrive);
  }
  const upper=ceiling(report);
  return {...report,upper,blocked:upper<=0 && !bearing};
}

const signed=x=>!x?'0':(x<0?'−':'+')+(Math.abs(x)<.001?Math.abs(x).toPrecision(2):Math.abs(x).toFixed(3));

// A review may have no measurement or a damaged optional inspector row.
export function motorReachPanel(r){
  if(!r || !Number.isSafeInteger(r.motors) || r.motors<1 || typeof r.held!=='boolean' ||
     !gain(r.drive) || ![r.senses,r.pulse,r.touch,r.neural].every(unit) ||
     ((r.local!==undefined || r.bearing!==undefined) && (!unit(r.local) || typeof r.bearing!=='boolean')) ||
     (r.depth!==undefined && !unit(r.depth)) ||
     ((r.trend!==undefined || r.gradient!==undefined) && ![r.depth,r.trend,r.gradient].every(unit)) ||
     !Number.isSafeInteger(r.terms) || r.terms<0 || r.upper!==ceiling(r) || r.blocked!==(r.upper<=0 && !r.bearing))return '';
  const title=r.blocked?'Water motors cannot start a stroke':'Drive for a new water stroke';
  const detail=r.blocked?
    'Even together, the strongest inputs cannot push drive above zero for these swimmers and jets.'+
      (r.held?' An earlier command can still run.':''):
    r.bearing?'An eye can start a stroke even when the rhythm is silent. See Eye responses for its direction.':
    'A new stroke needs positive drive. These inputs may never peak together.';
  return `<div class="motor-reach"><h3>${title}</h3>
    <div class="reading"><span>${r.bearing?'Rhythm drive upper bound':'Drive upper bound'}</span><b>${signed(r.upper)}</b></div>
    <p>Base ${signed(r.drive)} · Pulse ${signed(r.pulse)} · Touch ${signed(r.touch)}${r.depth===undefined?'':' · Depth '+signed(r.depth)}${r.trend===undefined?'':' · Trend '+signed(r.trend)+' · Gradient '+signed(r.gradient)} · Eyes and dye ${signed(r.senses)}${r.local?' · Local sight '+signed(r.local):''} · Brain ${signed(r.neural)}</p>
    <p>${detail}</p></div>`;
}
