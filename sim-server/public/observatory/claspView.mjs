import {
  partnerOf, flowFrom, gripNetwork, sendsToSeveral, sendsAndReceivesAcrossPartners, receivesFromLinkedSuppliers,
} from './gripNetwork.mjs';
import { RESPONSE_RULES, validResponse } from '../full-sim/js/classes/membraneResponse.mjs';
import { birthOnGrip } from './birthTurns.mjs';
import { surfaceCard } from './surfaceTrace.mjs';
import { balanceCard, motorPartner, workingPartner } from './gripBalanceView.mjs';
import { activityLabel, blockedWashes, dyeLabel, dyeMeter, washOnLink } from './washDye.mjs';
import { familyChoices, familyKeys, familyIndex, familyMatch } from './gripFamily.mjs';
import { CLASP_RULES, validClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { GRIP_HISTORY_RULES, GRIP_COMBAT_RULES, WASH_HISTORY_RULES, gripHistory, gripSupply, pairWounded, cleanedAttacker } from './gripHistory.mjs';
import { PARENT_GRIP_RULES, reversedAtPollination } from './parentGrip.mjs';
import { PULSE_TICKS, mutualWashes, washedMaterials } from './surfacePulses.mjs';
import { nodeNames, tissueColor, tissueName } from './tissues.mjs';

const historyChoices = [
  ['gripNetSent','Lifetime · sent more than received'],
  ['gripNetReceived','Lifetime · received more than sent'],
  ['gripAboveMeals','Net from grips exceeds light and meals'],
  ['gripCleanReturn','Lifetime · cleaned an energy sender'],
  ['gripCleanedAttacker','Lifetime · cleaned an attacker'],
  ['gripMutualWash','Washed each other'],
  ['gripFamilyWash','Parent and child washed each other'],
  ['gripWounds','Attached pair with wounds'],
];
export const gripHistoryKeys = new Set(historyChoices.map(([key]) => key));
const parentChoices = [
  ['parentGrip','Parents attached at pollination'],
  ['parentReversal','Energy reversed at pollination'],
];
export const parentGripKeys = new Set(parentChoices.map(([key]) => key));
export function claspRulesFor(key) {
  if (key==='birthTurn') return RESPONSE_RULES;
  if (key==='claspWashDye') return 158;
  if (key==='gripMutualWash' || key==='gripFamilyWash') return WASH_HISTORY_RULES;
  if (key==='gripCleanedAttacker' || key==='gripWounds') return GRIP_COMBAT_RULES;
  if (parentGripKeys.has(key)) return PARENT_GRIP_RULES;
  return gripHistoryKeys.has(key) ? GRIP_HISTORY_RULES : CLASP_RULES;
}
export const claspChoices = [
  ['clasped','Gripped to another organism'],
  ['claspTip','Initiated a grip'],
  ['claspGiving','Sending energy now'],
  ['claspSeveral','Sending energy to multiple partners now'],
  ['claspReceiving','Receiving energy now'],
  ['claspLinked','Receiving from two linked suppliers now'],
  ['claspMotorIn','Jet or swimmer receiving energy'],
  ['claspDifferent','Receiving from one and sending to another now'],
  ['claspOpposing','Sending and receiving with one partner now'],
  ['claspBoth','Energy reversed on one grip'],
  ['birthTurn','Grip flow reversed at birth'],
  ['claspCleaning','Cleaning a partner now'],
  ['claspWashDye','Washing a cell blocked by dye'],
  ['claspWashOut','Washing and sending energy on one grip'],
  ['claspWashIn','Washing and receiving energy on one grip'],
  ['claspWashBoth','Washing each other on one grip now'],
  ['claspReturn','Cleaned a partner that sent energy'],
  ['claspCleaned','Being cleaned now'],
  ['hardened','Hardened after a strike'],
  ...familyChoices,
  ...historyChoices,
  ...parentChoices,
];
export const claspKeys = new Set(claspChoices.map(([key]) => key));

function addFlow(route,flow) {
  route.links++;
  if (flow>0) route.out+=flow;
  if (flow<0) route.back-=flow;
}

export function gripRoutes(rows,a,b) {
  const route={out:0,back:0,links:0};
  if (a===b || b==null) return route;
  for (const r of rows ?? []) {
    if (partnerOf(r,a)===b) addFlow(route,flowFrom(r,a));
  }
  return route;
}

// One cell can have only one grip. Opposite signs on the same tick
// therefore require separate cells. Rank by the smaller of the two sums.
function opposingRoutes(rows,id) {
  const partners=new Map();
  for (const r of rows) {
    const other=partnerOf(r,id);
    if (other==null || other===id || !r.flow) continue;
    let route=partners.get(other);
    if (!route) partners.set(other,route={other,out:0,back:0,links:0});
    addFlow(route,flowFrom(r,id));
  }
  const strength=r=>Math.min(r.out,r.back);
  return [...partners.values()].filter(r=>r.out && r.back)
    .sort((a,b)=>strength(b)-strength(a) || a.other-b.other);
}

export function opposingPartner(rows,id) {
  if (rows?.length>=2) return opposingRoutes(rows,id)[0]?.other;
}

// Both strokes must be on this link in this tick. History, cumulative
// amounts, and a wash through a second connection cannot satisfy it.
export function washingPartner(rows,id) {
  let best;
  for(const r of rows??[]){
    if(!(r.scrubA>0&&r.scrubB>0))continue;
    const other=partnerOf(r,id);
    if(other!=null && other!==id && (best===undefined||other<best))best=other;
  }
  return best;
}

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
  if (key==='claspWashDye') return (index.blockedWashes ??= blockedWashes(world)).has(body.id);
  if (familyKeys.has(key)) return familyMatch(index.families ??= familyIndex(world),body.id,key);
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
    if (key==='gripAboveMeals') return !!gripSupply(body)?.larger;
    if (key==='gripCleanedAttacker') return h.attackedWhileCleaning>0;
    if (key==='gripMutualWash' || key==='gripFamilyWash') return h.recent[0]?.end <= world.tick &&
      !!h.washes?.some(p => bothWays(world,body,p) &&
        (key==='gripMutualWash' || livingParentChild(world,body,p.id)));
    // The two actions must involve the same partner in one encounter.
    // The lifetime count can include encounters outside the recent list.
    return h.returns > 0;
  }
  if (key === 'hardened') return world.buffers ? !!body.armorState :
    body.massPoints.some(p => !p.detached && p.reactionArmor > 0);
  const links=index.get(body.id);
  if (key==='claspLinked') return receivesFromLinkedSuppliers(index,body.id);
  if (key==='claspDifferent') return sendsAndReceivesAcrossPartners(links,body.id);
  if (key==='claspSeveral') return sendsToSeveral(links,body.id);
  if (key==='claspMotorIn') return motorPartner(links,body)!=null;
  if (key==='claspWashBoth') return washingPartner(links,body.id)!==undefined;
  if (key==='claspWashOut'||key==='claspWashIn') return workingPartner(links,body.id,key==='claspWashOut')!=null;
  if (key==='claspOpposing') return opposingPartner(links,body.id)!=null;
  return links?.some(r => {
    const a = r.a === body.id;
    switch (key) {
      case 'birthTurn': return !!birthOnGrip(r,body.id);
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

// Prefer a wounded cleaner, then other wounded pairs, then active
// opposing transfers, then historical reversals on an individual grip.
function rankClasps(world,living) {
  if (!(world.rules >= CLASP_RULES) || !world.clasps?.length) return [];
  // Count every link of a pair before ranking it. An individual link
  // can never reveal simultaneous transfers in opposite directions.
  const pairs=new Map();
  for (const row of world.clasps) {
    if (row.a===row.b || (living && (!living.has(row.a) || !living.has(row.b)))) continue;
    const key=row.a<row.b ? row.a+'/'+row.b : row.b+'/'+row.a;
    let pair=pairs.get(key);
    if (!pair) pairs.set(key,pair={out:0,back:0,links:0,score:-1});
    addFlow(pair,flowFrom(row,Math.min(row.a,row.b)));
    const hit = injury(world,row.a,row.b,row);
    const score = hit ? (hit.cleaner!=null ? 6 : 5) :
      row.forward && row.backward ? 3 : row.flow || row.forward || row.backward ? 2 :
      row.cleanA || row.cleanB ? 1 : 0;
    if (score>pair.score || (score===pair.score && row.age>pair.row.age)) {
      pair.score=score;
      pair.row=row;
      pair.cleaner=hit?.cleaner;
    }
  }
  const choices=[];
  for (const pair of pairs.values()) {
    if (pair.score<4 && pair.out && pair.back) pair.score=4;
    const {row,cleaner,links,score}=pair;
    const rank=score===4 ? Math.min(pair.out,pair.back) : row.age;
    choices.push({a:cleaner ?? row.a,b:cleaner===row.b ? row.a : row.b,links,score,rank});
  }
  return choices.sort((a,b)=>b.score-a.score || b.rank-a.rank);
}

export function claspWatchChoices(world) {
  return rankClasps(world, world.living);
}

export function showClaspWatch(button,world,choice) {
  if (!button) return;
  // A standalone grip summary can be rendered from link records alone.
  if (arguments.length<3) choice=rankClasps(world)[0];
  button.hidden = !(world.rules >= CLASP_RULES);
  button.disabled = button.hidden || !choice;
  const label = button.querySelector('small');
  if (button.disabled) {
    delete button.dataset.body;
    delete button.dataset.partner;
    button.querySelector('span').textContent = '';
    label.textContent = 'No active grip';
    return;
  }
  const {a,b,links,score}=choice;
  button.dataset.body = a;
  button.dataset.partner = b;
  button.querySelector('span').textContent = '#'+button.dataset.body+' & #'+button.dataset.partner;
  label.textContent = countLabel(links,'grip')+' · '+
    ['Attached','Cleaned','Energy moved','Flow reversed','Both sending','Partner hit','Cleaned attacker'][score];
}

// Selected detail can arrive after a seek or a change of subject. The same
// cell index may then refer to different tissue. Old films omit the receipt.
function planLabels(world,body,development,sites,reading) {
  const source = development?.claspSources;
  if (!sites || !source || world.living.get(body.id)!==body ||
      (world.buffers && (world.selectedId!==body.id || world.development!==development)) ||
      source.id!==body.id || source.tick!==world.tick || source.age!==body.absoluteAgeTicks ||
      !Array.isArray(source.from) || source.from.length!==sites.length) return;
  const {parentBodyId:parent,pollenParentId:donor} = body;
  const shown = new Set();
  return i => {
    const id = source.from[i];
    if (shown.has(i) || !Number.isSafeInteger(id) || id<0 || id>=body.id ||
        (id!==parent && id!==donor) || parent===donor) return '';
    shown.add(i);
    const role = donor==null ? 'Parent' : id===donor ? 'Pollen parent' : 'Seed parent';
    return reading('Cell '+(i+1)+' plan',role+' #'+id);
  };
}

// These are inherited rate limits. Actual work and transfer depend
// on available stock, the partner and the current state of the grip.
function responseRows(p,reading) {
  let out='';
  if(p.poreBias && p.permeability>0)
    out+=reading(p.poreBias>0?'Reduces inflow by':'Reduces outflow by',percent(Math.abs(p.poreBias)));
  if(p.washBias && p.cleaning>0)
    out+=reading(p.washBias>0?'Wash slows as it empties':'Wash slows as it fills',
      'Up to '+percent(Math.abs(p.washBias)));
  return out;
}

function pairRows(r,id,reading,relation,sites,plan) {
  const a = r.a === id, site = a ? r.i : r.j, partner = a ? r.b : r.a;
  const sent = a ? r.forward : r.backward, received = a ? r.backward : r.forward;
  const flow = a ? r.flow : -r.flow;
  const cleaned = a ? r.cleanA : r.cleanB, cleanedPartner = a ? r.cleanB : r.cleanA;
  const now = a ? r.scrubA : r.scrubB, partnerNow = a ? r.scrubB : r.scrubA;
  const p = sites?.[site];
  let out = relation(a ? 'Gripping' : 'Gripped by',partner) +
    reading('Cell '+(site+1)+' ↔ their cell '+((a ? r.j : r.i)+1), r.age.toLocaleString()+' tick'+(r.age===1?'':'s')) +
    (plan && (flow || now || partnerNow) ? plan(site) : '') +
    reading('Grip flow this tick',direction(flow)+(flow ? ' '+units(Math.abs(flow)) : '')) +
    reading('Sent / received',units(sent)+' / '+units(received));
  if (sent || received) {
    const sentShare = 100*sent/(sent+received);
    out += '<div class="grip-flow" aria-hidden="true"><i style="width:'+sentShare+'%"></i></div>';
  }
  if (cleanedPartner) out += reading('Load washed off partner',units(cleanedPartner)+(partnerNow ? ' · active' : ''));
  if (cleaned) out += reading('Load washed off this cell',units(cleaned)+(now ? ' · active' : ''));
  if (now>0 && partnerNow>0) out+='<p>Both cells paid to wash each other on this grip this tick.</p>';
  if (cleanedPartner && received) out += '<p>This cell cleared material from its partner and received energy through the same grip.</p>';
  out += reading('Tension / '+(a ? 'own' : 'their')+' match',percent(r.tension)+' / '+percent(r.match)) +
    reading('Conductance',r.conductance>0 && r.conductance<.0001 ? '&lt;0.01%' : (100*r.conductance).toFixed(2)+'%');
  if (p) {
    out += reading('Own grip / permeability',percent(p.adhesion)+' / '+percent(p.permeability)) +
      reading('Marker / preference',marker(p.signature)+' / '+marker(p.preference)) +
      reading('Selectivity / cleaning',percent(p.selectivity)+' / '+percent(p.cleaning))+responseRows(p,reading);
  }
  return '<div class="grip-pair">'+out+'</div>';
}

const countLabel = (n,label) => n.toLocaleString()+' '+label+(n===1?'':'s');
const measures = [['received','Received'],['sent','Sent'],['cost','Cleaning cost']];
const bar = (key,value,max) => '<i aria-hidden="true"><i class="grip-'+key+'" style="width:'+value/max*100+'%"></i></i>';
const signedUnits = n => {
  const amount=Math.abs(n);
  return (n>0?'+':n<0?'−':'')+(amount>0 && amount<.001 ? amount.toPrecision(2) : units(amount));
};

// Keep current transfers above the cumulative history. Both arrows use
// the inspector's cell on the left, and one energy scale per partner.
function currentRoutes(rows,id,relation) {
  if (rows.length<2) return '';
  let detail='';
  for (const {other,out,back} of opposingRoutes(rows,id)) {
    const scale=Math.max(out,back);
    detail+='<div class="grip-total">'+relation('Both ways this tick',other)+
      '<div class="grip-bars grip-combat">';
    for (const row of rows) {
      if (partnerOf(row,id)!==other || !row.flow) continue;
      const own=row.a===id ? row.i : row.j, theirs=row.a===id ? row.j : row.i;
      const flow=flowFrom(row,id);
      detail+='<span>Cell '+(own+1)+(flow>0?' → ':' ← ')+'their cell '+(theirs+1)+'</span>'+
        bar(flow>0?'sent':'received',Math.abs(flow),scale)+'<b>'+signedUnits(-flow)+'</b>';
    }
    detail+='</div><div class="grip-values"><span>Sent<b class="grip-sent">'+units(out)+'</b></span>'+
      '<span>Received<b class="grip-received">'+units(back)+'</b></span><span>Net<b>'+
      signedUnits(back-out)+'</b></span></div></div>';
  }
  return detail;
}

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

function followBoth(world,id,partner,offered) {
  if (offered.has(partner) || !world.living.has(id) || !world.living.has(partner)) return '';
  offered.add(partner);
  return '<button type="button" data-visit-partner="'+partner+'" data-owner="'+id+
    '" title="Keep both animals in view after they let go">Follow both · #'+id+' &amp; #'+partner+'</button>';
}

// The tissue codes describe the moment of washing. A point number in the
// current body could refer to different tissue, or no longer exist.
// Wash records already used 10 for a thorn before feet evolved.
const washName = role => role === 10 ? 'Thorn' : nodeNames[role === 11 ? 10 : role];
const washColor = role => role === 10 ? '#ffefcb' : tissueColor(role === 11 ? 10 : role);
const washMaterials = ['venom','toxin','dye','mucus'];
function washDirection(s, payer, target, reverse) {
  const from = washName(s.from), to = washName(s.to);
  const removed = washMaterials.filter((_,i) => s.mask & (1 << i)).join(', ');
  const end = role => '<span style="color:'+washColor(role)+'">'+washName(role)+'</span>';
  const before = activityLabel(s.before), after = activityLabel(s.after);
  const change = s.after > s.before ? '<div class="wash-change" title="Activity just before and after this wash">'+to+' activity <b>'+
    (before === after ? 'up &lt;0.1 percentage point' : before+' → '+after)+'</b></div>' : '';
  return '<div class="wash-stroke"><div class="wash-path" role="img" aria-label="#'+payer+' '+from+
    ' washed #'+target+' '+to+'">'+end(reverse ? s.to : s.from)+
    '<i'+(reverse ? ' class="reverse"' : '')+'></i>'+end(reverse ? s.from : s.to)+'</div>'+
    '<div>Tick '+s.tick.toLocaleString()+' · #'+payer+' paid '+units(s.cost)+' energy</div>'+
    '<div>Removed '+removed+'</div>'+change+'</div>';
}

// Both the short roster and lazy recordings carry these two birth IDs.
// A single-parent birth has no pollen donor or identifiable seed role.
function parentRole(child,id) {
  if (!Number.isSafeInteger(id) || id < 0 || !(id < child?.id)) return;
  const donor = child.pollenParentId;
  if (child.parentBodyId === id)
    return Number.isSafeInteger(donor) && donor >= 0 && donor < child.id && donor !== id ? 'seed parent' : 'parent';
  if (donor === id) return 'pollen parent';
}

function bothWays(world,body,p) {
  return p.id !== body.id && p.out?.tick <= world.tick && p.in?.tick <= world.tick;
}

// Only the selected animal needs to retain both payments. The partner may
// have washed four other animals since then, displacing the older record.
function livingParentChild(world,body,id) {
  const partner = world.living?.get(id);
  return !!partner && world.living.get(body.id) === body &&
    !!(parentRole(body,id) || parentRole(partner,body.id));
}

function washRelation(world,body,id) {
  const role = parentRole(body,id);
  if (role) return '#'+id+' is #'+body.id+'’s '+role;
  const partner = world.living.get(id);
  if (!partner) return '';
  const source = parentRole(partner,body.id);
  if (source) return '#'+id+' is #'+body.id+'’s child'+
    (source === 'parent' ? '' : ' · #'+body.id+' is the '+source);
  const shared = [body.parentBodyId,body.pollenParentId].filter((p,i,ids) =>
    ids.indexOf(p) === i && parentRole(body,p) && parentRole(partner,p));
  return shared.length ? (shared.length === 2 ? 'Shared parents #' : 'Shared parent #')+shared.join(' and #') : '';
}

// A later encounter can replace one direction independently. Never pair
// totals from different partners or imply that the strokes were simultaneous.
function washPartners(world,body,h,offered,partner) {
  if (!(world.rules >= WASH_HISTORY_RULES) || !h.washes?.length) return;
  const id = body.id;
  const pairs = h.washes.filter(p => p.id !== id && !(p.out?.tick > world.tick || p.in?.tick > world.tick));
  if (!pairs.length) return;
  const first = pairs.find(p => p.id === partner) ??
    pairs.find(p => bothWays(world,body,p) && livingParentChild(world,body,p.id)) ??
    pairs.find(p => bothWays(world,body,p)) ?? pairs[0];
  function card(pair) {
    const relation = washRelation(world,body,pair.id);
    return '<div class="wash-pair"><div class="wash-ids"><b>#'+id+'</b><span>'+
      (pair.out && pair.in ? 'Washed each other' : 'One way recorded')+'</span><b>#'+pair.id+'</b></div>'+
      (relation ? '<div class="wash-kin">'+relation+'</div>' : '')+
      (pair.out ? washDirection(pair.out,id,pair.id,false) : '')+
      (pair.in ? washDirection(pair.in,pair.id,id,true) : '')+
      followBoth(world,id,pair.id,offered)+'</div>';
  }
  return {
    featured: '<h3>Cleaning partners</h3><div class="wash-note">Last wash each way with up to four partners. '+
      'Arrows point to the cell washed at the time.</div>'+card(first),
    more: pairs.filter(p => p !== first).map(card).join(''),
  };
}

function supplyChart(s) {
  if (!s) return '';
  const scale = Math.max(s.net,s.gathered,s.opening ?? 0);
  const row = (label,key,value) => '<span>'+label+'</span>'+bar(key,value,scale)+'<b>'+units(value)+'</b>';
  return '<div class="grip-total grip-supply"><h3>Energy since birth</h3><div class="grip-bars">'+
    (s.opening == null ? '' : row('Starting reserve','start',s.opening))+
    row('Light and meals','gathered',s.gathered)+row('Net from grips','received',s.net)+
    '</div><p>Net counts energy received minus energy sent to all partners. Cleaning costs energy separately. '+
    'Light includes any excess lost at capacity.</p></div>';
}

function historyRows(h,world,id,rows,reading,relation,previous,offered,washes,supply) {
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
  } else out += '<p>No energy transferred through pores. #'+id+' paid nothing for cleaning.</p>';
  if (h.cleaned) out += reading('Load removed from others',units(h.cleaned));
  if (h.cleared) out += reading('Load removed by others',units(h.cleared));
  if (supply && !supply.larger) out += supplyChart(supply);
  if (h.returns) out += '<p>Cleaned an energy sender in '+countLabel(h.returns,'encounter')+'.</p>';
  if (h.attackedWhileCleaning)
    out += '<p class="grip-alert">Cleaned an attacker in '+countLabel(h.attackedWhileCleaning,'encounter')+'.</p>';
  const open = previous?.dataset?.id===String(id) ? previous.open :
    !rows.length || h.recent.some(r=>r.combat && r.end===world.tick);
  const recentMax = Math.max(...h.recent.map(r=>Math.max(r.sent,r.received,r.cost)));
  out += '<details id="gripPartners" data-id="'+id+'"'+(open?' open':'')+'><summary>'+
    (washes?.more ? 'More washes &amp; encounters' : 'Recent encounters · '+h.recent.length)+'</summary>';
  if (washes?.more) out += '<h3>Other cleaning partners</h3>'+washes.more+'<h3>Recent encounters · '+h.recent.length+'</h3>';
  for (const r of h.recent) {
    const active = r.end===world.tick && world.living.has(r.id) && rows.some(x=>x.a===r.id || x.b===r.id);
    const start = r.start.toLocaleString(), end = r.end.toLocaleString();
    const label = active ? 'Since tick '+start : r.start===r.end ? 'Tick '+start : 'Ticks '+start+'–'+end;
    out += '<div class="grip-visit">'+relation(label,r.id)+
      '<small>'+countLabel(r.end-r.start+1,'tick')+(r.peak>1 ? ' · up to '+countLabel(r.peak,'grip') : '')+
      ((scale || r.combat) && !r.sent && !r.received ? ' · no transfer by grip' : '')+'</small>';
    out += followBoth(world,id,r.id,offered);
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

// Only describe work that actually scales with tissueActivity. The two
// samples bracket this stroke. Earlier washes can be separated by changes
// in reserves or injury, and the activity samples don't measure any yield.
const washEffects = {
  Chloroplast: 'In the same light, this chloroplast could make more energy.',
  Mouth: 'Activity limits how much of a loose particle this mouth can eat. It still needs room to store the energy.',
  Fang: 'This fang could drain more energy if a bite breaks through.',
  Thorn: 'This thorn could do more damage if it pierces a cell.',
  Swimmer: 'The same swimming stroke could push harder.',
  Jet: 'The same jet command could produce more thrust.',
  Foot: 'The same foot command could push harder against the ground.',
};

function washActivity(r,label){
  const {start,first,before,after,paid}=r.series;
  const count=r.tick-start+1;
  const effect=after>before ? !r.bite?.thorn && washEffects[label] : after===0 ? 'The cell was still inactive after washing.' : '';
  const row=(name,value)=>'<div><span>'+name+'</span><i><b style="width:'+(100*value)+'%"></b></i><b>'+activityLabel(value)+'</b></div>';
  return '<div class="wash-activity"><strong>'+label+' activity</strong>'+
    (count>1?row('At start',first):'')+row('Before wash',before)+row('After wash',after)+
    (effect?'<small>'+effect+'</small>':'')+
    (count>1?'<small>'+count.toLocaleString()+' washes · #'+r.a+' paid '+units(paid)+' energy in total</small>':'')+'</div>';
}

function recentWashes(world,id,reading,plan,shown) {
  const mutual=mutualWashes(world.surfacePulses);
  const site=(id,i)=>'#'+id+' · '+(tissueName(world.living.get(id).massPoints[i])??'Cell')+' '+(i+1);
  let out='',hasActivity=false;
  for (const r of world.surfacePulses??[]) {
    if (!r.wash || (r.a!==id && r.b!==id) || r.tick>world.tick || Math.max(r.tick,r.bite?.tick??0)<=world.tick-PULSE_TICKS ||
        !world.living.has(r.a) || !world.living.has(r.b)) continue;
    const w=r.wash, materials=washedMaterials(r);
    const age=world.tick-r.tick;
    const when=age ? countLabel(age,'tick')+' ago' : 'This tick';
    out+='<div class="grip-pair">'+reading('Removed '+materials.join(', '),when)+
      reading('Paid '+units(w.cost)+' energy',site(r.a,r.i))+
      reading('Washed cell',site(r.b,r.j))+
      (plan ? plan(id===r.a ? r.i : r.j) : '');
    if(mutual.has(r))out+='<p>These cells washed each other at tick '+mutual.get(r).toLocaleString()+'.</p>';
    if(r.bite){
      const hit=r.bite;
      out+='<p class="grip-alert">At tick '+hit.tick.toLocaleString()+
        (hit.thorn?' this thorn pierced':' this fang bit')+' the cell that washed it at tick '+hit.washed.toLocaleString()+
        (hit.thorn?'. The cleaner lost ':'. The bitten cell lost ')+units(hit.removed)+' energy.</p>';
    }
    if(r.series){
      hasActivity=true;
      out+=washActivity(r,tissueName(world.living.get(r.b).massPoints[r.j])??'Cell');
    }
    if(w.dyeBefore>w.dyeAfter)
      out+=(shown.has(r)?'':dyeMeter(world,r))+reading('Dye load',dyeLabel(w.dyeBefore)+' → '+dyeLabel(w.dyeAfter));
    if(r.lift)out+='<p>At tick '+r.lift.toLocaleString()+' the dye fell below the 80% block threshold.</p>';
    out+='</div>';
  }
  if(!out)return '';
  if(hasActivity)out+='<p>Activity shows how much work a cell can do. The white arc shows its activity just after washing. Wounds, energy supply and fresh dye can change it between washes.</p>';
  return '<h3>Latest wash at each contact</h3>'+
    '<p>During a grip, one cell can spend its own energy to wash dye, mucus, toxins or venom off the other.</p>'+out;
}

export function claspPanel(world,body,development,reading,relation,previous,rates,partner,trioTones) {
  if (!(world.rules >= CLASP_RULES)) return;
  const alive = world.living.has(body.id);
  const h = world.rules >= GRIP_HISTORY_RULES && gripHistory(body);
  // An inspector can outlive its subject or be left over from a later
  // recording frame while seeking backwards.
  const history = h && h.recent[0].end <= world.tick;
  if (!alive && !history) return;
  const rows = alive && world.clasps?.filter(r => r.a === body.id || r.b === body.id) || [];
  // Filter created a local copy. Keep the watched partner's balance
  // cards above unrelated links without changing simulated contact order.
  if (partner!=null && rows.length>1) rows.sort((a,b)=>
    Number(partnerOf(b,body.id)===partner)-Number(partnerOf(a,body.id)===partner));
  const cells = alive ? body.massPoints : [];
  const traits = development?.claspSites;
  const sites = Array.isArray(traits) && traits.length===cells.length && traits.every(p=>p && validClaspGenes(p) && (world.rules<RESPONSE_RULES || validResponse(p))) ? traits : null;
  const plan = planLabels(world,body,development,sites,reading);
  const shown=new Set(), blocked=[], other=[];
  for(const r of rows){
    const card=balanceCard(world,r,body.id);
    if(!card)continue;
    const {dye,priority}=washOnLink(world,r,shown);
    (priority?blocked:other).push(card+dye);
  }
  const balances=blocked.join('')+other.join('');
  let detail=balances ?
    '<h3>Energy this tick</h3>'+balances+
    '<p>A cell pays the wash cost to remove dye, mucus, toxin or venom from its partner. The arrow shows a separate transfer from the fuller cell. Pore limits show how much the cells restricted flow in that direction. A grip releases at 0.035 or less. Motion can also pull it apart.</p>':'';
  if(rows.length && plan)detail+=surfaceCard(world,body,development,relation);
  let armor='';
  const offered = history && new Set();
  const washes = history && washPartners(world,body,h,offered,partner);
  const supply = history && alive && gripSupply(body,development?.path);
  if (washes) detail += washes.featured;
  detail += currentRoutes(rows,body.id,relation);
  if(alive) detail+=recentWashes(world,body.id,reading,plan,shown);
  if (history) detail += historyRows(h,world,body.id,rows,reading,relation,previous,offered,washes,supply);
  if (history && rows.length) detail += '<h3>Active grips</h3>';
  for (const row of rows) detail += pairRows(row,body.id,reading,relation,sites,plan);
  if (rows.some(r => r.forward || r.backward))
    detail += '<p>Each split bar tracks energy sent (amber) and received (mint) since that grip began. A reversal alone cannot establish a benefit to both organisms.</p>';
  else if (rows.length)
    detail += '<p>No energy has passed through these grips. Both cells need open pores and a difference in relative reserves.</p>';
  if (rows.some(r => r.cleanA || r.cleanB))
    detail += '<p>Cleaning totals show how much venom, toxin, dye and mucus came off a cell during this grip. The cleaner pays for each wash. Energy flows separately through pores.</p>';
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
    if(world.rules>=RESPONSE_RULES){
      const gate=sites.findIndex(p=>p.poreBias && p.permeability || p.washBias && p.cleaning);
      if(gate>=0){
        let list='';
        for(let i=gate;i<sites.length;i++){
          const p=sites[i],limits=responseRows(p,reading);
          if(limits)list+='<div class="grip-pair"><strong>'+tissueName(cells[i])+' '+(i+1)+'</strong>'+limits+'</div>';
        }
        if(list)strengths+='<details id="membraneRates" data-id="'+body.id+'"'+(rates?.dataset?.id===String(body.id) && rates.open?' open':'')+
          '><summary>Cell responses</summary><p>Each cell can restrict one direction of flow. Energy still moves from fuller to emptier. A cleaning patch can slow down as its own reserves rise or fall.</p>'+list+'</details>';
      }
    }
    if (strengths) detail += '<h3>Strongest inherited traits</h3>'+strengths;
  }
  if (!detail) return;
  detail='<button class="wash-link" type="button" data-wash-story aria-haspopup="dialog">See how cleaning works <span aria-hidden="true">↗</span></button>'+detail;
  detail=gripNetwork(rows,body.id,world.tick,partner,units,world.clasps,trioTones)+detail;
  if (supply?.larger) detail=supplyChart(supply)+detail;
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

// Show the exact endpoints only when one active route accounts for all
// flow between this pair. An attached but closed pore is not a route.
export function transferSites(world,rows,a,b){
  let active;
  for(const r of rows??[]){
    if(!r.flow || partnerOf(r,a)!==b)continue;
    if(active)return;
    active=r;
  }
  if(!active)return;
  const slots=active.a===a?[active.i,active.j]:[active.j,active.i];
  const cells=[a,b].map((id,i)=>world.living.get(id)?.massPoints?.[slots[i]]);
  if(cells.some(p=>!p || p.detached))return;
  return {a,b,slots,forward:flowFrom(active,a)>0,
    names:cells.map((p,i)=>(tissueName(p)??'Cell')+' '+(slots[i]+1))};
}
