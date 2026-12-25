// A split is a snapshot of a real mesh, before the dying cells are removed.
// Never substitute today's cell indices for the old ones.
import { chart, images } from './viewImages.mjs';

const colors = {kept:'#7ce9c8', expired:'#ffda87', shed:'#d1a5ff'};
const n = x => +x.toFixed(2);
const kind = (row, loss) => row.cells.filter(c => c.loss === loss);
const fmt = t => t.toLocaleString('en-US');

function bounds(cells) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const {x,y,radius:r} of cells) {
    left = Math.min(left, x-r);
    right = Math.max(right, x+r);
    top = Math.min(top, y-r);
    bottom = Math.max(bottom, y+r);
  }
  return {left, top, right, bottom};
}

// The split history is newest first. Only the most recent event on each
// surviving animal can be shown in its inspector.
export function splitChoices(w) {
  const seen = new Set(), rows = [];
  for (const r of w.branchLosses ?? []) {
    if (seen.has(r.id) || !w.living.has(r.id)) continue;
    seen.add(r.id);
    rows.push(r);
  }
  return rows;
}

export function showSplitWatch(button, w, row) {
  if (!button) return;
  if (arguments.length<3) {
    const rows=splitChoices(w);
    const last=rows.findIndex(r => r.id === Number(button.dataset.lastSplit) && r.tick === Number(button.dataset.lastTick));
    row=rows[last+1] ?? rows[0];
  }
  button.hidden = button.disabled = !row;
  if (button.hidden) {
    delete button.dataset.body;
    delete button.dataset.splitTick;
    button.title = '';
    return;
  }
  const shed = kind(row,'shed').length;
  button.dataset.body = row.id;
  button.dataset.splitTick = row.tick;
  button.querySelector('span').textContent = '#' + row.id + ' · ' + shed + (shed === 1 ? ' cell' : ' cells');
  const lost = row.grips?.length;
  button.querySelector('small').textContent = lost ? lost+(lost===1?' grip':' grips')+' lost at '+fmt(row.tick) :
    'Detached at ' + fmt(row.tick);
  button.title = 'Follow #' + row.id + ' and see which cells detached at tick ' + fmt(row.tick);
}

export function splitTarget(button,w) {
  const id = Number(button.dataset.body), tick = Number(button.dataset.splitTick);
  const row = w.branchLosses?.find(r=>r.id===id);
  if (!row || row.tick !== tick || !w.living.has(id)) return null;
  button.dataset.lastSplit = id;
  button.dataset.lastTick = tick;
  return w.living.get(id);
}

function diagram(row) {
  const {left,right,top,bottom} = bounds(row.cells);
  const scale = Math.min(106 / (right-left), 94 / (bottom-top));
  const points = row.cells.map(c=>({
    x:n(60 + (c.x - (left+right)/2)*scale),
    y:n(52 + (c.y - (top+bottom)/2)*scale),
    r:n(c.radius*scale), loss:c.loss,
  }));
  let links = '', circles = '';
  for (const [a,b] of row.links) {
    const p = points[a], q = points[b];
    const line = p.loss===q.loss ? colors[p.loss] : colors.expired;
    links += '<path d="M'+p.x+' '+p.y+' L'+q.x+' '+q.y+'" stroke="'+line+'"/>';
  }
  for (const {x,y,r,loss} of points) {
    const color = colors[loss];
    const style = loss === 'shed' ? ' stroke-dasharray="3 2"' : '';
    circles += '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="#0a1420" stroke="'+color+'"'+style+'/>';
    if (loss === 'expired') {
      const d = n(r*0.48);
      circles += '<path d="M'+(x-d)+' '+(y-d)+'l'+(2*d)+' '+(2*d)+'m0 '+(-2*d)+'l'+(-2*d)+' '+(2*d)+'" stroke="'+color+'"/>';
    } else if (loss === 'kept') {
      circles += '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'" fill-opacity=".32"/>';
    }
  }
  // Use the cell numbers at the split, before any slots were reassigned.
  let labels = '';
  for (const {site} of row.grips ?? []) {
    const {x,y} = points[site];
    labels += '<text x="'+x+'" y="'+y+'" text-anchor="middle" dy=".35em" fill="#fff" stroke="#091321" '+
      'stroke-width="2" paint-order="stroke" font-size="9" font-weight="700">'+(site+1)+'</text>';
  }
  return '<svg aria-hidden="true" viewBox="0 0 120 104" fill="none" stroke-width="1.6"><g opacity=".65">'+links+'</g>'+circles+labels+'</svg>';
}

