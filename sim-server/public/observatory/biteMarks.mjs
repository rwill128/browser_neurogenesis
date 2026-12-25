import { scatter, shadeReserves } from './strikeMotion.mjs';
// Observed tissue-to-tissue transfers only. A full reserve, photosynthesis,
// a seed meal and an impact are all independent of the balance shown here.
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { SECTOR_ANGLE } from '../full-sim/js/classes/shellRing.mjs';
import { MAX_TOOTH_REACH } from '../full-sim/js/classes/livingSurface.mjs';
import { LIGHT_TICKS, linkSite } from './biteLight.mjs';
import { CONTACT_TICKS } from './biteFlow.mjs';
import { makeShapeReader } from './displayGeometry.mjs';
import { drawFringes } from './fringeView.mjs';
import { drawFangs } from './fangView.mjs';
import { drawInterceptions } from './interceptionMarks.mjs';
import { drawThornHits, drawSelfHits } from './thornDraw.mjs';
import { drawPulses } from './surfaceDraw.mjs';
import { drawGripRoutes, shadeGripSurroundings } from './gripArrows.mjs';
import { drawFields } from './fieldDraw.mjs';

const mint = '#72f2c6', coral = '#ff9686', blue = '#80c3ff', red = '#ff6976', white = '#d8e7f8';
const ink = '#071423', font = 'system-ui, sans-serif';
const directions = [[0,-1], [0,1], [-1,0], [1,0], [-.71,-.71], [.71,-.71], [-.71,.71], [.71,.71]];

// Selection is a lens on that individual's exchanges. A third animal
// draining one of its opponents must not change the value on this pair.
export function involvedRows(flow, selectedId, pair) {
  if (pair) return flow.rows.filter(({ a, b }) =>
    (a === pair.a && b === pair.b) || (a === pair.b && b === pair.a));
  if (selectedId == null) return flow.rows;
  return flow.rows.filter(r => r.a === selectedId || r.b === selectedId);
}

// Keep impacts from a third body on either animal. Never fold them into
// the pair's balance. The same subset drives light, shards and bite marks.
export function encounterBites(flow,{a,b}){
  if(!flow)return flow;
  const involved=r=>r.a===a || r.a===b || r.b===a || r.b===b;
  const rows=flow.rows.filter(involved);
  if(!rows.length)return null;
  const result={since:flow.since,rows};
  const chips=flow.chips?.filter(involved);
  if(chips?.length)result.chips=chips;
  if(flow.drains){
    const payers=new Set(rows.filter(r=>r.gain>0).map(r=>r.b));
    const drains=flow.drains.filter(r=>payers.has(r.id));
    if(drains.length)result.drains=drains;
  }
  return result;
}

export function biteBalances(rows) {
  const totals = new Map();
  function row(id) {
    let r = totals.get(id);
    if (!r) {
      r = { id, taken: 0, lost: 0, blockedIncoming: 0, blockedOutgoing: 0, last: -1, net: 0 };
      totals.set(id, r);
    }
    return r;
  }
  for (const hit of rows) {
    const a = row(hit.a), b = row(hit.b);
    a.taken += hit.gain;
    a.blockedOutgoing += hit.blocked;
    b.lost += hit.gain;
    b.blockedIncoming += hit.blocked;
    a.last = Math.max(a.last, hit.last);
    b.last = Math.max(b.last, hit.last);
  }
  for (const r of totals.values()) r.net = r.taken - r.lost;
  return totals;
}

// Roundoff can cancel opposite payments. A one-way transfer, however
// small, is still a successful bite. A block can also wear down a shell.
function evenTrade(r) {
  return Math.abs(r.net) <= 8 * Number.EPSILON * Math.max(r.taken, r.lost);
}

export function biteValue(r) {
  if (!r.taken && !r.lost) {
    if (r.blockedIncoming && r.blockedOutgoing) return 'Bites blocked';
    return r.blockedIncoming ? 'Blocked a bite' : 'Bite took nothing';
  }
  if (evenTrade(r)) return '±0';
  const n = Math.abs(r.net);
  const digits = n < .01 ? '<0.01' : n < 1 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : n.toFixed();
  return (r.net > 0 ? '+' : '−') + digits;
}

