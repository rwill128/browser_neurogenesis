import { armRank } from './frameArms.mjs';
import { LINK_RULES, MOUTH_LINK_RULES } from '../full-sim/js/engine/linkTissue.mjs';
import { recentSevers } from './severView.mjs';
import { HIT_TICKS, LINK_BYTES } from './linkPacket.mjs';

export const linkChoices = [
  ['linkRing','Complete outer ring'],
  ['linkMouth','Mouth link'],
  ['linkFed','Link ate a particle · 24 ticks'],
  ['linkPhoto','Photosynthetic link'],
  ['linkCoat','Armored link'],
  ['linkBarb','Barbed link'],
  ['linkVenom','Venom stored in barbs'],
  ['linkFray','Frayed link'],
  ['linkSever','Severed brace · 24 ticks'],
  ['linkCut','Link struck by a fang or thorn · 24 ticks'],
  ['linkSting','Barbs struck another cell · 24 ticks'],
];
export const linkKeys = new Set(linkChoices.map(([key]) => key));

export function linkAvailable(world,key) {
  if (key==='linkMouth' || key==='linkFed') return world.hasLinkMouth ?? world.rules >= MOUTH_LINK_RULES;
  return world.hasLinkTissue ?? world.rules >= LINK_RULES;
}

const recent = (time,tick) => time <= tick && tick-time < HIT_TICKS;

export function linkMatch(world,body,key,severs) {
  if (!linkAvailable(world,key)) return false;
  if (key==='linkRing') return armRank(body,key)>0;
  if (key==='linkSever') return !!(severs ?? recentSevers(world))?.has(body.id);
  const { source } = body;
  // A recording's link rows and wounds can be searched directly without
  // unpacking every cell, joint, shell and weapon of the population.
  if (source) {
    const bytes = source.linkTissue;
    if (!bytes) return false;
    const start = body.linkOffset/2, end = start+body.springCount;
    for (let i=start; i<end; ++i) {
      const k = i*LINK_BYTES;
      if (!bytes[k]) continue;
      if (key === 'linkMouth' && source.linkMouth?.[i] ||
          key === 'linkFed' && source.linkMouth?.[i] && recent(source.linkMarks?.get(i)?.feedTick,world.tick) ||
          key === 'linkCoat' && bytes[k+3] || key === 'linkBarb' && bytes[k+4] ||
          key === 'linkVenom' && bytes[k+4] && bytes[k+6] || key === 'linkPhoto' && bytes[k+7] ||
          key === 'linkFray' && source.fray?.[i] ||
          key === 'linkCut' && source.linkMarks?.get(i)?.cutTick !== undefined ||
          key === 'linkSting' && source.linkMarks?.get(i)?.stingTick !== undefined) return true;
    }
    return false;
  }
  for (const s of body.springs ?? []) {
    if (s.girth === undefined || s.detached) continue;
    if (key === 'linkMouth' && s.mouth > 0 ||
        key === 'linkFed' && s.mouth > 0 && recent(s.feedTick,world.tick) ||
        key === 'linkCoat' && (s.coat ?? s.armor) > 0 || key === 'linkBarb' && s.barb > 0 ||
        key === 'linkVenom' && s.barb > 0 && s.venomStock > 0 || key === 'linkPhoto' && s.photo > 0 ||
        key === 'linkFray' && s.fray > 0 || key === 'linkCut' && recent(s.cutTick,world.tick) ||
        key === 'linkSting' && recent(s.stingTick,world.tick)) return true;
  }
  return false;
}

export function linkPanel(world,body,reading,dot,upkeep) {
  if (!(world.rules >= LINK_RULES)) return '';
  let total=0, mouths=0, fed, green=0, armored=0, barbed=0, charged=0, frayed=0, wound, cut, sting;
  for (const s of body.springs ?? []) {
    if (s.girth === undefined || s.detached) continue;
    ++total;
    if (s.mouth > 0 && world.rules >= MOUTH_LINK_RULES) {
      ++mouths;
      if (recent(s.feedTick,world.tick) && (!fed || fed.feedTick < s.feedTick)) fed = s;
    }
    if (s.photo > 0) ++green;
    if ((s.coat ?? s.armor) > 0) ++armored;
    if (s.barb > 0) {
      ++barbed;
      if (s.venomStock > 0) ++charged;
    }
    if (s.fray > 0) {
      ++frayed;
      if (!wound || wound.fray < s.fray) wound = s;
    }
    if (recent(s.cutTick,world.tick) && (!cut || cut.cutTick < s.cutTick)) cut = s;
    if (recent(s.stingTick,world.tick) && (!sting || sting.stingTick < s.stingTick)) sting = s;
  }
  const torn=recentSevers(world)?.get(body.id);
  const ring = armRank(body,'linkRing');
  if (!(upkeep > 0 || ring || mouths || green || armored || barbed || frayed || cut || torn)) return '';
  const pair = s => 'Cells '+(body.massPoints.indexOf(s.p1)+1)+'–'+(body.massPoints.indexOf(s.p2)+1);
  let rows='';
  if (ring) rows+=reading('Complete outer ring',ring+' arms');
  if (mouths) rows+=reading(dot('#ffd479')+'Mouth links',mouths);
  if (fed) rows+=reading('Last particle caught',pair(fed));
  if (green) rows+=reading(dot('#b4fa58')+'Photosynthetic',green);
  if (armored) rows+=reading(dot('#549bff')+'Armor remaining',armored);
  if (barbed) rows+=reading(dot('#ff763b')+'Barbed',barbed);
  if (charged) rows+=reading(dot('#fc63da')+'Carrying venom',charged);
  if (Number.isFinite(upkeep) && upkeep>0)
    rows+=reading('Link upkeep', (upkeep<.01 ? '&lt;0.01' : upkeep.toFixed(2))+' energy/s');
  if (sting) rows+=reading('Last barb strike',pair(sting));
  if (cut) rows+=reading('Last fang or thorn hit',pair(cut));
  if (torn) for (const [,i,j] of torn) rows+=reading(dot('#ff9430')+'Brace torn','Cells '+(i+1)+'–'+(j+1));
  if (wound) rows+=reading(dot('#ff6949')+(frayed>1?'Most frayed':'Frayed'),pair(wound));
  return '<section class="block" id="livingLinks"><div class="sectionhead"><h2>Living links</h2><small>'+
    total+(total===1?' link':' links')+'</small></div>'+rows+'</section>';
}