function tissues(cells) {
  const counts = new Map();
  for (const {role} of cells) counts.set(role,(counts.get(role) || 0)+1);
  return [...counts].map(([role,count])=>count>1 ? count+' × '+role : role).join(' · ');
}

const amount = x => x===0 ? '0' : x<.01 ? '&lt;0.01' : x.toFixed(2);

function endedGrip(row,g) {
  const p = row.cells[g.site], loss = p.loss==='expired' ? 'expired' : 'detached';
  const total = g.sent + g.received;
  const transfers = total ?
    '<div class="split-flow"><span>Received '+amount(g.received)+' energy</span><span>Sent '+amount(g.sent)+'</span></div>'+
    '<div class="split-bar" aria-hidden="true" style="--received:'+n(100*(g.received/total))+'%"></div>' :
    '<span>No energy exchanged</span>';
  return '<div class="split-grip"><b>'+p.role+' '+(g.site+1)+' '+loss+'</b>'+
    '<div>Attached to #'+g.partner+'’s '+g.role.toLowerCase()+' for '+fmt(g.age)+(g.age===1?' tick':' ticks')+
    '</div>'+transfers+'</div>';
}

export function splitCard(row) {
  if (!row) return '';
  const expired = kind(row,'expired'), shed = kind(row,'shed'), kept = kind(row,'kept');
  const energy = row.energy > 0 ? '<p>Reserves fell by '+(row.energy<0.1 ? 'less than 0.1' : row.energy.toFixed(1))+
    ' during the split, including any excess above the smaller body’s capacity.</p>' : '';
  return `<section id="recentSplit" aria-label="Body split">
    <div class="split-title"><b>Body split</b><span>Tick ${fmt(row.tick)}</span></div>
    <div class="split-layout">${diagram(row)}<div>
      <b style="color:${colors.expired}">${expired.length} expired</b>${tissues(expired)}
      <b style="color:${colors.shed}">${shed.length} detached</b>${tissues(shed)}
      <b style="color:${colors.kept}">${kept.length} remained</b>
    </div></div>
    ${row.grips?.map(g=>endedGrip(row,g)).join('') ?? ''}
    <p>The body kept the largest connected piece. The detached cells still had time left.</p>${energy}
  </section>`;
}

// Hollow marks stay at the location of the split. Keep the full, labelled
// drawing in the inspector after the moment has passed.
export function plotSplits(layer, w, view, focus, reduced) {
  const rows = w?.branchLosses;
  const {x,y,z,h,w:width} = view;
  if (!rows || z < 1.25 || reduced) {
    layer.hidden = true;
    return;
  }
  const frame = chart(w,view);
  let marks = '';
  for (let i=rows.length-1;i>=0;i--) {
    const row = rows[i], age = w.tick-row.tick;
    const duration = row.id === focus?.id ? 120 : 54;
    if (age < 0 || age >= duration) continue;
    const {left,top,right,bottom} = bounds(row.cells);
    const fade = n(Math.min(1, 1.55*(1-age/duration)));
    const pad = 8/z;
    images(frame,left-pad,top-pad,right+pad,bottom+pad,(dx,dy)=>{
      marks += '<g opacity="'+fade+'">';
      for (const c of row.cells) {
        if (c.loss==='kept') continue;
        const X = n((c.x+dx-x)*z+width/2), Y = n((c.y+dy-y)*z+h/2), r = n(c.radius*z+2);
        const dashed = c.loss==='shed' ? ' stroke-dasharray="5 4"' : '';
        marks += '<circle cx="'+X+'" cy="'+Y+'" r="'+r+'" stroke="'+colors[c.loss]+'"'+dashed+'/>';
        if (c.loss==='expired') {
          const d = n(r*.55);
          marks += '<path d="M'+n(X-d)+' '+n(Y-d)+'l'+n(2*d)+' '+n(2*d)+'m0 '+n(-2*d)+'l'+n(-2*d)+' '+n(2*d)+'" stroke="'+colors.expired+'"/>';
        }
      }
      marks += '</g>';
    });
  }
  layer.hidden = !marks;
  if (!marks) return;
  const svg = layer.firstElementChild;
  const clipX = frame ? Math.max(0,(width-z*w.width)/2) : 0, clipY = frame ? Math.max(0,(h-z*w.height)/2) : 0;
  svg.style.clipPath = 'inset('+clipY+'px '+clipX+'px)';
  svg.setAttribute('viewBox','0 0 '+width+' '+h);
  svg.innerHTML = marks;
}
