import { RECORD_WORDS } from './gpuLifecycle.mjs';
import { CELL_ROLES } from './gpuPopulation.mjs';
import { PURSUIT_WORDS, AVOIDANCE_OFFSET, decodeGreenResponse } from './gpuPursuit.mjs';
import { greenInspector } from './gpuGreen.mjs';
import { leafLinkBonus, LEAF_LINK_LIMIT } from './gpuLeafLinks.mjs';
import { PREY_WORDS, PREY_STORAGE } from './gpuPrey.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { VIOLET_REGROW_TICKS } from './gpuNursery.mjs';
import { fangUpkeepFactor } from './gpuFangUpkeep.mjs';
import { DIGESTER, DIGEST_RATE, GUT_CONTACT_LOSS, gutCapacity, huntingLimit } from './gpuDigestion.mjs';
import { birthPlans } from './gpuBirthPlans.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { nodeNames } from './tissues.mjs';
import { SWIVEL } from './gpuSwivel.mjs';
import { feedingGroup, matchesCreatureType, populateCreatureTypes, startingPlanLabel } from './gpuCreatureTypes.mjs';

const EXTENSIBLE='extensible';

function cellName(kind) {
  if(kind===SWIVEL) return 'Swivel';
  return kind===DIGESTER ? 'Gut' : kind===VIOLET_POISON ? 'Poison' : kind===BLUE_ARMOR ? 'Blue armor' :
    kind===-1 ? 'Thorn' : nodeNames[kind] ?? 'Cell';
}

// Build this once from the first requested finder snapshot of a pause.
// Cell searches carry plain roles. The other finders carry render codes
// with growth and inherited additions in the high bits.
export function indexFeedingTraits({records,live,pattern,pigments,pursuit,preferences,dye,digestion}) {
  const avoidance = new Map(), prey = new Map(), green = new Map();
  if (!pursuit && !preferences && !dye) return {avoidance,prey,green};
  const words = new Uint32Array(records.buffer,records.byteOffset,records.length);
  for (let o=0; o<words.length; o+=RECORD_WORDS) {
    const first=words[o], end=first+words[o+1], id=words[o+4], slot=o/RECORD_WORDS;
    let mouth=false, motor=false, fang=false, guts=0;
    for (let j=first; j<end; j++) {
      if (live[4*j+2]<=0) continue;
      const role=pattern ? pattern[4*j+2] : (pigments[4*j+3]+1)%16-1;
      if (role===NodeType.EATER) mouth=true;
      if (role===NodeType.JET || role===NodeType.FOOT || role===NodeType.SWIMMER) motor=true;
      if (role===NodeType.PREDATOR) fang=true;
      if (role===DIGESTER) guts++;
    }
    if (mouth && pursuit) {
      const k=PURSUIT_WORDS*slot+AVOIDANCE_OFFSET;
      avoidance.set(id,{ enabled:pursuit[k]>0, range:pursuit[k+1], strength:pursuit[k+2], motor });
    }
    if (dye && (fang || dye[4*slot])) {
      const [leaves,sources,boost,response]=dye.subarray(4*slot,4*slot+4);
      const links=4*(words.length/RECORD_WORDS)+2*slot;
      green.set(id,{leaves,sources,boost,linked:dye[links],linkBoost:dye[links+1],
        motor,smell:fang ? decodeGreenResponse(response) : null});
    }
    const p=PREY_WORDS*slot;
    const perGut=preferences?.[p+23];
    if (fang && perGut>1) {
      let mask=0, shift=0;
      for (let i=0; i<8; i++) {
        const value=preferences[p+12+i];
        if (Math.abs(value)>Math.abs(shift)) { mask=i; shift=value; }
      }
      // A gut can grow or disappear after this tick's digestion. Count
      // living tissue just as the next hunting decision will.
      const bank=14*(words.length/RECORD_WORDS)+4*slot;
      prey.set(id,{ weights:preferences.slice(p,p+4), cutoff:preferences[p+20], mask, shift,
        perGut, guts, limit:huntingLimit(perGut,guts), raw:digestion[bank], converted:digestion[bank+1] });
    }
  }
  return {avoidance,prey,green};
}