export function biteColor(r) {
  if (!r.taken && !r.lost) return r.blockedIncoming ? (r.blockedOutgoing ? white : blue) : red;
  return evenTrade(r) ? white : r.net > 0 ? mint : coral;
}

export function reserveFraction(body) {
  return body.currentMaxEnergy > 0 ? Math.min(1, Math.max(0, body.creatureEnergy / body.currentMaxEnergy)) : 0;
}

// Convert a local displacement to the image shown around the camera. A bite
// at a seam must not send a tracer across the entire chart.
function position(p, world, v) {
  return {
    x: v.w / 2 + wrapDelta(p.x - v.x, world.width) * v.z,
    y: v.h / 2 + wrapDelta(p.y - v.y, world.height) * v.z,
  };
}

function overlaps(a, b, space) {
  return Math.abs(a.x - b.x) < a.w + b.w + space && Math.abs(a.y - b.y) < a.h + b.h + space;
}

// Keep a sign attached to a real outer cell, not to empty space at the
// center of a bent limb. Only read detailed anatomy for bodies in frame.
function place(subject, v, cells, occupied, selected, previous) {
  const ends = directions.map(() => null);
  for (const { x, y, r } of subject.cells) {
    if (x < 0 || y < 0 || x > v.w || y > v.h) continue;
    for (let i = 0; i < directions.length; i++) {
      const [dx, dy] = directions[i], extent = dx * x + dy * y + r;
      if (!ends[i] || ends[i].extent < extent) ends[i] = { x: x + dx*r, y: y + dy*r, extent };
    }
  }
  const anchor = subject.anchor;
  if (anchor) for (const [dx, dy] of directions)
    ends.push({ x: anchor.x + dx * anchor.r, y: anchor.y + dy * anchor.r });
  let best, cost = Infinity;
  for (let i = 0; i < ends.length; i++) {
    const tip = ends[i];
    if (!tip) continue;
    const [dx, dy] = directions[i % directions.length];
    for (const gap of [18, 39, 62]) {
      const x = Math.round(tip.x + dx * gap + Math.sign(dx) * subject.half);
      const y = Math.round(tip.y + dy * gap + Math.sign(dy) * 14);
      const b = { x, y, w: subject.half, h: 14, tip, dir: i };
      if (x < b.w + 8 || x > v.w - b.w - 8 || y < 69 || y > v.h - 85) continue;
      if (occupied.some(o => overlaps(o, b, 5))) continue;
      if (selected && overlaps(b, selected, 3)) continue;
      let score = gap + (i % directions.length) - (previous === i ? 25 : 0);
      if (anchor) score += Math.hypot(x - anchor.x, y - anchor.y) * .38;
      if (score >= cost) continue;
      // Test actual cells. A branched animal's empty bounding rectangle
      // can be many times the size of the tissue the label must avoid.
      for (const p of cells) {
        if (Math.abs(x - p.x) < b.w + p.r && Math.abs(y - p.y) < b.h + p.r) score += 110;
        if (score >= cost) break;
      }
      if (score < cost) { cost = score; best = b; }
    }
  }
  return best;
}

function shield(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.lineTo(6, -4.5);
  ctx.quadraticCurveTo(6, 4, 0, 7.5);
  ctx.quadraticCurveTo(-6, 4, -6, -4.5); ctx.closePath();
  ctx.fillStyle = '#1651b9';
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4; ctx.strokeStyle = ink; ctx.stroke();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = '#c2ecff';
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2.5, 0); ctx.lineTo(2.5, 0); ctx.stroke();
  ctx.restore();
}

