import { CLASP_RULES, validClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';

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
  if (!(world.rules >= CLASP_RULES)) return false;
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

// Keep a stable subject while a grip persists. Prefer an exchange over
// an inert tether, especially one that has changed direction.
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
  let pick, best = -1;
  for (const row of rows) {
    const score = row.forward && row.backward ? 3 : row.forward || row.backward ? 2 :
      row.cleanA || row.cleanB ? 1 : 0;
    if (score > best || (score === best && row.age > pick.age)) {
      best = score;
      pick = row;
    }
  }
  button.dataset.body = pick.a;
  button.dataset.partner = pick.b;
  button.querySelector('span').textContent = '#'+pick.a+' & #'+pick.b;
  label.textContent = rows.length + (rows.length===1 ? ' grip' : ' grips') + ' · ' +
    ['Attached','Cleaned','One way','Both ways'][best];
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
    reading('Energy this tick',direction(flow)+(flow ? ' '+units(Math.abs(flow)) : '')) +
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

export function claspPanel(world,body,development,reading,relation) {
  if (!(world.rules >= CLASP_RULES)) return;
  const rows = world.clasps?.filter(r => r.a === body.id || r.b === body.id) ?? [];
  const cells = body.massPoints;
  const traits = development?.claspSites;
  const sites = Array.isArray(traits) && traits.length===cells.length && traits.every(p=>p && validClaspGenes(p)) ? traits : null;
  let detail = '', armor = '';
  for (const row of rows) detail += pairRows(row,body.id,reading,relation,sites);
  if (rows.some(r => r.forward || r.backward))
    detail += '<p>The bars compare energy sent (amber) and received (mint) since each grip began. A reversal alone cannot establish a benefit to both organisms.</p>';
  else if (rows.length)
    detail += '<p>So far no energy has crossed. Both cells need open pores and a difference in relative reserves.</p>';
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
  const title='Living grips', summary=rows.length > 1 ? rows.length+' grips' :
    rows.length ? 'With #'+(rows[0].a===body.id ? rows[0].b : rows[0].a) : armor ? 'Hardened' : 'Unattached';
  return { title,summary,html:'<section class="block" id="livingGrips" tabindex="-1"><div class="sectionhead"><h2>'+
    title+'</h2><small>'+summary+'</small></div>'+detail+'</section>' };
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