// Build one compact index on the first cell search of a pause. Keep only
// the living coordinates, not the four large GPU storage snapshots. The
// same body can appear in several searches without copying its geometry.
export function indexCellTypes({records,positions,live,pattern,jointIndex},cellCount) {
  const words = new Uint32Array(records.buffer,records.byteOffset,records.length);
  const xy = new Float32Array(2*cellCount);
  const bodies = [];
  let at = 0;
  for (let o=0; o<words.length; o+=RECORD_WORDS) {
    const first = words[o], count = words[o+1];
    if (!count) continue;
    const start = at;
    // Role -1 is a thorn. A body has at most 64 sites.
    const counts = new Uint8Array(CELL_ROLES.length);
    for (let i=first; i<first+count; i++) {
      const k = 4*i;
      if (live[k+2]<=0) continue;
      counts[pattern[k+2]+1]++;
      xy[at++] = positions[k];
      xy[at++] = positions[k+1];
    }
    if (at===start) continue;
    const k=4*(o/RECORD_WORDS);
    bodies.push({id:words[o+4], generation:words[o+6], founder:words[o+7], children:words[o+24],
      tracking:jointIndex?.[k]??0, telescopes:jointIndex?.[k+1]??0,
      extension:jointIndex?.[k+2]??0, limit:jointIndex?.[k+3]??0,
      counts, cells:(at-start)/2, xy:xy.subarray(start,at), span:words.slice(o,o+4)});
  }
  return role => {
    if (typeof role==='function') return bodies.filter(role).sort((a,b)=>
      b.cells-a.cells || b.children-a.children || a.id-b.id);
    if(role===EXTENSIBLE) return bodies.filter(b=>b.telescopes).sort((a,b)=>
      b.extension-a.extension || b.telescopes-a.telescopes || b.limit-a.limit || a.id-b.id);
    const k=role+1;
    return bodies.filter(b=>b.counts[k]).sort((a,b)=>
      (role===SWIVEL && b.tracking-a.tracking) ||
      b.counts[k]*a.cells-a.counts[k]*b.cells || b.counts[k]-a.counts[k] ||
      b.children-a.children || a.id-b.id);
  };
}

// Only run this search on request, against one completed pause. Slots are
// reused. Resolve the ancestral plan from the original core size,
// and use lifetime IDs for both generations of the parent/child display.
export function addedAnatomy({records,positions,live,plan,pigments,edges}) {
  const words = new Uint32Array(records.buffer,records.byteOffset,records.length);
  const alive = new Map(), bodies = new Map(), partners = new Map();
  for (let o=0; o<words.length; o+=RECORD_WORDS) {
    // A living relative can have lost any cell, including the first.
    const first = words[o], end = first+words[o+1];
    for (let i=first; i<end; i++) {
      if (live[4*i+2]<=0) continue;
      alive.set(words[o+4],o);
      break;
    }
  }

  // Materialize sites only for matches and their living relatives.
  function describe(o) {
    if (bodies.has(o)) return bodies.get(o);
    const first = words[o], count = words[o+1], core = words[o+12], original = words[o+15];
    const sites = [], roles = new Map(), layout = [];
    const added = core-original;
    let grown = 0, blue = 0, blueLinks = 0, violet = 0, spent = 0, detached = 0;
    for (let j=0; j<count; j++) {
      const k = 4*(first+j), instruction = 12*(first+j);
      // Offsets relative to the first cell ignore centroid shifts when
      // a duplicate changes the center of mass.
      if (j<core) layout.push(pigments[k+3],plan[instruction+6],
        plan[instruction]-plan[12*first],plan[instruction+1]-plan[12*first+1]);
      // A spent tip remains in the inherited plan, but has no live
      // geometry to frame until its parent body pays for a replacement.
      if (pigments[k+3]%16===VIOLET_POISON) {
        if (live[k+2]) violet++;
        else if (live[k+3]===-1) detached++;
        else spent++;
      }
      if (!live[k+2]) continue;
      if (pigments[k+3]%16===BLUE_ARMOR) blue++;
      const x = positions[k], y = positions[k+1], radius = plan[instruction+6]*1.5;
      sites.push({ x:x-radius, y:y-radius },{ x:x+radius, y:y+radius });
      if (j>=core) grown++;
      else if (j>=original) {
        const name = cellName(pigments[k+3]-32);
        roles.set(name,(roles.get(name) ?? 0)+1);
      }
    }
    // Compare the birth mesh independently of current bending, rotation,
    // or later growth. Only include links between cells present at birth.
    for (let j=0; j<words[o+3]; j++) {
      const k = 4*(words[o+2]+j);
      const a = edges[k]-first, b = edges[k+1]-first;
      if (blue && a!==b && live[4*edges[k]+2] && live[4*edges[k+1]+2]) {
        const u = pigments[4*edges[k]+3]%16, v = pigments[4*edges[k+1]+3]%16;
        if (u!==VIOLET_POISON && v!==VIOLET_POISON && (u===BLUE_ARMOR || v===BLUE_ARMOR)) blueLinks++;
      }
      if (a!==b && a<core && b<core) layout.push(a,b,edges[k+2]);
    }
    const body = { founder:words[o+7], id:words[o+4], parent:words[o+5], generation:words[o+6],
      children:words[o+24], core, original, added, grown, blue, blueLinks, violet, spent, detached,
      roles, sites, layout, span:words.slice(o,o+4) };
    bodies.set(o,body);
    return body;
  }

  function offer(body,relative,rank) {
    if ((partners.get(body)?.rank ?? 0)<rank) partners.set(body,{ relative,rank });
  }
  const changed = o => words[o+12]>words[o+15];
  for (const o of alive.values()) {
    const p = alive.get(words[o+5]);
    if (p===undefined || (!changed(o) && !changed(p))) continue;
    const child = describe(o), parent = describe(p);
    const alike = child.core===parent.core && child.layout.length===parent.layout.length &&
      child.layout.every((v,i)=>Math.abs(v-parent.layout[i])<.0001);
    const rank = alike ? 1 : 2+Math.abs(child.core-parent.core);
    // Display a difference first, then prefer the direct parent over
    // another offspring reporting the same change in the other direction.
    offer(child,parent,rank+.25);
    offer(parent,child,rank);
  }
  const matches = [];
  for (const o of alive.values()) {
    if (!changed(o)) continue;
    const body = describe(o);
    if (!body.added) continue;
    const { relative,rank } = partners.get(body) ?? { rank:0 };
    matches.push({ ...body,relative,rank });
  }
  return matches.sort((a,b)=>b.rank-a.rank || b.added-a.added ||
    b.children-a.children || b.generation-a.generation || a.id-b.id);
}