// The arc belongs to the struck material, so it follows that cell's
// rotation. A uniform halo only identifies a participant. Never infer an
// impact location from a later pose or from an unrelated patch of wear.
function markTissue(ctx, cell, footprint, width, color) {
  const local = footprint && cell.angle !== undefined;
  const start = local ? cell.angle + (footprint[0] - .5) * SECTOR_ANGLE : 0;
  const end = local ? start + footprint[1] * SECTOR_ANGLE : 2 * Math.PI;
  ctx.save();
  if (!local) ctx.globalAlpha *= .69;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(cell.x, cell.y, cell.r + 2, start, end);
  ctx.strokeStyle = ink;
  ctx.lineWidth = local ? width + 3 : width * .6 + 1.5;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = local ? width : width * .6;
  ctx.stroke();
  ctx.restore();
}

// Small opposing crescents leave the damaged fibers in view. The mint
// intake below starts here, not at the larger of the two paying cells.
function markLink(ctx, site, width) {
  const r = Math.max(4, site.r + 3);
  ctx.beginPath();
  for (const angle of [0, Math.PI]) {
    ctx.moveTo(site.x + r*Math.cos(angle-1.12), site.y + r*Math.sin(angle-1.12));
    ctx.arc(site.x, site.y, r, angle-1.12, angle+1.12);
  }
  ctx.lineWidth = width + 2; ctx.strokeStyle = ink; ctx.stroke();
  ctx.lineWidth = width; ctx.strokeStyle = coral; ctx.stroke();
}

function contact(ctx, fang, wound, row, tick, age, zoom, reciprocal) {
  const x = wound.x, y = wound.y, dx = fang.x - x, dy = fang.y - y;
  const d = Math.hypot(dx, dy);
  if (d < .1 && !row.link) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (CONTACT_TICKS - age) / 4);
  const width = Math.min(5, 2 + zoom * .21);
  if (row.link) markLink(ctx, wound, width);
  else markTissue(ctx, wound, row.footprint, width, row.paid > 0 ? coral : blue);
  if (d < .1) { ctx.restore(); return; }
  if (row.paid > 0) markTissue(ctx, fang, null, width, mint);
  else {
    // Two red flanks keep the attacking tooth visible behind a shield
    // even when both cells nearly share a screen pixel.
    const a = Math.atan2(-dy, -dx);
    ctx.beginPath();
    for (const sign of [-1, 1]) {
      const axis = a + sign * 1.5;
      const size = fang.r + 3;
      ctx.moveTo(fang.x + size * Math.cos(axis-.6), fang.y + size * Math.sin(axis-.6));
      ctx.lineTo(fang.x + (size+1)*Math.cos(axis), fang.y + (size+1)*Math.sin(axis));
      ctx.lineTo(fang.x + size * Math.cos(axis+.6), fang.y + size * Math.sin(axis+.6));
    }
    ctx.lineWidth = 4.1; ctx.strokeStyle = ink; ctx.stroke();
    ctx.lineWidth = 2.3; ctx.strokeStyle = red; ctx.stroke();
  }
  // Only the exchange symbols move between centers. Never offset a
  // measured patch to make space for a simultaneous reciprocal transfer.
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  // Short-lived intake streaks mark the size and direction of a real
  // transfer. They fade at the fang even when the prey has moved away.
  if (row.paid > 0 && d > 18 && age < 8) {
    ctx.save();
    const strength = Math.min(1, Math.sqrt(row.paid / 24));
    const phase = (tick % 8) / 8;
    ctx.globalAlpha *= (.38 + .62*strength)*(1-age/8);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const end = (phase+i/3)%1;
      const x = d*(.12+.78*end);
      const offset = Math.sin(end*Math.PI)*(i-1)*Math.min(6,d/10);
      ctx.beginPath();
      ctx.moveTo(x-Math.min(end*.6,.20)*d, offset);
      ctx.lineTo(x, offset*.73);
      ctx.lineWidth = 1.3 + strength*2;
      ctx.strokeStyle = end < .36 ? '#ff874c' : mint;
      ctx.stroke();
    }
    ctx.restore();
  }
  // Leave the actual tooth, cleft and draining organ in view.
  if (row.link) ctx.translate(0, Math.min(34, wound.r + 10));
  else if (reciprocal || d > 25) ctx.translate(0, Math.min(34, d * .52));
  // At tangency the midpoint often lies on top of the struck material.
  // Leave enough room to see it, even when the two radii differ.
  const clear = row.footprint ? Math.min(d * .88, wound.r + 14) : 0;
  if (row.paid > 0) {
    const part = (tick % 9) / 9;
    const mid = d * (.18 + .64 * part);
    const size = Math.min(7, Math.max(3.5, d * .26));
    // A bright mint front moves from the paying cell into the fang.
    ctx.beginPath();
    ctx.moveTo(mid-size*1.15, 0); ctx.lineTo(mid, 0);
    ctx.lineWidth = 5; ctx.strokeStyle = ink; ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = mint; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mid - size * .55, -size * .78); ctx.lineTo(mid + size * .46, 0);
    ctx.lineTo(mid - size * .55, size * .78);
    ctx.lineWidth = 5.5; ctx.strokeStyle = ink; ctx.stroke();
    ctx.lineWidth = 2.7; ctx.strokeStyle = '#f1fff9'; ctx.stroke();
  } else {
    ctx.translate(Math.max(clear, d / 2), 0); ctx.rotate(-Math.atan2(dy, dx));
    shield(ctx, 0, 0, Math.min(1.25, .78 + zoom * .052));
  }
  ctx.restore();
}

