// node scripts/study-symmetry.mjs --rules 181 --scale 4 --seed 1321 --ticks 0,1200 --out artifacts/arms181
// Snapshot statistics are for all survivors. Plate examples favor distinct
// arm counts, matching tissues, thorns and offspring. All use live poses.
import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startChrome } from './webgpu-world.mjs';
import { browserScales, CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';

// Serialized into a private Chrome page by startChrome.
async function study(w, { tick, setup, plate, birthPair }) {
  const { armSite } = await import('./observatory/frameArms.mjs');
  const { tissueName, pointColor, repeatedChanges } = await import('./observatory/tissues.mjs');
  if (setup) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Worker setup failed');
  }
  // Compare direct births before the parent can leave the population. Count
  // changes at the same material addresses AND policy loci, excluding newly
  // added or lost arms, pollen exchange, detached fragments and reattachments.
  let eventAtTick;
  const changes = { compared: 0, shared: 0, acquired: 0, released: 0, examples: [] };
  function compare(child) {
    if (!child || child.pollenParentId != null || !child.generation) return;
    const parent = w.living.get(child.parentBodyId);
    if (!parent || parent.generation + 1 !== child.generation) return;
    changes.compared++;
    const rows = new Map();
    for (const q of child.blueprintPoints) {
      if (!q.frameSite) continue;
      const p = parent.blueprintPoints.find(p => p.policyLocus === q.policyLocus && p.frameSite === q.frameSite);
      if (!p) continue;
      const key = Math.abs(q.frameSite) & 15;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push([p, q]);
    }
    for (const pairs of rows.values()) {
      if (pairs.length < 2) continue;
      const before = pairs.filter(([p]) => p.organRepeat).length;
      const after = pairs.filter(([,q]) => q.organRepeat).length;
      if (before > after) changes.released++;
      if (before < after) changes.acquired++;
      const shared = pairs.filter(([p,q]) => p.organRepeat && q.organRepeat);
      if (shared.length < 2) continue;
      const oldRole = tissueName(shared[0][0]), newRole = tissueName(shared[0][1]);
      if (!shared.every(([p,q]) => tissueName(p) === oldRole && tissueName(q) === newRole))
        throw Error('Inconsistent organ link on #' + child.id);
    }
    for (const { row, copies, oldRole, newRole } of repeatedChanges(parent, child)) {
      changes.shared++;
      const event = { tick:w.tick, parent:parent.id, child:child.id, generation:child.generation,
        row, copies, oldRole, newRole };
      if (w.tick === tick && (!eventAtTick || event.copies > eventAtTick.copies)) eventAtTick = event;
      changes.examples.push(event);
      changes.examples.sort((a,b) => b.copies-a.copies);
      changes.examples.length = Math.min(8, changes.examples.length);
    }
  }

  const start = performance.now(), from = w.tick;
  while (w.tick < tick) {
    const first = w.state.nextSoftBodyId;
    w.step();
    await w.fluid.settled();
    for (let i = first; i < w.state.nextSoftBodyId; i++) compare(w.living.get(i));
  }
  const elapsedMs = performance.now() - start;
  if (w.tick !== tick || !w.fluid.solver?.worker || w.state.drift?.stats.workers !== 2) throw Error('Incomplete run');

  function measure(body, live) {
    const plan = body.blueprintPoints, ps = live ? body.massPoints : plan;
    const arms = new Map();
    let hub, mirror = false;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], site = live ? armSite(plan,p,i) : p.frameSite;
      if (site === undefined) continue;
      const row = Math.abs(site) % 16, ray = Math.abs(site) >> 4;
      const gene = live ? plan.find(q => q.frameSite === site) : p;
      const cell = { p, i, shared: gene?.organRepeat, x: live ? p.pos.x : p.relX, y: live ? p.pos.y : p.relY };
      if (site === 0) hub = cell;
      else {
        if (!arms.has(ray)) arms.set(ray, new Map());
        arms.get(ray).set(row, cell);
        if (site < 0) mirror = true;
      }
    }
    const n = arms.size;
    if (!hub || n < 2 || mirror && n !== 2) return;
    const rays = [...arms.keys()].sort((a,b) => a-b).map(k => arms.get(k));
    const joined = (a,b) => live
      ? body.springs.some(s => !s.detached && (s.p1 === a.p && s.p2 === b.p || s.p1 === b.p && s.p2 === a.p))
      : body.blueprintSprings.some(s => s.p1Index === a.i && s.p2Index === b.i || s.p1Index === b.i && s.p2Index === a.i);
    if (!rays.every(r => r.has(1) && r.has(2) && joined(hub,r.get(1)) && joined(r.get(1),r.get(2)))) return;
    const rows = [...new Set(rays.flatMap(r => [...r.keys()]))].sort((a,b) => a-b);
    const roles = [], vectors = [], shared = [];
    // A row compares homologous tissue, including the distinction
    // between a fang and a thorn. Tagged rows are also linked genetically.
    // Extra growth outside the addressed arms does not enter the fit.
    for (const row of rows) {
      if (rays.some(r => !r.has(row))) continue;
      const cells = rays.map(r => r.get(row)), name = tissueName(cells[0].p);
      const match = cells.every(c => tissueName(c.p) === name);
      roles.push(match ? name : null);
      if (match && cells.every(c => c.shared)) shared.push(name);
      vectors.push(cells.map(c => [c.x-hub.x,c.y-hub.y]));
    }
    // Fit one common reflection axis by least squares. For rotations
    // undo the expected angular displacement of each numbered ray.
    let a = 0, b = 0;
    if (mirror) for (const [[x,y],[u,v]] of vectors) {
      a += x*u-y*v;
      b += x*v+y*u;
    }
    let explained = 0, reach = 0;
    for (const points of vectors) {
      let sx = 0, sy = 0;
      for (let j = 0; j < n; j++) {
        const [x,y] = points[j], t = mirror ? j*Math.atan2(b,a) : -j*2*Math.PI/n;
        const v = mirror && j ? -y : y;
        sx += x*Math.cos(t) - v*Math.sin(t);
        sy += x*Math.sin(t) + v*Math.cos(t);
        reach += x*x+y*y;
      }
      explained += (sx*sx+sy*sy)/n;
    }
    const deviation = Math.sqrt(Math.max(0,1-explained/reach));
    const complete = roles.length === rows.length;
    const shape = complete && deviation <= .15 && vectors[1].every(([x,y]) => Math.hypot(x,y) >= 3*hub.p.radius);
    return { n, mirror, roles, shared, deviation, shape, matching: complete && roles.every(Boolean) };
  }

  const candidates = [];
  function counts() {
    return { bodies:0, linked:0, repeatedRow:0, repeatedThorns:0, sharedRow:0, sharedThorns:0,
      matching:0, shape:0, matchingShape:0, byArms:{} };
  }
  function sample(stats, result) {
    stats.bodies++;
    if (!result) return;
    stats.linked++;
    if (result.roles.some(Boolean)) stats.repeatedRow++;
    if (result.roles.includes('Thorn')) stats.repeatedThorns++;
    if (result.shared.length) stats.sharedRow++;
    if (result.shared.includes('Thorn')) stats.sharedThorns++;
    if (result.matching) stats.matching++;
    if (result.shape) stats.shape++;
    if (result.matching && result.shape) {
      stats.matchingShape++;
      stats.byArms[result.n] = 1 + (stats.byArms[result.n] ?? 0);
    }
  }
  const group = () => ({ plan: counts(), living: counts() });
  const census = { all: group(), starters: group(), descendants: group() };
  for (const body of w.population) {
    const plan = measure(body,false), live = measure(body,true);
    for (const g of [census.all,body.generation > 0 ? census.descendants : census.starters]) {
      sample(g.plan,plan);
      sample(g.living,live);
    }
    if (live) {
      const score = 6*live.shape + 4*live.matching + 2*live.roles.includes('Thorn') +
        Number(body.generation > 0) - live.deviation;
      candidates.push({body, live, score});
    }
  }
  const report = { tick, from, elapsedMs, births:w.births, deaths:w.deaths, changes, census };
  if (!plate || !candidates.length) return { report };
  candidates.sort((a,b) => b.score-a.score);
  const picks = [];
  for (const n of [2,4,6,8,3,5,7]) {
    const row = candidates.find(c => c.live.n === n);
    if (row) picks.push(row);
  }
  // Include a bilateral example alongside the rotational two-arm form.
  const other = candidates.find(c => c.live.n === 2 && c.live.mirror !== picks[0].live.mirror);
  if (other) picks.push(other);
  for (const row of candidates) if (picks.length < 8 && !picks.includes(row)) picks.push(row);
  if (birthPair) {
    if (!eventAtTick) throw Error('No shared row changed at tick ' + tick);
    const pair = [eventAtTick.parent,eventAtTick.child].map(id => candidates.find(c => c.body.id === id));
    if (pair.some(c => !c)) throw Error('A member of this pair lacks two complete arm bases');
    picks.splice(0,picks.length,...pair);
    report.pair = eventAtTick;
  }
  report.examples = picks.map(({body,live}) => ({id:body.id,generation:body.generation,...live}));

  const { makeRenderer } = await import('./observatory/renderer.mjs');
  const canvas = document.createElement('canvas'), pose = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 152 + 324*Math.ceil(picks.length/2);
  pose.width = 368;
  pose.height = 256;
  const ctx = canvas.getContext('2d'), renderer = makeRenderer(pose);
  const ink = '#f2f8ff', mint = '#72eacd', dim = '#abc3d5';
  function text(s,x,y,font='500 18px system-ui',color=dim) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(s,x,y);
  }
  ctx.fillStyle = '#07111e';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  const title = birthPair ? eventAtTick.oldRole + ' → ' + eventAtTick.newRole +
    ' on ' + eventAtTick.copies + ' arms' : 'Arm patterns in Tidelands';
  text(title,36,54,'650 37px system-ui',ink);
  text('Rules '+w.rules+'    /    '+w.scale+'×    /    Seed '+w.seed+'    /    Tick '+tick.toLocaleString('en-US'),850,51,'500 22px system-ui',mint);
  const caption = birthPair ? 'The rings mark the same inherited sites in parent and offspring. Each live body is shown beside its plan.'
    : 'Selected examples     •     Inherited plan on the left, live body on the right     •     Each view fitted separately';
  text(caption,37,98,'500 21px system-ui');
  // Isolate each animal for the Natural renderer. The mesh, tissue state,
  // spring lengths and surrounding water are read directly from this tick.
  const isolated = Object.create(w);
  Object.assign(isolated,{population:[],rocks:[],ripples:[],drift:{motes:[],particles:[]}});
  picks.forEach(({body, live}, i) => {
    const x = 32 + i%2*700, y = 126 + Math.floor(i/2)*324;
    const plan = body.blueprintPoints, box = body.getBoundingBox();
    const extent = Math.max(...plan.map(p => Math.hypot(p.relX,p.relY)+p.radius));
    const scale = 114/extent, xy = p => [x+146+p.relX*scale,y+178+p.relY*scale];
    ctx.fillStyle='#0f2032';
    ctx.fillRect(x,y,676,304);
    const label = birthPair ? (i ? 'Offspring' : 'Parent') : live.mirror ? 'Mirror pair' : live.n+' arms';
    const id = label+'   /   #'+body.id+'   ·   Gen '+body.generation;
    text(id,x+18,y+32,'600 19px system-ui',ink);
    const space = 613 - ctx.measureText(id).width;
    const names = live.roles.filter(Boolean);
    const roles = names.length ? 'On each arm    ' + names.join('  ·  ') : 'No row matches across all arms';
    ctx.textAlign='right';
    ctx.fillStyle = live.matching ? mint : dim;
    ctx.font = '500 17px system-ui';
    ctx.fillText(roles,x+655,y+32,space);
    ctx.textAlign='left';
    ctx.lineWidth=3;
    ctx.strokeStyle='#819cb3';
    for (const s of body.blueprintSprings) {
      ctx.beginPath();
      ctx.moveTo(...xy(plan[s.p1Index]));
      ctx.lineTo(...xy(plan[s.p2Index]));
      ctx.stroke();
    }
    for (const p of plan) {
      const [u,v] = xy(p);
      ctx.beginPath();
      if (birthPair && p.organRepeat && (Math.abs(p.frameSite) & 15) === eventAtTick.row &&
          picks[1-i].body.blueprintPoints.some(q => q.organRepeat && q.frameSite === p.frameSite && q.policyLocus === p.policyLocus)) {
        ctx.arc(u,v,p.radius*scale+4,0,2*Math.PI);
        ctx.strokeStyle=mint;
        ctx.stroke();
        ctx.beginPath();
      }
      ctx.arc(u,v,p.radius*scale,0,2*Math.PI);
      ctx.fillStyle = pointColor(p);
      ctx.fill();
      ctx.strokeStyle = '#07111e';
      ctx.stroke();
    }
    isolated.population[0] = body;
    renderer.draw(isolated, {x:(box.minX+box.maxX)/2,y:(box.minY+box.maxY)/2,
      w:pose.width,h:pose.height,z:Math.min(338/(box.width+12),230/(box.height+12))},0);
    ctx.drawImage(pose,x+308,y+48);
  });
  return { report, png:canvas.toDataURL().split(',')[1] };
}

