import { validMotorGains } from '../full-sim/js/classes/motorGains.mjs';
import { lastLocalResponse } from '../full-sim/js/classes/localMotor.mjs';

// The observer reuses its sample. A selected detail can outlive that
// sample, both in a paused viewer and in a recording.
export function inspectLocalMotor(p) {
  if (p.detached || !validMotorGains(p)) return;
  const {foodGain,bodyGain,foldGain} = p;
  const sample = lastLocalResponse(p);
  return {foodGain,bodyGain,foldGain,...(sample && {sample:{...sample}})};
}

function direction(label,value) {
  const sign = Math.sign(value);
  const magnitude = Math.abs(value);
  const number = magnitude && magnitude<.01 ? magnitude.toPrecision(1) : magnitude.toFixed(2);
  const title = label+' '+(sign>0?'+':sign<0?'−':'')+number;
  return '<span class="motor-touch" data-sign="'+sign+'" title="'+title+'" aria-label="'+title+'">'+
    label+' '+(sign>0?'↑':sign<0?'↓':'–')+'</span>';
}

export function inheritedInputs(detail,vision,fang) {
  if (!validMotorGains(detail)) return '';
  const signs = vision ? [direction('Particles',detail.foodGain),direction('Bodies',detail.bodyGain)] : [];
  if (fang) signs.push(direction('Fold',detail.foldGain));
  return '<div class="reading"><small>Inherited</small><small>'+signs.join(' · ')+'</small></div>';
}

export function changedSample(detail,tick,vision,fang) {
  const s = detail?.sample;
  if (!s || !validMotorGains(detail) || !Number.isSafeInteger(s.tick) || s.tick<1 || !(s.tick<=tick) ||
      ![s.command,s.reference].every(v=>Number.isFinite(v) && v>=0 && v<=1) ||
      ![s.sight,s.fold].every(Number.isFinite) || (!vision && s.sight) || (!fang && s.fold) ||
      s.sight<Math.min(0,detail.foodGain,detail.bodyGain)-1e-12 ||
      s.sight>Math.max(0,detail.foodGain,detail.bodyGain)+1e-12 ||
      s.fold<Math.min(0,detail.foldGain) || s.fold>Math.max(0,detail.foldGain) ||
      (s.command-s.reference)*(s.sight+s.fold)<=0) return;
  return s;
}

// Compare one decision with the same inputs minus the local response.
// These are requested targets before power limits and mechanical contact.
export function localComparison(s,cell,fang,bearing=false) {
  const bar = (label,value) => '<div class="touch-reading"><span>'+label+
    '</span><span><i style="width:'+100*value+'%"></i></span><b>'+(100*value).toFixed(1)+'%</b></div>';
  const effects = [];
  if (s.sight) effects.push(direction('Sight',s.sight));
  if (s.fold) effects.push(direction('Fold',s.fold));
  const omit = !s.sight ? 'No fold input' : !s.fold ? 'No local sight' : 'Neither input';
  return '<div class="touch-sample"><h3>'+cell+' · Last change at '+s.tick.toLocaleString('en-US')+'</h3>'+
    '<small>'+effects.join(' · ')+'</small>'+bar(fang?'Extension target':bearing?'Rhythm effort':'Effort target',s.command)+
    bar(omit,s.reference)+'<p>'+(bearing?'Both bars show effort before adding the push from each eye.':'Same tick, before energy limits.')+
    ' The second bar keeps all other signals.</p></div>';
}
