import { CLOSING_REACH_RULES, closingSiteForTip, closingReach, validClosingLength } from '../full-sim/js/engine/closingReach.mjs';
import { armColors, markSpan } from './braceView.mjs';
import { pointRole } from './displayGeometry.mjs';
import { tissueName } from './tissues.mjs';

// Only a paid, surviving spring counts. An ordinary triangle, a branch
// with another sprout or an unused reach allele is not a closing spring.
export function tipSpringReach(body, edge, scale = 1) {
  if (!edge.closingSite || edge.detached || edge.p1 === edge.p2 || edge.p1.detached ||
      !body.massPoints.includes(edge.p1) || body.maturation?.active?.point === edge.p2) return;
  const site = closingSiteForTip(body,edge.p2);
  if (site?.id === edge.closingSite && site.closingReach === closingReach(site.closingReach) &&
      validClosingLength(edge.restLength, site.closingReach, scale))
    return site.closingReach;
}

export function tipSpring(body, edge, scale = 1) {
  return tipSpringReach(body,edge,scale) !== undefined;
}

// A new point's stem ends at the point. Later buds anchored there start
// at that point. Never replace a lost stem with one of those younger rods.
function rootIndex(body, tip, edge) {
  const stem = body.springs.find(s => s !== edge && s.p2 === tip && !s.detached && !s.p1.detached);
  const root = stem ? body.massPoints.indexOf(stem.p1) : -1;
  return root < 0 ? null : root;
}

export function inspectTipSprings(body, site, scale = 1) {
  const reach = site.closingReach;
  if (reach !== closingReach(reach)) return;
  let supports;
  if (reach >= 4) for (let i=0; i<body.springs?.length; i++) {
    const s = body.springs[i];
    if (s.closingSite === site.id && tipSpring(body,s,scale)) {
      (supports ??= []).push([i, body.massPoints.indexOf(s.p2), body.massPoints.indexOf(s.p1),
        rootIndex(body,s.p2,s), s.restLength]);
    }
  }
  return {closingReach:reach, ...(supports && {supports})};
}

function check(ok) {
  if (!ok) throw Error('Invalid tip support record.');
}

// One sparse row per body, followed by ordered spring index / site ID
// pairs. Check the exact current links without expanding recorded bodies.
export function readTipEdges(row, links, offset, n, m, reaches) {
  check(Array.isArray(row) && row.length >= 3 && row.length % 2 && row.length <= 2*Math.min(n,m)+1);
  if (reaches !== undefined) check(Array.isArray(reaches) && reaches.length === (row.length-1)/2);
  const bySite = reaches?.length > 1 ? new Map() : null;
  const edges = new Map(), tips = new Map();
  let last = -1;
  for (let i=1; i<row.length; i+=2) {
    const index = row[i], site = row[i+1];
    check(Number.isSafeInteger(index) && index > last && index < m &&
      typeof site === 'string' && /^site-\d+-\d+$/.test(site));
    const neighbor = links[offset+2*index], tip = links[offset+2*index+1];
    check(neighbor < n && tip < n && neighbor !== tip && !tips.has(tip));
    last = index;
    const edge = {key:'growth-'+site, tip, neighbor, root:null};
    // Earlier frames identify paid links but omit the allele. Never infer
    // it from a relative, even one expressing the same developmental site.
    if (reaches) {
      const reach = reaches[(i-1)/2];
      check(reach === closingReach(reach) && reach >= 4 && (!bySite?.has(site) || bySite.get(site) === reach));
      bySite?.set(site,reach);
      edge.reach = reach;
    }
    tips.set(tip,edge);
    edges.set(index,edge);
  }
  for (let i=0; i<m; i++) {
    const edge = tips.get(links[offset+2*i+1]);
    if (!edge || edges.has(i)) continue;
    const root = links[offset+2*i];
    check(root < n && root !== edge.neighbor && root !== edge.tip && edge.root === null);
    edge.root = root;
  }
  return edges;
}