// Existing rankings favor visible parent/child comparisons. Preserve
// that order inside each group while giving every novel mesh one turn.
export function orderByShape(matches,novel) {
  const first=[], rest=[], seen=new Set();
  for(const body of matches){
    const shape=novel.get(body.id);
    if(shape===undefined || seen.has(shape)){rest.push(body);continue;}
    seen.add(shape);
    first.push(body);
  }
  return first.concat(rest);
}

// A fang is present only if its cell is alive. A competing source of
// energy anywhere in the blueprint counts, even before that part grows.
// Bite timestamps are transient, cleared on birth and on opening a save.
export function fangFeeders({records,positions,live,pigments,events,digestion},tick) {
  const words = new Uint32Array(records.buffer,records.byteOffset,records.length);
  const pulse = new Uint32Array(events.buffer,events.byteOffset,events.length);
  const gutStart = 14*(words.length/RECORD_WORDS);
  const matches = [];
  for (let o=0; o<words.length; o+=RECORD_WORDS) {
    const first = words[o], count = words[o+1];
    if (!count) continue;
    let fangs = 0, guts = 0, activeTissues = 0, lastMeal = 0, mouth = false, leaf = false;
    for (let j=first; j<first+count; j++) {
      const k = 4*j;
      // Strip growth (+16) and inherited addition (+32) markers while
      // preserving the distinct thorn code (-1).
      const organ = (pigments[k+3]+1)%16-1;
      // Only living, energy-storing cells count toward the upkeep threshold.
      const active = live[k+2]>0 && live[k+1]>0;
      if (active) activeTissues++;
      if (active && organ===DIGESTER) guts++;
      if (organ===NodeType.EATER) mouth = true;
      if (organ===NodeType.PHOTOSYNTHETIC) leaf = true;
      if (organ!==NodeType.PREDATOR) continue;
      if (active) fangs++;
      if (pulse[k]>words[o+8] && pulse[k]<=tick) lastMeal = Math.max(lastMeal,pulse[k]);
    }
    if (!fangs) continue;
    const sites = [];
    for (let j=first; j<first+count; j++) {
      const k = 4*j;
      if (live[k+2]) sites.push({x:positions[k],y:positions[k+1]});
    }
    const gut = gutStart+4*(o/RECORD_WORDS);
    matches.push({id:words[o+4], generation:words[o+6], children:words[o+24], sites,
      guts, raw:digestion?.[gut] ?? 0, converted:digestion?.[gut+1] ?? 0,
      fangs, activeTissues, mouth, leaf, strict:!mouth && !leaf, lastMeal, span:words.slice(o,o+4)});
  }
  return matches.sort((a,b)=>b.strict-a.strict || b.lastMeal-a.lastMeal || a.id-b.id);
}

