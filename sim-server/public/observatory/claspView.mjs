import { CLASP_RULES, validClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { GRIP_HISTORY_RULES, GRIP_COMBAT_RULES, gripHistory, pairWounded, cleanedAttacker } from './gripHistory.mjs';
import { PARENT_GRIP_RULES, reversedAtPollination } from './parentGrip.mjs';

const historyChoices = [
  ['gripNetSent','Lifetime · sent more than received'],
  ['gripNetReceived','Lifetime · received more than sent'],
  ['gripCleanReturn','Lifetime · cleaned an energy sender'],
  ['gripCleanedAttacker','Lifetime · cleaned an attacker'],
  ['gripWounds','Attached pair with wounds'],
];
export const gripHistoryKeys = new Set(historyChoices.map(([key]) => key));
const parentChoices = [
  ['parentGrip','Parents attached at pollination'],
  ['parentReversal','Energy reversed at pollination'],
];
export const parentGripKeys = new Set(parentChoices.map(([key]) => key));
export function claspRulesFor(key) {
  if (key==='gripCleanedAttacker' || key==='gripWounds') return GRIP_COMBAT_RULES;
  if (parentGripKeys.has(key)) return PARENT_GRIP_RULES;
  return gripHistoryKeys.has(key) ? GRIP_HISTORY_RULES : CLASP_RULES;
}
export const claspChoices = [
  ['clasped','Gripped to another organism'],
  ['claspTip','Initiated a grip'],
  ['claspGiving','Sending energy now'],
  ['claspReceiving','Receiving energy now'],
  ['claspBoth','Energy has flowed both ways'],
  ['claspCleaning','Cleaning a partner now'],
  ['claspReturn','Cleaned a partner that sent energy'],
  ['claspCleaned','Being cleaned now'],
  ['hardened','Hardened after a strike'],
  ...historyChoices,
  ...parentChoices,
];
export const claspKeys = new Set(claspChoices.map(([key]) => key));

// Built on demand once per search. Multiple grips can involve the same
// pair, so a reversal must be observed on one particular connection.
export function claspIndex(world) {
  const byBody = new Map();
  function add(id,row) {
    let list = byBody.get(id);
    if (!list) byBody.set(id,list=[]);
    list.push(row);
  }
  for (const row of world.clasps ?? []) {
    add(row.a,row);
    add(row.b,row);
  }
  return byBody;
}

export function claspMatch(world,body,key,index) {
  if (!(world.rules >= claspRulesFor(key))) return false;
  if (parentGripKeys.has(key)) {
    const r = body.observation?.parentGrip;
    return !!r && (key==='parentGrip' || reversedAtPollination(r));
  }
  if (key==='gripWounds') return index.get(body.id)?.some(r=>pairWounded(world,r.a,r.b,r)) ?? false;
  if (gripHistoryKeys.has(key)) {
    const h = gripHistory(body);
    if (!h) return false;
    if (key==='gripNetSent') return h.sent > h.received;
    if (key==='gripNetReceived') return h.received > h.sent;
    if (key==='gripCleanedAttacker') return h.attackedWhileCleaning>0;
    // The two actions must involve the same partner in one encounter.
    // The lifetime count can include encounters outside the recent list.
    return h.returns > 0;
  }
  if (key === 'hardened') return world.buffers ? !!body.armorState :
    body.massPoints.some(p => !p.detached && p.reactionArmor > 0);
  const links=index.get(body.id);
  return links?.some(r => {
    const a = r.a === body.id;
    switch (key) {
      case 'clasped': return true;
      case 'claspTip': return a;
      case 'claspGiving': return a ? r.flow > 0 : r.flow < 0;
      case 'claspReceiving': return a ? r.flow < 0 : r.flow > 0;
      case 'claspBoth': return r.forward > 0 && r.backward > 0;
      case 'claspCleaning': return (a ? r.scrubB : r.scrubA) > 0;
      case 'claspCleaned': return (a ? r.scrubA : r.scrubB) > 0;
      case 'claspReturn': {
        // A cleaner and a receiving pore can occupy different cells.
        // Require both links to be live and to reach the same individual.
        if (!((a?r.cleanB:r.cleanA)>0)) return false;
        const other=a?r.b:r.a;
        return links.some(x => (x.a===other && x.forward>0) || (x.b===other && x.backward>0));
      }
    }
  }) ?? false;
}

const percent = n => n>0 && n<.01 ? '&lt;1%' : n<1 && n>.99 ? '&gt;99%' : Math.round(n*100)+'%';
const units = n => n>0 && n<.001 ? '&lt;0.001' : n.toFixed(n>0 && n<1 ? 3 : 2);
const direction = sign => sign > 0 ? 'Sending' : sign < 0 ? 'Receiving' : 'No flow';
const marker = n => Math.round(n*360)%360 + '°';

// A live unselected animal can have just one encounter in its packet.
// Use either partner's account of this meeting. Never infer roles from
// lifetime totals or a previous meeting with the same animal.
function injury(world,a,b,row) {
  if (!pairWounded(world,a,b,row)) return;
  const account = (id,other) => world.living.get(id)?.observation?.gripHistory?.recent
    .find(r=>r.id===other && r.end===world.tick && r.combat);
  const r = account(a,b) ?? account(b,a);
  if (!r) return {labels:['Hit recorded','Hit recorded']};
  const {inflicted:i,suffered:s} = r.combat;
  const role = (hit,took) => {
    if (took.bites || took.thorns) {
      if (hit.bites || hit.thorns) return 'Traded hits';
      return took.bites && took.thorns ? 'Wounded' : took.bites ? 'Bitten' : 'Thorn wound';
    }
    return hit.bites && hit.thorns ? 'Hit partner' : hit.bites ? 'Bit partner' : 'Struck with thorn';
  };
  const labels = [role(i,s),role(s,i)];
  const cleaner = cleanedAttacker(r) ? (r.id===b ? a : b) :
    r.cleared && (i.drain || i.wound) ? r.id : undefined;
  return {labels:r.id===b ? labels : labels.reverse(),cleaner};
}

export function gripInjuries(world,a,b) {
  return injury(world,a,b)?.labels;
}

// Prefer a wounded cleaner, then other wounded pairs, then exchanges.
export function showClaspWatch(button,world) {
  if (!button) return;
  button.hidden = !(world.rules >= CLASP_RULES);
  if (button.hidden) return;
  const rows = world.clasps;
  button.disabled = !rows?.length;
  const label = button.querySelector('small');
  if (button.disabled) {
    delete button.dataset.body;
    delete button.dataset.partner;
    label.textContent = 'No active grip';
    return;
  }
  let pick, cleaner, best = -1;
  for (const row of rows) {
    const hit = injury(world,row.a,row.b,row);
    const score = hit ? (hit.cleaner!=null ? 5 : 4) :
      row.forward && row.backward ? 3 : row.forward || row.backward ? 2 :
      row.cleanA || row.cleanB ? 1 : 0;
    if (score > best || (score === best && row.age > pick.age)) {
      best = score;
      pick = row;
      cleaner = hit?.cleaner;
    }
  }
  button.dataset.body = cleaner ?? pick.a;
  button.dataset.partner = cleaner===pick.b ? pick.a : pick.b;
  button.querySelector('span').textContent = '#'+button.dataset.body+' & #'+button.dataset.partner;
  label.textContent = rows.length + (rows.length===1 ? ' grip' : ' grips') + ' · ' +
    ['Attached','Cleaned','One way','Both ways','Partner hit','Cleaned attacker'][best];
}

function pairRows(r,id,reading,relation,sites) {
  const a = r.a === id, site = a ? r.i : r.j, partner = a ? r.b : r.a;
  const sent = a ? r.forward : r.backward, received = a ? r.backward : r.forward;
  const flow = a ? r.flow : -r.flow;
  const cleaned = a ? r.cleanA : r.cleanB, cleanedPartner = a ? r.cleanB : r.cleanA;
  const now = a ? r.scrubA : r.scrubB, partnerNow = a ? r.scrubB : r.scrubA;
  const p = sites?.[site];
  let out = relation(a ? 'Gripping' : 'Gripped by',partner) +
    reading('Cell '+(site+1)+' ↔ their cell '+((a ? r.j : r.i)+1), r.age.toLocaleString()+' tick'+(r.age===1?'':'s')) +
    reading('Grip flow this tick',direction(flow)+(flow ? ' '+units(Math.abs(flow)) : '')) +
    reading('Sent / received',units(sent)+' / '+units(received));
  if (sent || received) {
    const sentShare = 100*sent/(sent+received);
    out += '<div class="grip-flow" aria-hidden="true"><i style="width:'+sentShare+'%"></i></div>';
  }
  if (cleanedPartner) out += reading('Cleaned partner',units(cleanedPartner)+(partnerNow ? ' · active' : ''));
  if (cleaned) out += reading('Cleaned by partner',units(cleaned)+(now ? ' · active' : ''));
  if (cleanedPartner && received) out += '<p>This cell cleared material from its partner and received energy through the same grip.</p>';
  out += reading('Tension / '+(a ? 'own' : 'their')+' match',percent(r.tension)+' / '+percent(r.match)) +
    reading('Conductance',r.conductance>0 && r.conductance<.0001 ? '&lt;0.01%' : (100*r.conductance).toFixed(2)+'%');
  if (p) {
    out += reading('Own grip / permeability',percent(p.adhesion)+' / '+percent(p.permeability)) +
      reading('Marker / preference',marker(p.signature)+' / '+marker(p.preference)) +
      reading('Selectivity / cleaning',percent(p.selectivity)+' / '+percent(p.cleaning));
  }
  return '<div class="grip-pair">'+out+'</div>';
}

const countLabel = (n,label) => n.toLocaleString()+' '+label+(n===1?'':'s');
const measures = [['received','Received'],['sent','Sent'],['cost','Cleaning cost']];
const bar = (key,value,max) => '<i aria-hidden="true"><i class="grip-'+key+'" style="width:'+value/max*100+'%"></i></i>';

// Always place the seed parent on the left. Only the arrow changes sides
// when the net transfer across all attached cells changes direction.
function parentFlow(label,r,sent,received,count) {
  const net=sent-received;
  let text=!count?'Detached':sent?'Balanced':'No flow', tone='', description=text;
  if (net) {
    const amount=units(Math.abs(net)), from=net>0?r.parent:r.donor, to=net>0?r.donor:r.parent;
    tone=net>0?'grip-seed':'grip-pollen';
    text=net>0?amount+' →':'← '+amount;
    description='#'+from+' sent '+amount+' net energy to #'+to;
  }
  return '<span>'+label+'</span><b class="'+tone+'" role="img" aria-label="'+description+'">'+text+'</b>';
}

export function parentGripPanel(world,body,reading,relation) {
  const r=body.observation.parentGrip;
  if (!(world.rules>=PARENT_GRIP_RULES) || !r || !world.living.has(body.id)) return;
  const sprout=body.observation.journey?.[12];
  const reversal=reversedAtPollination(r);
  const scale=Math.max(r.sent,r.received);
  const direction=(from,to,amount,key)=>'<span>#'+from+' → #'+to+'</span>'+
    bar(key,amount,scale)+'<b>'+units(amount)+'</b>';
  const cost=(id,amount,other)=>amount?
    '<p>#'+id+' spent '+units(amount)+' energy cleaning #'+other+'.</p>':'';
  const summary=reversal?'Flow reversed':!r.afterCount?'Detached':'Attached';
  const html='<section class="block" id="parentGrip" data-child="'+body.id+'" tabindex="-1"><div class="sectionhead">'+
    '<h2>Parents at pollination</h2><small>Tick '+r.tick.toLocaleString()+'</small></div>'+
    '<div class="grip-parents">'+relation('Seed parent',r.parent)+relation('Pollen parent',r.donor)+'</div>'+
    '<div class="parent-flow"><span>Net energy</span><b>#'+r.parent+'</b><strong>'+(reversal?'Reversed':'')+'</strong><b>#'+r.donor+'</b>'+
    parentFlow('Tick before',r,r.beforeSent,r.beforeReceived,r.count)+
    parentFlow('Seed formed',r,r.afterSent,r.afterReceived,r.afterCount)+'</div>'+
    '<div class="grip-total"><h3>Before pollination</h3>'+
    reading('Time attached',countLabel(r.tick-r.start,'tick'))+
    reading('Grips on prior tick',r.count+(r.peak>r.count?' · peak '+r.peak:''))+
    (scale?'<p>Grip transfers through tick '+(r.tick-1).toLocaleString()+'</p><div class="grip-bars">'+
      direction(r.parent,r.donor,r.sent,'seed')+direction(r.donor,r.parent,r.received,'pollen')+'</div>':
      '<p>No energy passed through their grips before the seed formed.</p>')+
    cost(r.parent,r.cost,r.donor)+cost(r.donor,r.otherCost,r.parent)+'</div>'+
    (sprout>r.tick?reading('Seed sprouted',countLabel(sprout-r.tick,'tick')+' later'):'')+'</section>';
  return {summary,html};
}

// Everything on the scale is energy entering or leaving the inspector's
// subject. A victim's drain and the attacker's usable credit can differ.
function combatBars(r,partner) {
  const {inflicted:i,suffered:s}=r.combat;
  const scale=Math.max(r.received,i.liquid,r.sent,r.cost,s.drain,s.wound);
  const entry=(key,label,value,gain=false)=>value?
    '<span>'+label+'</span>'+bar(key,value,scale)+'<b>'+(gain?'+':'−')+units(value)+'</b>':'';
  const target=partner==null?'partners':'#'+partner;
  const blows=[];
  if (i.drain) blows.push(countLabel(i.bites,'bite')+' drained '+units(i.drain)+' from '+target+'.');
  if (i.wound) blows.push((partner==null?'Partners':target)+' lost '+units(i.wound)+' to '+countLabel(i.thorns,'thorn hit')+'.');
  if (s.drain && partner!=null) blows.push(target+' gained '+units(s.liquid)+' from biting.');
  return (scale?'<div class="grip-bars grip-combat">'+
    entry('received','From grips',r.received,true)+entry('bite','From bites',i.liquid,true)+
    entry('sent','Sent by grip',r.sent)+entry('cost','Cleaning cost',r.cost)+
    entry('loss','Lost to '+countLabel(s.bites,'bite'),s.drain)+
    entry('thorn','Lost to '+countLabel(s.thorns,'thorn hit'),s.wound)+'</div>':'')+
    (blows.length?'<p>'+blows.join(' ')+'</p>':'');
}

function historyRows(h,world,id,rows,reading,relation,previous) {
  const scale = Math.max(h.sent,h.received,h.cost);
  let out = '<div class="grip-total">'+reading(countLabel(h.meetings,'encounter'),countLabel(h.ticks,'tick')+' attached');
  if (scale || h.combat)
    out += '<h3>'+(world.living.has(id) ? 'Lifetime energy with partners' : 'Energy through last sighting')+'</h3>';
  if (h.combat) out += combatBars(h,h.meetings===1?h.recent[0].id:null);
  else if (scale) {
    out += '<div class="grip-bars">';
    for (const [key,label] of measures)
      out += '<span>'+label+'</span>'+bar(key,h[key],scale)+'<b>'+units(h[key])+'</b>';
    out += '</div>';
  } else out += '<p>No energy transferred or spent on cleaning.</p>';
  if (h.cleaned) out += reading('Load removed from others',units(h.cleaned));
  if (h.cleared) out += reading('Load removed by others',units(h.cleared));
  if (h.returns) out += '<p>Cleaned an energy sender in '+countLabel(h.returns,'encounter')+'.</p>';
  if (h.attackedWhileCleaning)
    out += '<p class="grip-alert">Cleaned an attacker in '+countLabel(h.attackedWhileCleaning,'encounter')+'.</p>';
  const open = previous?.dataset?.id===String(id) ? previous.open :
    !rows.length || h.recent.some(r=>r.combat && r.end===world.tick);
  const recentMax = Math.max(...h.recent.map(r=>Math.max(r.sent,r.received,r.cost)));
  out += '<details id="gripPartners" data-id="'+id+'"'+(open?' open':'')+'><summary>Recent encounters · '+h.recent.length+'</summary>';
  for (const r of h.recent) {
    const active = r.end===world.tick && world.living.has(r.id) && rows.some(x=>x.a===r.id || x.b===r.id);
    const start = r.start.toLocaleString(), end = r.end.toLocaleString();
    const label = active ? 'Since tick '+start : r.start===r.end ? 'Tick '+start : 'Ticks '+start+'–'+end;
    out += '<div class="grip-visit">'+relation(label,r.id)+
      '<small>'+countLabel(r.end-r.start+1,'tick')+(r.peak>1 ? ' · up to '+countLabel(r.peak,'grip') : '')+
      ((scale || r.combat) && !r.sent && !r.received ? ' · no transfer by grip' : '')+'</small>';
    // For a single meeting the totals above already describe this pair.
    if (h.meetings===1) {
      out += '</div>';
      continue;
    }
    if (cleanedAttacker(r)) out += '<p class="grip-alert">Cleaned this attacker.</p>';
    if (r.combat) out += combatBars(r,r.id);
    else if (r.sent || r.received || r.cost) {
      out += '<div class="grip-values">';
      for (const [key,name] of measures)
        out += '<span>'+name+'<b class="grip-'+key+'">'+units(r[key])+'</b>'+bar(key,r[key],recentMax)+'</span>';
      out += '</div>';
    }
    if (r.cleaned) out += reading('Load removed from partner',units(r.cleaned));
    if (r.cleared) out += reading('Load removed by partner',units(r.cleared));
    out += '</div>';
  }
  return out+'</details></div>';
}

export function claspPanel(world,body,development,reading,relation,previous) {
  if (!(world.rules >= CLASP_RULES)) return;
  const alive = world.living.has(body.id);
  const h = world.rules >= GRIP_HISTORY_RULES && gripHistory(body);
  // An inspector can outlive its subject or be left over from a later
  // recording frame while seeking backwards.
  const history = h && h.recent[0].end <= world.tick;
  if (!alive && !history) return;
  const rows = alive && world.clasps?.filter(r => r.a === body.id || r.b === body.id) || [];
  const cells = alive ? body.massPoints : [];
  const traits = development?.claspSites;
  const sites = Array.isArray(traits) && traits.length===cells.length && traits.every(p=>p && validClaspGenes(p)) ? traits : null;
  let detail = history ? historyRows(h,world,body.id,rows,reading,relation,previous) : '', armor = '';
  if (history && rows.length) detail += '<h3>Active grips</h3>';
  for (const row of rows) detail += pairRows(row,body.id,reading,relation,sites);
  if (rows.some(r => r.forward || r.backward))
    detail += '<p>The bars compare energy sent (amber) and received (mint) since each grip began. A reversal alone cannot establish a benefit to both organisms.</p>';
  else if (rows.length)
    detail += '<p>No energy has passed through these grips. Both cells need open pores and a difference in relative reserves.</p>';
  if (rows.some(r => r.cleanA || r.cleanB))
    detail += '<p>Cleaning totals measure the load of contaminants removed since contact. The cleaner spends its own energy.</p>';
  for (let i=0; i<cells.length; i++) if (cells[i].reactionArmor > 0)
    armor += reading('Cell '+(i+1)+' · hardening',percent(cells[i].reactionArmor));
  if (armor) detail += armor + '<p>Copper arcs mark temporary hardening after a strike. A contracted cell exchanges less energy.</p>';
  if (sites?.length) {
    let strengths = '';
    for (const [key,label] of [['adhesion','Adhesion'],['permeability','Permeability'],['cleaning','Cleaning'],['hardening','Hardening']]) {
      let best = 0;
      for (let i=1; i<sites.length; i++) if (sites[i][key] > sites[best][key]) best=i;
      if (sites[best][key]) strengths += reading(label,'Cell '+(best+1)+' · '+percent(sites[best][key]));
    }
    if (strengths) detail += '<h3>Strongest inherited traits</h3>'+strengths;
  }
  if (!detail) return;
  const title=alive ? 'Living grips' : 'Grips · last seen', summary=rows.length > 1 ? rows.length+' grips' :
    rows.length ? 'With #'+(rows[0].a===body.id ? rows[0].b : rows[0].a) :
    history ? countLabel(h.meetings,'encounter') : armor ? 'Hardened' : 'Unattached';
  const status = history && !rows.length ? !alive ? '' : armor ? 'Hardened' : 'Unattached' : summary;
  return { title,summary,html:'<section class="block" id="livingGrips" tabindex="-1"><div class="sectionhead"><h2>'+
    title+'</h2><small>'+status+'</small></div>'+detail+'</section>' };
}

// A tracked pair can have several grips. Label only what moved on this
// tick between these two organisms. A third partner cannot alter the tags.
export function gripLabels(rows,a,b) {
  let active=false, forward=false, backward=false, cleanA=false, cleanB=false;
  for (const r of rows ?? []) {
    const direct=r.a===a && r.b===b;
    if (!direct && !(r.a===b && r.b===a)) continue;
    active=true;
    const flow=direct ? r.flow : -r.flow;
    if (flow>0) forward=true;
    if (flow<0) backward=true;
    if (direct?r.scrubA:r.scrubB) cleanA=true;
    if (direct?r.scrubB:r.scrubA) cleanB=true;
  }
  if (!active) return;
  if (forward && backward) return ['Exchanging','Exchanging'];
  if (forward) return ['Sending','Receiving'];
  if (backward) return ['Receiving','Sending'];
  if (cleanA && cleanB) return ['Cleaning','Cleaning'];
  if (cleanA) return ['Being cleaned','Cleaning'];
  if (cleanB) return ['Cleaning','Being cleaned'];
  return ['Attached','Attached'];
}