// Inspection can arrive separately while paused or after seeking. Keep
// it tied to this frame, including which side is the newly grown cell.
export function checkTipDetail(view,body,sites) {
  const edges = body?.tipEdges;
  let seen;
  if (Array.isArray(sites)) for (const row of sites) {
    if (row?.closingReach === undefined && row?.supports === undefined) continue;
    const reach = row.closingReach;
    check(body && view.rules >= CLOSING_REACH_RULES && reach === closingReach(reach) &&
      typeof row.key === 'string' && /^growth-site-\d+-\d+$/.test(row.key));
    if (row.supports === undefined) continue;
    check(reach >= 4 && edges && Number.isSafeInteger(row.number) && row.number > 0 &&
      Number.isSafeInteger(row.built) && row.built > 0 && Array.isArray(row.pattern) &&
      Array.isArray(row.cells) && Array.isArray(row.supports) &&
      row.supports.length > 0 && row.supports.length <= edges.size);
    for (const line of row.supports) {
      check(Array.isArray(line) && line.length === 5);
      const [index,tip,neighbor,root,length] = line, edge = edges.get(index);
      check(edge && !seen?.has(index) && edge.key === row.key && (edge.reach === undefined || edge.reach === reach) &&
        edge.tip === tip && edge.neighbor === neighbor &&
        edge.root === root && row.cells.includes(tip) && validClosingLength(length,reach,view.bodyScale));
      const cell = row.pattern.find(c => c?.[3] === tip);
      check(Array.isArray(cell) && Number.isSafeInteger(cell[0]) && cell[0] >= 0 &&
        cell[0] < row.built && cell[4] === pointRole(body,tip));
      (seen ??= new Set()).add(index);
    }
  }
  check(!edges || seen?.size === edges.size);
}

const mint = armColors[0];
export function tipCaption(row, scale = 1) {
  const reach = row.closingReach;
  if (!Number.isFinite(reach)) return '';
  const status = reach < 4 ? ' · inactive below '+4*scale : row.supports ?
    ' · '+row.supports.length+' added spring'+(row.supports.length === 1 ? '' : 's') : '';
  const units = (reach*scale).toFixed(2);
  const label = reach < 4 && Number(units) >= 4*scale ? '&lt;'+4*scale : units;
  return '<span class="'+(row.supports ? 'brace-count' : 'site-roles')+'">Tip reach · '+label+' units'+status+'</span>';
}

export function tipPanel(row,body) {
  if (!(row.closingReach >= 4)) return '';
  let lines = '<div class="build-connections"><small>A mature tip can add a spring to another cell on the same root. Its inherited reach limits the distance between their centers.</small>';
  for (const [,tip,neighbor,root,length] of row.supports ?? []) {
    if (!row.cells.includes(tip) || !body?.massPoints[tip] || !body.massPoints[neighbor]) continue;
    const cell = i => tissueName(body.massPoints[i])+' '+(i+1);
    lines += '<div><b style="color:'+mint+'">'+cell(tip)+' ↔ '+cell(neighbor)+'</b><br>'+
      (root === null ? 'Original root gone' : 'Root · '+cell(root))+' · '+length.toFixed(2)+' units at rest</div>';
  }
  return lines+'</div>';
}

export function markTipSprings(row,body,draw) {
  for (const [,tip,neighbor] of row.supports ?? []) {
    if (row.cells.includes(tip)) markSpan(body.massPoints[tip],body.massPoints[neighbor],mint,draw);
  }
}

// Emphasize the extra spring on the living diagram only. A pin follows
// the growth site through future builds, never the current cell index.
export function tipDiagram(sites,live,pin) {
  let path='', buttons='';
  for (const row of sites ?? []) {
    if (!row.supports) continue;
    for (const [,tip,neighbor] of row.supports) {
      const [x,y] = live[tip], [u,v] = live[neighbor];
      path += 'M'+x+' '+y+'L'+u+' '+v;
    }
    buttons += '<button class="bend-pin" data-site="'+row.key+'" aria-pressed="'+(pin===row.key)+'">'+
      '<svg aria-hidden="true" width="21" height="12" viewBox="0 0 21 12" fill="'+mint+'">'+
      '<path d="M3 6H18" stroke="'+mint+'" stroke-width="2"/><circle cx="3" cy="6" r="3"/><circle cx="18" cy="6" r="3"/></svg>'+
      'Trace tip spring'+(row.supports.length===1?'':'s')+' · Site '+row.number+'</button>';
  }
  return {path:path && '<path fill="none" stroke="'+mint+'" stroke-width="1.4" d="'+path+'"/>', buttons};
}