export function anatomyFinder(sim,camera,readScene) {
  const $ = id => document.getElementById(id);
  const panel = $('gpuCensus'), find = $('gpuFind'), nav = $('watchNav'), tag = $('focus');
  const cellMix = $('gpuCellMix');
  const typeSelect = $('gpuType'), typeGo = $('gpuTypeGo'), typeStatus = $('gpuTypeStatus');
  populateCreatureTypes(typeSelect);
  const plans = birthPlans(()=>sim.scene,nav.parentElement);
  const steps = [...nav.querySelectorAll('[data-step]')];
  const close = $('closeWatch'), details = $('watchSubject');
  const parts = { button:find, label:$('gpuFindLabel'), name:'added parts' };
  const feeders = { button:$('gpuFindFangs'), label:$('gpuFangLabel'), name:'fang feeders' };
  const extensors = { button:$('gpuFindExtensors'), label:$('gpuExtensorLabel'), name:'extensible links', role:EXTENSIBLE };
  const extensorHint=extensors.button.title;
  const armor = { button:$('gpuFindArmor'), label:$('gpuArmorLabel'), name:'blue armor' };
  const poison = { button:$('gpuFindPoison'), label:$('gpuPoisonLabel'), name:'violet poison' };
  const armorHint = armor.button.title;
  const poisonHint = poison.button.title;
  const lists = [parts,feeders,extensors,armor,poison];
  close.title = 'Back to population (Esc)';
  close.setAttribute('aria-label','Back to population');
  const novelty = document.createElement('span');
  novelty.id='gpuNovelty';
  const shapeHint='Compares the connections at birth with every starting body and its later growth stages. Ignores cell numbering, size and organ type.';
  const legend = document.createElement('small');
  const gut = document.createElement('div');
  gut.id = 'gpuDigestion';
  const appetite = document.createElement('strong'), stock = document.createElement('span');
  gut.append(appetite,stock);
  gut.title = 'Each living gut cell stores '+gutCapacity(1)+' units of raw prey. Excess is lost. '+
    'The inherited threshold per gut determines when hunting can resume. A hungry animal may still refuse prey. Gold sacs glow during digestion. '+
    'Touching a rock or another organism, including a link, fang or thorn, drains up to '+
    (100*GUT_CONTACT_LOSS)+'% of that gut cell’s energy capacity once per tick.';
  const avoidance = document.createElement('span');
  const plume = document.createElement('span');
  plume.id = 'gpuGreen';
  plume.title = 'Each chloroplast converts its share of sunlight more efficiently when directly connected to other living chloroplasts. '+
    'One neighbor gives a '+100*leafLinkBonus(1)+'% bonus, two give '+100*leafLinkBonus(2)+'% and six give '+100*leafLinkBonus(6)+'%. '+
    'Beyond six the bonus rises more slowly toward '+100*LEAF_LINK_LIMIT+'%. '+
    'Percentages are averages across living chloroplasts. Darkness still yields no energy. '+
    'Mint dots mark emitters. Green dye also helps nearby chloroplasts that release none. '+
    'Fangs can steer toward stronger or weaker dye. The weight sets its influence when the gradient is steep.';
  avoidance.id = 'gpuAvoidance';
  avoidance.title = 'A working mouth can sense nearby fangs. The closer a fang gets, the more strongly escape competes with feeding. Movement still requires a powered swimmer, jet or foot.';
  const prey = document.createElement('div');
  prey.id = 'gpuPrey';
  prey.title = 'Positive weights favor a trait. Negative weights discourage it. Gene match compares eight surface genes with an inherited target. The bite score combines these traits with experience. The last row shows the strongest change learned from bites.';
  const scores = document.createElement('div');
  scores.className = 'prey-scores';
  const tissues = ['Chloroplasts','Mouths','Fangs'];
  const weights = [...tissues,'Gene match'].map(name => {
    const label = document.createElement('span'), score = document.createElement('b');
    label.append(name+' ',score);
    scores.append(label);
    return score;
  });
  const cutoff = document.createElement('div'), learned = document.createElement('div');
  prey.append('Inherited prey preferences',scores,cutoff,learned);
  const key = document.createElement('div');
  key.id = 'gpuBiteKey';
  key.innerHTML = '<span>Took prey</span><span>Injured</span><span>Blocked</span><span>Self-injury</span>';
  const kin = document.createElement('button');
  kin.id = 'gpuRelative';
  kin.type = 'button';
  const summary = document.createElement('div'), senses = document.createElement('div');
  summary.append($('watchKind'),details,novelty,gut,legend,key,kin);
  senses.append(plume,avoidance,prey);
  nav.firstElementChild.append(summary,senses);
  nav.firstElementChild.setAttribute('aria-live','polite');
  tag.classList.add('contour');
  let compare, pause, active, novel, selected, comparing, byCell, traits;
  const inspectors = new WeakMap();

  function hide() {
    nav.hidden = tag.hidden = true;
    selected = null;
    plans.hide();
  }
  function clear() {
    hide();
    pause = active = novel = byCell = traits = null;
    for (const list of lists) list.examples = null;
  }
  function setSimulation(next) {
    clear();
    compare = null;
    sim = next;
  }
  function show(census) {
    pause = census;
    typeSelect.disabled = typeGo.disabled = !census.population;
    typeStatus.hidden = true;
    feeders.button.disabled = !census.population || !sim.scene.fangView?.events;
    feeders.label.textContent = feeders.button.disabled ? 'No active fangs' : 'Find fang feeders';
    $('gpuFangCount').textContent = '';
    extensors.button.hidden = extensors.button.disabled = !census.extensibleLinks;
    extensors.label.textContent = 'Find extensible links';
    if(census.extensibleLinks){
      $('gpuExtensorCount').textContent = census.extensibleLinks.toLocaleString();
      extensors.button.title = extensorHint+' Organisms with extensible links · '+census.extensibleBodies.toLocaleString();
    }
    armor.button.disabled = !census.blueArmor;
    armor.label.textContent = census.blueArmor ? 'Find blue armor' : 'No blue armor';
    armor.button.title = armorHint+(census.blueArmor ?
      ' Living parents with blue armor · '+census.blueArmorParents.toLocaleString() : '');
    $('gpuArmorCount').textContent = census.blueArmor.toLocaleString();
    poison.button.disabled = !census.violetPoison;
    poison.label.textContent = census.violetPoison ? 'Find violet poison' : 'No violet poison';
    poison.button.title = poisonHint+(census.violetPoison ?
      ' Armed organisms · '+census.violetReady.toLocaleString()+' / Living parents · '+census.violetPoisonParents.toLocaleString() : '');
    $('gpuPoisonCount').textContent = census.violetPoison.toLocaleString();
    const eaten = $('gpuEaten');
    eaten.hidden = !census.preyEaten;
    eaten.querySelector('b').textContent = census.preyEaten.toLocaleString();
    eaten.title = 'A successful fang strike swallows the whole organism.\n'+
      'Kills through cells · '+(census.preyEaten-census.linkKills).toLocaleString()+'\n'+
      'Kills through links · '+census.linkKills.toLocaleString()+'\n'+
      'Total cells eaten · '+census.cellsEaten.toLocaleString();
    const deaths = $('gpuPoisonDeaths');
    deaths.hidden = !census.poisonDeaths;
    deaths.querySelector('b').textContent = census.poisonDeaths.toLocaleString();
    deaths.title = 'Poison spent since opening this world · '+census.violetTipHits.toLocaleString()+
      ' on tips / '+census.violetStemHits.toLocaleString()+' on stems. Multiple hits can kill the same attacker.';
    $('gpuCountNovel').hidden=true;
    find.disabled = !census.evolved;
    $('gpuFindLabel').textContent = census.evolved ? 'Find added parts' : 'No living bodies with additions';
    $('gpuFindCount').textContent = census.evolved.toLocaleString();
    $('gpuEdited').textContent = census.structuralBirths.toLocaleString();
    $('gpuPassed').textContent = census.inheritedPlans.toLocaleString();
  }
  function draw() {
    if (!selected) return;
    if (selected.w!==camera.view.w || selected.h!==camera.view.h) frame(selected.body);
    const {x,y} = camera.screenPos(selected);
    const bottom = y+selected.depth*camera.view.z;
    tag.hidden = x<0 || x>camera.view.w || bottom<0 || bottom>camera.view.h-40;
    if (!tag.hidden) {
      tag.style.left = x+'px';
      tag.style.top = bottom+'px';
    }
  }

  function showParts(body,relative,example) {
    novelty.title = shapeHint;
    details.removeAttribute('title');
    details.textContent = 'At birth · '+body.original+' original + '+body.added+' added';
    novelty.textContent = novel.has(body.id) ? 'New pattern of connections' : 'Matches a starting plan';
    novelty.classList.toggle('new',novel.has(body.id));
    kin.hidden = !relative;
    if (relative) {
      const label = relative.id===body.parent ? 'parent' : 'child';
      const diff = relative.core-body.core;
      const note = diff ? Math.abs(diff)+(diff>0 ? ' more' : ' fewer')+(Math.abs(diff)===1 ? ' cell' : ' cells') :
        example.rank<2 ? 'same birth layout' : 'different birth layout';
      kin.textContent = 'Show '+label+' #'+relative.id+' · '+note;
      kin.title = 'Compares organ types, size, arrangement and links at birth.';
    }
    legend.classList.toggle('blue',active===armor);
    legend.classList.toggle('violet',active===poison);
    if (active===poison) {
      details.textContent = 'Poison · '+body.violet+' armed · '+body.spent+' spent'+
        (body.detached ? ' · '+body.detached+' detached' : '');
      legend.textContent = body.violet || body.spent ?
        'A fang touching the tip or stem kills the attacker. A spent tip needs its support, '+VIOLET_REGROW_TICKS+' ticks, energy and space to regrow.' :
        body.detached ? 'The poison tip broke away when its support was eaten.' : 'This relative has no poison.';
      legend.title = poisonHint;
    } else if (active===armor) {
      details.textContent = body.blue+(body.blue===1 ? ' blue cell' : ' blue cells')+' · '+
        body.blueLinks+(body.blueLinks===1 ? ' blue link' : ' blue links');
      legend.textContent = body.blue ? 'Blue cells and links block fangs and thorns. Gaps leave tissue exposed.' :
        'This relative has no blue armor.';
      legend.title = armorHint;
    } else {
      const roles = Array.from(body.roles,([name,n]) => name+(n>1 ? ' × '+n : '')).join(', ');
      legend.textContent = [roles && 'Gold · '+roles, body.spent && 'Spent poison × '+body.spent,
        body.grown && 'White · '+body.grown+' grown'].filter(Boolean).join('  /  ');
      legend.title = 'Gold marks inherited additions. White marks cells grown after birth.';
    }
    plans.show(body,relative);
  }

  function showFeeder(body) {
    const diet = body.strict ? 'No mouth or chloroplast' :
      body.mouth && body.leaf ? 'Mouth and chloroplast in plan' : body.mouth ? 'Mouth in plan' : 'Chloroplast in plan';
    details.title = 'The inherited plan includes food sources lost to bites or still to grow.';
    details.textContent = body.fangs+(body.fangs===1 ? ' fang' : ' fangs')+' · '+diet;
    const factor = fangUpkeepFactor(body.fangs,body.activeTissues);
    legend.classList.remove('blue','violet');
    legend.textContent = 'Fang upkeep '+factor.toFixed(2)+'× · '+body.fangs+'/'+body.activeTissues+' cells';
    legend.title = 'Fangs cost more to maintain above two-thirds of active cells. Armor, poison and dormant buds are excluded.';
    const age = pause.tick-body.lastMeal;
    novelty.textContent = !body.lastMeal ? 'No prey taken since opening' : age===0 ? 'Took prey this tick' :
      'Took prey '+age.toLocaleString()+(age===1 ? ' tick ago' : ' ticks ago');
    novelty.title = 'Mint marks raw prey collected by a fang. Opening a save clears bite history.';
    novelty.classList.toggle('new',!!body.lastMeal);
    kin.hidden = true;
  }

  function showAppetite({perGut,guts,limit,raw,converted}) {
    const amount = x => x>0 && x<.01 ? '<0.01' : String(Number(x.toFixed(2)));
    const capacity = gutCapacity(guts);
    appetite.textContent = !guts ? 'No gut cells · Cannot hunt' :
      raw>=capacity ? 'Full · Hunting paused' : raw>=limit ? 'Satisfied · Hunting paused' : 'Hungry';
    appetite.className = !guts ? 'missing' : raw>=limit ? 'full' : 'hungry';
    const rows = [guts ? 'Stored prey '+amount(raw)+' / '+capacity : 'No storage or digestion',
      (guts ? 'Hunts below '+amount(limit) : 'Inherited threshold')+' · '+amount(perGut)+' per gut'];
    if (guts) rows.push(guts+(guts===1 ? ' gut cell' : ' gut cells')+' · up to '+amount(guts*DIGEST_RATE)+'/tick',
      'Digested '+amount(converted)+' this tick');
    stock.textContent = rows.join('\n');
  }

  function showCells(body) {
    kin.hidden = true;
    legend.classList.remove('blue','violet');
    novelty.classList.remove('new');
    novelty.removeAttribute('title');
    if(active===extensors){
      const percent=n=>(100*n).toFixed(1).replace(/\.0$/,'')+'%';
      details.textContent=body.telescopes+(body.telescopes===1?' extensible link':' extensible links');
      details.title=extensorHint;
      novelty.textContent='Extension +'+percent(body.extension)+' · max +'+percent(body.limit);
      novelty.title='Current increase in resting length and the inherited limit for the most extended link. Contact can still bend or compress it.';
      legend.textContent='The gold collars turn mint as the link extends.';
      legend.title=novelty.title;
      return;
    }
    const k = active.button===typeGo ? -1 : active.role+1;
    if (active.button===typeGo) {
      details.textContent = feedingGroup(body)[1]+' · '+body.cells+(body.cells===1 ? ' live cell' : ' live cells');
      details.title = 'Largest living bodies first. Feeding groups use the organs present now.';
      novelty.textContent = 'Starting plan · '+startingPlanLabel(body,sim.scene.world.population);
      novelty.title = 'The original ancestor’s body plan. Descendants can evolve different shapes.';
    } else {
      const count = body.counts[k];
      details.textContent = active.name+' · '+count+' of '+body.cells+(body.cells===1 ? ' cell' : ' cells');
      details.title = 'Ordered by the share of living cells of this type, highest first.';
      const percent = (count/body.cells).toLocaleString(undefined,{style:'percent',maximumFractionDigits:1});
      novelty.textContent = percent+' of its living cells';
    }
    if(active.role===SWIVEL){
      details.title='Organisms with the most swivels tracking targets come first.';
      novelty.textContent=body.tracking+' of '+body.counts[k]+' tracking a target';
      legend.textContent='The pointer follows the arm and turns mint while tracking.';
      legend.title=active.button.title;
      return;
    }
    const others = [];
    body.counts.forEach((n,i)=>{
      if (n && i!==k) others.push([cellName(i-1),n]);
    });
    const names = others.sort((a,b)=>b[1]-a[1]).map(([name,n])=>name+(n>1 ? ' × '+n : ''));
    legend.textContent = names.slice(0,2).join(' · ')+(names.length>2 ? ' +'+(names.length-2)+' more' : '');
    legend.title = names.join(', ');
  }

  function choose(step,compare = false) {
    const { examples } = active;
    const index = active.index = (active.index+step+examples.length)%examples.length;
    const example = examples[index];
    nav.firstElementChild.scrollTop = 0;
    comparing = compare;
    const body = compare ? example.relative : example;
    const relative = compare ? example : example.relative;
    panel.hidden = true;
    nav.hidden = false;
    nav.querySelector('output').textContent = (index+1)+' / '+examples.length;
    for (const b of steps) b.disabled = examples.length===1;
    $('watchKind').textContent = '#'+body.id+' · Gen '+body.generation+' · '+body.children+
      (body.children===1 ? ' child' : ' children');
    if (active.role!=null) showCells(body);
    else if (active===feeders) showFeeder(body);
    else showParts(body,relative,example);
    const profile = traits.prey.get(body.id);
    const dye = traits.green.get(body.id);
    plume.hidden = !dye;
    if (dye) {
      const rows = [];
      if (dye.leaves) rows.push('Avg. light conversion +'+(100*(dye.linkBoost+dye.boost)).toFixed(1)+'%',
        'Links +'+(100*dye.linkBoost).toFixed(1)+'% · '+dye.linked+'/'+dye.leaves+' linked',
        'Green dye +'+(100*dye.boost).toFixed(1)+'% · '+dye.sources+'/'+dye.leaves+' emitting');
      if (dye.smell!=null) {
        const paused = dye.smell>0 && profile && profile.raw>=profile.limit;
        rows.push(!dye.smell ? 'Dye scent · off' :
          'Dye scent · seek '+(dye.smell>0?'stronger':'weaker')+' · '+
            Math.round(100*Math.abs(dye.smell))+'%'+(paused ? ' (paused)' : ''));
        if (dye.smell && !dye.motor) rows.push('No live movement cells');
      }
      plume.textContent = rows.join('\n');
    }
    const trait = traits.avoidance.get(body.id);
    avoidance.hidden = !trait;
    if (trait) {
      avoidance.textContent = trait.enabled ?
        'Fang avoidance gene · on\n'+Math.round(trait.range)+' units · '+Math.round(100*trait.strength)+
          '% max steering'+(trait.motor ? '' : '\nNo live movement cells') :
        'Fang avoidance gene · off';
    }
    gut.hidden = prey.hidden = !profile;
    if (profile) {
      showAppetite(profile);
      const signed = n => !n ? '0' : Math.abs(n)<.005 ? '≈0' : (n>0 ? '+' : '−')+Math.abs(n).toFixed(2);
      weights.forEach((score,i) => {
        const value = profile.weights[i];
        score.textContent = signed(value);
        score.className = value>0 ? 'favor' : value<0 ? 'avoid' : '';
      });
      cutoff.textContent = 'Refuses to bite below '+signed(profile.cutoff);
      const group = tissues.filter((_,i)=>profile.mask & (1<<i)).join(' + ') || 'None of the three';
      learned.textContent = profile.shift ? 'Learned · '+group+' '+signed(profile.shift) : 'No learned change from bites';
    }
    frame(body);
    tag.firstElementChild.textContent = 'Organism #'+body.id;
    draw();
  }
  function frame(body) {
    // Leave room above for the world readout and below for the ID.
    // The digestion rows can make the panel taller on a narrow screen.
    const bottom = nav.offsetTop-37;
    const margin = active===feeders || active.role!=null ? 6*(sim.scene.world.bodyScale ?? 1) : 0;
    const sites = body.sites ?? Array.from({length:body.cells},(_,i)=>({x:body.xy[2*i],y:body.xy[2*i+1]}));
    camera.frameSites(sites,{maxHeight:Math.max(1,bottom-84),margin});
    const { x,y } = camera.view;
    // frameSites uses the shortest span across each world seam. Work in
    // that same coordinate frame when anchoring the ID beneath the body.
    const height = sim.scene.height;
    // Cell and fang finders use cell centers to avoid reading a separate
    // plane of radii. Leave a little space beneath the outermost tip.
    const depth = margin+Math.max(...sites.map(p=>p.y-y-height*Math.round((p.y-y)/height)));
    // On narrow displays the controls share the bottom of the canvas.
    // Fit the body above them and leave room for the organism label.
    const shift = Math.max(0,camera.view.h/2+depth*camera.view.z-bottom);
    camera.view.y += shift/camera.view.z;
    selected = { x,y,depth,body,w:camera.view.w,h:camera.view.h };
  }
  kin.onclick = () => choose(0,!comparing);
  for (const b of steps) b.onclick = () => choose(Number(b.dataset.step));
  close.onclick = () => {
    hide();
    panel.hidden = false;
    active.button.focus();
  };

  async function collect(list,current) {
    const scene = sim.scene;
    async function read(names) {
      const pursuit = !traits && scene.tracked.get('Pursuit inclinations and memory');
      const preferences = !traits && scene.tracked.get(PREY_STORAGE);
      if (pursuit) names.push('pursuit');
      if (preferences) names.push('preferences','digestion');
      let dye;
      if (!traits && scene.green) {
        if (!inspectors.has(scene)) inspectors.set(scene,greenInspector(scene));
        const inspect = await inspectors.get(scene);
        if (current!==pause) return;
        dye = inspect();
        names.push('dye');
      }
      const snapshot = await readScene({ ...scene, dye, pursuit, preferences, pigments:scene.tracked.get('Cell identity'),
        events:scene.fangView?.events, digestion:scene.tracked.get('Digestion') },names);
      if (current===pause && !traits) traits=indexFeedingTraits(snapshot);
      return snapshot;
    }
    if (list.role!=null) {
      if (!byCell) {
        const fields=['records','positions','live','pattern'];
        if(scene.jointIndex) fields.push('jointIndex');
        const snapshot = await read(fields);
        if (current!==pause) return;
        byCell = indexCellTypes(snapshot,current.cells);
      }
      return byCell(list.role);
    }
    if (list===feeders) {
      const snapshot = await read(['records','positions','live','pigments','events']);
      if (current!==pause) return;
      const results = fangFeeders(snapshot,current.tick);
      $('gpuFangCount').textContent = results.length.toLocaleString();
      return results;
    }
    const snapshot = await read(['records','positions','live','plan','pigments','edges']);
    if (current!==pause) return;
    if (!compare) {
      const { meshCensus } = await import('./gpuMeshCensus.mjs');
      if (current!==pause) return;
      compare = meshCensus().compareOpening(scene);
    }
    novel = compare(snapshot);
    $('gpuCountNovel').hidden = false;
    $('gpuShapes').textContent = new Set(novel.values()).size.toLocaleString();
    // Both defenses originate as hatch additions. Reuse this snapshot and
    // parent comparisons when switching finders during the same pause.
    const added = addedAnatomy(snapshot);
    parts.examples = orderByShape(added,novel);
    armor.examples = orderByShape(added.filter(b=>b.blue).sort((a,b)=>b.blueLinks-a.blueLinks || b.blue-a.blue),novel);
    poison.examples = orderByShape(added.filter(b=>b.violet || b.spent || b.detached).sort((a,b)=>b.violet-a.violet || b.spent-a.spent),novel);
    parts.index = armor.index = poison.index = 0;
    return list.examples;
  }

  // Read each list at most once per pause. A step or restore can finish
  // before the GPU read does, so never attach stale results to a new pause.
  async function browse(list) {
    const current = pause;
    if (!current || list.button.disabled) return;
    const byType = list.button===typeGo;
    typeStatus.hidden = !byType;
    if (!list.examples) {
      const enabled = [typeSelect,typeGo,...lists.map(item=>item.button),...cellMix.querySelectorAll('button')].filter(b=>!b.disabled);
      for (const button of enabled) button.disabled = true;
      list.label.textContent = list.role!=null ? 'Finding…' : 'Finding '+list.name+'…';
      try {
        const results = await collect(list,current);
        if (current!==pause) return;
        list.examples = results;
        if (!results.length) {
          list.label.textContent = byType ? 'No matches at this tick.' : 'No '+list.name+' found';
          return;
        }
        list.index = 0;
        if (byType) typeStatus.textContent = results.length.toLocaleString()+(results.length===1?' match':' matches');
        else list.label.textContent = typeof list.role==='number' ? list.name : 'Find '+list.name;
      } catch (error) {
        if (current!==pause) return;
        list.label.textContent = byType ? 'Search failed. Try again.' : list.role!=null ? list.name : 'Retry finding '+list.name;
        console.error(error);
        return;
      } finally {
        if (current===pause) {
          for (const button of enabled) button.disabled = false;
          list.button.disabled = !byType && list.examples?.length===0;
        }
      }
    }
    active = list;
    key.hidden = list!==feeders;
    const subject = byType ? 'matching '+list.name : list===feeders ? 'with fangs' : 'with '+list.name.toLowerCase();
    nav.setAttribute('aria-label','Browse organisms '+subject);
    for (const b of steps) {
      const next = b.dataset.step==='1';
      const name = (next ? 'Next' : 'Previous')+' organism '+subject;
      b.title = name+(next ? ' (])' : ' ([)');
      b.setAttribute('aria-label',name);
    }
    choose(0);
    (list.examples.length>1 ? steps[1] : close).focus();
  }
  for (const list of lists) list.button.onclick = () => browse(list);
  typeSelect.onchange = typeGo.onclick = () => {
    const value = typeSelect.value;
    browse({button:typeGo, label:typeStatus, name:typeSelect.selectedOptions[0].textContent,
      role:body=>matchesCreatureType(value,body,sim.scene.world.population)});
  };
  cellMix.addEventListener('click',event=>{
    const button = event.target.closest('button[data-role]');
    if (!button) return;
    const label = button.querySelector('.cellName');
    browse({button, label, role:Number(button.dataset.role), name:label.textContent});
  });
  function shortcut(e) {
    if (nav.hidden) return false;
    if (e.key==='Escape') close.click();
    else if (e.key===']' || e.key==='ArrowRight') choose(1);
    else if (e.key==='[' || e.key==='ArrowLeft') choose(-1);
    else return false;
    e.preventDefault();
    return true;
  }
  return { show,clear,setSimulation,draw,shortcut,get focus(){return selected?.body.span;} };
}