function tag(ctx, b, subject, alpha) {
  const { x, y, w, tip } = b;
  const tone = biteColor(subject);
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(Math.max(x-w+4, Math.min(tip.x, x+w-4)), y);
  ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = tone; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.beginPath(); ctx.arc(tip.x, tip.y, 2.2, 0, 2 * Math.PI);
  ctx.fillStyle = tone; ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x - w, y - 14, 2 * w, 28, 7);
  ctx.fillStyle = '#061120f5'; ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = tone + 'aa'; ctx.stroke();
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  if (subject.name) {
    ctx.font = '500 11px ' + font; ctx.fillStyle = '#c6d5e3';
    ctx.fillText(subject.name, x - w + 8, y - 2);
  }
  ctx.textAlign = 'right'; ctx.fillStyle = tone; ctx.font = '700 13px ' + font;
  ctx.fillText(subject.value, x + w - 8, y - 2);
  const width = 2*w - 16;
  ctx.fillStyle = '#415060'; ctx.fillRect(x - w + 8, y + 7, width, 2.5);
  ctx.fillStyle = '#dfedff'; ctx.fillRect(x - w + 8, y + 7, width * subject.reserve, 2.5);
  ctx.globalAlpha = 1;
}

// A positive running balance can coincide with a newly blocked bite.
// Only name the material if the final strike itself supplied that reading.
export function strikeCaption(row) {
  const c = row.coatedLast && row.contact;
  if (row.paid > 0) {
    const gain = biteValue({ net: row.paid, taken: row.paid, lost: 0 });
    if (row.link) return '#' + row.a + ' bit #' + row.b + '’s link  ·  ' + gain;
    if (row.embeddedLast) return '#' + row.a + ' drew from #' + row.b + '  ·  ' + gain;
    return '#' + row.a + (c ? ' broke through #' + row.b + '’s shell' : ' bit #' + row.b) + '  ·  ' + gain;
  }
  const percent = x => x > 0 && x < .001 ? '<0.1%' : Number((100*x).toFixed(1)) + '%';
  const blocked = '#' + row.b + ' blocked #' + row.a;
  if (!c) return blocked;
  const from = percent(c.before), to = percent(c.after);
  return blocked + '  ·  Shell ' + (from === to ? to + ' left' : from + ' → ' + to);
}