const { values } = parseArgs({ options: {
  ...Object.fromEntries(['seed','out','scale','rules','ticks'].map(k => [k,{type:'string'}])),
  'no-plate':{type:'boolean'}, 'birth-pair':{type:'boolean'},
} });
const ticks = (values.ticks ?? '0').split(',').map(Number);
const rules = Number(values.rules ?? CURRENT_RULES), scale = Number(values.scale ?? 4), seed = Number(values.seed ?? 1321);
if (!values.out || !browserScales('tidelands').includes(scale) || !Number.isSafeInteger(seed) ||
    ticks.some((t,i) => !Number.isSafeInteger(t) || t < 0 || i && t <= ticks[i-1])) throw Error('Specify --out DIR and ascending --ticks 0,1200');
await mkdir(values.out,{recursive:true});
const options = { seed, scale, rules, controller:'adaptive', habitat:'tidelands' };
const world = await startChrome(options,{intervene:study});
const samples = [];
try {
  for (const tick of ticks) {
    const { report,png } = await world.intervene({tick, setup:!samples.length, plate:!values['no-plate'], birthPair:values['birth-pair']});
    samples.push(report);
    if (png) await writeFile(join(values.out,'arms-'+tick+'.png'),Buffer.from(png,'base64'));
    await writeFile(join(values.out,'metrics.json'),JSON.stringify({...options,samples},null,2)+'\n');
    console.log(tick,report.census.all);
  }
} finally { await world.dispose(); }