function legend(ctx, v, ticks, pair, selectedId, latest, reverse) {
  const compact = v.w < 560;
  const scope = pair ? 'Pair' : selectedId == null ? 'Bites' : (compact ? '#' : 'Bites · #') + selectedId;
  const label = scope + ' · ' + ticks + (compact ? 't' : ticks === 1 ? ' tick' : ' ticks');
  ctx.font = '600 11px ' + font;
  const x = v.w < 710 ? 9 : 16, y = pair && v.w < 740 ? 95 : 55;
  const pos = x + Math.ceil(ctx.measureText(label).width) + 27;
  const shieldLabel = pos + 114 + ctx.measureText('Blocked bite').width + 13 + x <= v.w
    ? 'Blocked bite' : 'Blocked';
  const shift = compact ? 0 : 58;
  const reserveX = pos + 114 + shift + Math.ceil(ctx.measureText(shieldLabel).width) + 13;
  const w = Math.min(v.w-2*x, reserveX - x + (compact ? 0 : 70));
  const caption = latest && strikeCaption(latest);
  ctx.beginPath(); ctx.roundRect(x, y, w, reverse ? 71 : caption ? 51 : 27, 7);
  ctx.fillStyle = '#071523e6'; ctx.fill();
  ctx.font = '600 11px ' + font;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = white; ctx.fillText(label, x + 9, y + 13);
  ctx.fillStyle = mint; ctx.fillText('+ Gain', pos, y + 13);
  ctx.fillStyle = coral; ctx.fillText('− Loss', pos + 48, y + 13);
  if (!compact) {
    ctx.fillStyle = red;
    ctx.fillText('● Fang', pos + 97, y + 13);
  }
  shield(ctx, pos + 103 + shift, y + 13, .8);
  ctx.fillStyle = blue; ctx.fillText(shieldLabel, pos + 114 + shift, y + 13);
  if (caption) {
    ctx.fillStyle = '#2d4056'; ctx.fillRect(x+9,y+26,w-18,1);
    ctx.font = '600 12px ' + font;
    ctx.fillStyle = latest.paid ? mint : blue;
    ctx.fillText(caption, x + 9, y + 38, w - (compact ? 18 : 96));
    if (reverse) {
      ctx.fillStyle = reverse.paid ? mint : blue;
      ctx.fillText(strikeCaption(reverse), x + 9, y + 58, w - (compact ? 18 : 96));
    }
    if (!compact) {
      ctx.fillStyle = '#aabed6'; ctx.font = '500 11px ' + font;
      ctx.textAlign = 'right'; ctx.fillText(reverse ? 'Same tick' : latest.embeddedLast ? 'Lodged fang' : 'Last strike', x + w - 10, y + 38);
      ctx.textAlign = 'left'; ctx.font = '600 11px ' + font;
    }
  }
  if (!compact) {
    ctx.fillStyle = white; ctx.fillRect(reserveX, y + 12, 10, 2);
    ctx.fillText('Reserve', reserveX + 15, y + 13);
  }
}

// Make the live canvas and the offline recorder use the same diagram.
// A recorded shape is borrowed only for a visible animal and never retained.
export function bitePainter({contactsOnly=false,frameTicks=CONTACT_TICKS}={}) {
  const read = makeShapeReader();
  let prior = new Map(), lastTick = -1;
  function endpoint(world, v, subject, index) {
    if (index < 0) return;
    const cell = subject.cells?.[index];
    if (cell) return { x: cell.x, y: cell.y, r: cell.r - 3, angle: cell.angle };
    const p = read(subject.body).massPoints[index];
    if (p) return { ...position(p.pos, world, v), r: p.radius * v.z, angle: p.ring?.angle };
  }
  function strand(world, v, subject, link) {
    const site = linkSite(read(subject.body),link);
    if (site) return { ...position(site.pos,world,v), r:site.radius * v.z };
  }
  return (ctx, world, v, flow, selectedId, pair = null, reduced = false) => {
    if (!flow || flow.since >= world.tick || flow.since < world.tick - 60 || (!pair && v.z < 1.25)) {
      prior.clear();
      return false;
    }
    if (world.tick < lastTick || world.tick - lastTick > 10) prior.clear();
    lastTick = world.tick;
    const rows = involvedRows(flow, selectedId, pair);
    const totals = biteBalances(rows);
    const visible = new Map();
    let selection;
    for (const r of totals.values()) {
      const body = world.living.get(r.id);
      if (!body) continue;
      const b = body.getBoundingBox();
      const { x, y } = position({ x: b.minX + b.width/2, y: b.minY + b.height/2 }, world, v);
      const w = b.width * v.z / 2, h = b.height * v.z / 2;
      if (x + w < 0 || x - w > v.w || y + h < 0 || y - h > v.h) continue;
      const age = world.tick - r.last, selected = r.id === selectedId;
      if (selected) selection = { x, y: y + h + 25, w: 65, h: 14 };
      const distance = Math.hypot(x - v.w/2, y - v.h/2);
      const priority = (selected ? 1e5 : 0) +
        (age < CONTACT_TICKS ? 500 : 0) - distance - age * 4 + (prior.has(r.id) ? 60 : 0);
      visible.set(r.id, { ...r, x, y, w, h, age, body, priority, reserve: reserveFraction(body) });
    }
    shadeReserves(ctx, world, v, flow.drains, visible, read);
    const chips = !reduced && scatter(ctx, world, v, flow.chips, pair);
    if (!visible.size) { prior.clear(); return chips; }
    const candidates = [...visible.values()].sort((a,b) => b.priority - a.priority || a.id - b.id);
    const limit = Math.min(v.z < 2.5 ? 5 : 10, Math.max(3, Math.floor(v.w * v.h / 78000)));
    const labels = pair || contactsOnly ? [] : candidates.slice(0, 2 * limit);
    const cells = [];
    for (const subject of labels) {
      subject.cells = [];
      for (const p of read(subject.body).massPoints) {
        const xy = position(p.pos, world, v);
        xy.r = p.radius * v.z + 3;
        xy.angle = p.ring?.angle;
        subject.cells.push(xy);
        cells.push(xy);
      }
    }
    const occupied = [{ x: 251, y: 91, w: 251, h: 39 }];
    if (v.w < 940) occupied.push({ x: 98, y: v.h - 103, w: 96, h: 24 });
    const next = new Map();
    let drawn = false;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    const contacts = new Map();
    let latest;
    for (const r of rows) {
      if ((pair || selectedId != null) && world.tick - r.last < LIGHT_TICKS &&
          (!latest || r.last > latest.last || (r.last === latest.last && r.a !== latest.a && r.paid > latest.paid)))
        latest = r;
      // Anchor each tag near the most recent contact. A stable choice of
      // partner on ties avoids alternating ends during reciprocal feeding.
      for (const id of [r.a, r.b]) {
        const subject = visible.get(id);
        if (subject?.cells && r.last === subject.last && !subject.anchor)
          subject.anchor = subject.cells[id === r.a ? r.fang : r.target];
      }
      if (!visible.has(r.a) || !visible.has(r.b) || world.tick - r.last >= CONTACT_TICKS) continue;
      // A single-step pair film compares fresh impacts. A shield from a
      // previous frame would hide a later unloaded touch on the same site.
      if (contactsOnly && world.tick-r.last>=frameTicks) continue;
      const fang = endpoint(world, v, visible.get(r.a), r.fang);
      const wound = r.link ? strand(world, v, visible.get(r.b), r.link)
        : endpoint(world, v, visible.get(r.b), r.target);
      if (!fang || !wound) continue;
      // Small local cues only. Never span the map if endpoints drift
      // apart or fall on opposite edges of the visible period.
      const reach = (r.link ? MAX_TOOTH_REACH : 3) * fang.r;
      if (Math.hypot(fang.x - wound.x, fang.y - wound.y) > reach + wound.r + 8) continue;
      contacts.set(r.a + '/' + r.b, { r, fang, wound });
    }
    for (const { r, fang, wound } of contacts.values()) {
      const reverse = contacts.get(r.b + '/' + r.a)?.r;
      const reciprocal = !r.link && !reverse?.link && reverse?.fang === r.target && reverse.target === r.fang;
      // Keep both labels clear of the opening and the material in flight.
      // Do not cover a twisting contact just because there is room between arms.
      if (v.w > 640 && v.z >= 2 && !pair)
        occupied.push({ x:(fang.x+wound.x)/2, y:(fang.y+wound.y)/2,
          w:Math.abs(fang.x-wound.x)/2+34, h:Math.abs(fang.y-wound.y)/2+34 });
      contact(ctx, fang, wound, r, reduced ? 4 : world.tick, world.tick - r.last, v.z, reciprocal);
      drawn = true;
    }
    // Pair tracking already has two individually positioned buttons. Put
    // the pair's own values there instead of drawing a second set of tags.
    for (const r of labels) {
      if (next.size >= limit) break;
      r.name = v.z >= 3.5 || r.id === selectedId ? '#' + r.id : '';
      r.value = biteValue(r);
      ctx.font = '500 11px ' + font;
      const nameWidth = r.name ? ctx.measureText(r.name).width + 7 : 0;
      ctx.font = '700 13px ' + font;
      r.half = Math.ceil(8 + (nameWidth + ctx.measureText(r.value).width) / 2);
      const label = place(r, v, cells, occupied, selection, prior.get(r.id));
      if (!label) continue;
      next.set(r.id, label.dir);
      occupied.push(label);
      tag(ctx, label, r, Math.min(1, (60 - r.age) / 15));
      drawn = true;
    }
    prior = next;
    if (!contactsOnly && (drawn || pair)) {
      const reverse = latest && rows.find(r => r.last === latest.last && r.a === latest.b && r.b === latest.a);
      legend(ctx, v, world.tick - flow.since, !!pair, selectedId, latest, reverse);
    }
    ctx.restore();
    return drawn || chips || !!pair;
  };
}

export function biteLayer(canvas, motion = matchMedia('(prefers-reduced-motion: reduce)')) {
  const paint = bitePainter();
  let ctx;
  return (world, v, enabled, selectedId, pair, chemistry=false, partners=null, showThorns=enabled) => {
    const bites=enabled && (world.biteFlow || selectedId!=null) && (pair || v.z>=1.25);
    const guards=showThorns && world.interceptions && (partners || pair || v.z>=1.25);
    const thorns=showThorns && world.thornHits && (partners || pair || v.z>=1.25);
    const own=enabled && world.selfHits && !partners && !pair && v.z>=1.25;
    const traces=chemistry && world.surfacePulses && (partners || pair || v.z>=1.25);
    const routes=chemistry && partners?.grip;
    const fields=chemistry && world.fieldForces && !pair && (partners?.field ||
      (!partners && (selectedId!=null ? v.z>=1.25 : v.z>=3.25)));
    if (!bites && !guards && !thorns && !own && !traces && !routes && !fields) {
      canvas.hidden = true;
      return;
    }
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(v.w * dpr), h = Math.round(v.h * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx ??= canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, v.w, v.h);
    const outlined = (routes || fields && partners || traces && partners?.chemistry) &&
      shadeGripSurroundings(ctx,world,v,partners);
    const force = fields && drawFields(ctx,world,v,partners,selectedId,motion.matches);
    const fringe = bites && !pair && drawFringes(ctx, world, v, selectedId);
    const reach = bites && !pair && drawFangs(ctx, world, v, selectedId);
    const marks = bites && paint(ctx, world, v, world.biteFlow, selectedId, pair, motion.matches);
    const arrows = routes && drawGripRoutes(ctx,world,v,partners,motion.matches);
    const punctures=thorns && drawThornHits(ctx,world,v,world.thornHits,partners??pair,selectedId,motion.matches);
    const pulses = traces && drawPulses(ctx,world,v,world.surfacePulses,partners??pair,selectedId,motion.matches);
    const wounds = own && drawSelfHits(ctx,world,v,world.selfHits,selectedId,motion.matches);
    const sparks=guards && drawInterceptions(ctx,world,v,world.interceptions,partners??pair,selectedId,motion.matches);
    canvas.hidden = !(marks || sparks || punctures || wounds || arrows || pulses || reach || fringe || force ||
      (outlined && partners.trioIds));
  };
}
