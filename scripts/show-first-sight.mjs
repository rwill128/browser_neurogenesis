// One matched first-sighting study on stdin, one self-contained HTML replay on stdout.
// No world state, optimizer, or external assets are needed to open the result.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { nearestImage, wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { dimensions } from '../sim-server/public/observatory/dimensions.mjs';

const arms = ['organic', 'hidden', 'late', 'lateHidden', 'early', 'earlyHidden'];
const visualArms = ['adult', 'adultHidden', 'received', 'receivedHidden'];
const nat = n => Number.isSafeInteger(n) && n >= 0;
const disk = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && p[2] > 0;
const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) < 1e-8;

function prepare(data) {
  const { seed, id, scale, rules, width, height, earlyTick, sight } = data;
  const { tick, eye, signal, light, depth, gap, kind } = sight;
  const size = dimensions(scale, rules);
  assert.ok(nat(id) && Number.isSafeInteger(seed) && rules >= 122 && width === size.width && height === size.height &&
    nat(tick) && nat(eye) && eye > 0 && [signal, light, depth, gap].every(Number.isFinite) &&
    ['plankton','detritus'].includes(kind) && (earlyTick == null || (nat(earlyTick) && earlyTick < tick)),
    'Expected a first sighting with valid world and policy timing');
  const base = data.arms.organic, steps = base.steps, end = tick + steps - 1;
  assert.ok(nat(steps) && steps > 0 && nat(end), 'Invalid observation window');
  const layouts = new Map();
  const event = t => nat(t) && t >= tick && t <= end;
  const separation = ([x,y,r], p) => Math.hypot(wrapDelta(x-p[0],width), wrapDelta(y-p[1],height)) - r - p[2];
  function track(name) {
    const row = data.arms[name];
    assert.ok(row && row.start === tick && row.end === end && row.steps === steps && row.id === id &&
      row.width === width && row.height === height && row.frames?.length === steps + 1 &&
      (row.death === null || event(row.death)) && (row.lostAt === null || event(row.lostAt)),
      'Mismatched or incomplete trial ' + name);
    if (data.visualReceipt) {
      const p = row.policy;
      assert.ok(p?.tick === tick && p.received === name.startsWith('received') &&
        nat(p.changed) && nat(p.coefficients) && p.changed <= p.coefficients &&
        nat(p.receivedNonzero) && p.receivedNonzero <= p.coefficients &&
        near(row.loose,row.frames.at(-1).loose) && row.loose >= row.amount-1e-8,
        'Wrong visual history or energy record for ' + name);
      for (const k of ['changed','coefficients','receivedNonzero','temporalUpdates'])
        assert.equal(p[k], data.arms.adult.policy[k], 'Different visual history at first sight');
    } else if (row.policy) {
      const p = row.policy;
      assert.ok(p.tick === tick && p.freeze === !['organic','hidden'].includes(name) &&
        p.earlier === name.startsWith('early') && (earlyTick == null || p.from === earlyTick),
        'Policy does not match trial ' + name);
    }
    if (row.samples !== undefined) assert.ok(nat(row.samples) && row.samples > 0 &&
      row.blanked === (/hidden$/i.test(name) ? row.samples : 0), 'Wrong sensory intervention');
    const open = row.frames[0];
    assert.deepEqual(open, base.frames[0], 'Different pre-choice poses');
    assert.ok(open.cells[eye-1]?.[0] === NodeType.EYE && near(open.gap, gap), 'Wrong opening eye or mouth gap');
    let paid = 0, caught = null, closest = null, cx, cy;
    const frames = row.frames.map((f, i) => {
      const {cells, links, food, reserve, meal, cell} = f;
      const alive = !i || row.death === null || f.tick < row.death;
      const present = !i || row.lostAt === null || f.tick < row.lostAt;
      assert.ok(f.step === i && f.tick === tick + Math.max(0, i-1) && Number.isFinite(meal) && meal >= 0 &&
        (!meal || (i && !alreadyGone(row, f.tick))) && (alive ? Number.isFinite(reserve) : reserve === null),
        'Missing frame or invalid payment');
      assert.ok((present ? disk(food) : food === null) && !!cells.length === alive &&
        cells.every(([type,...p]) => nat(type) && disk(p)) &&
        links.every(e => e.length === 2 && e.every(k => nat(k) && k < cells.length)),
        'Invalid geometry or reappearing subject');
      if (meal) { caught ??= f.tick; paid += meal; }
      if (cell !== null) {
        const m = cells[cell-1];
        assert.ok(nat(cell) && m?.[0] === NodeType.EATER && food && near(f.gap,separation(m.slice(1),food)),
          'Invalid mouth measurement');
        if (i && caught === null && (closest === null || f.gap < closest.gap)) closest = { step:i, gap:f.gap };
      } else assert.equal(f.gap, null, 'Gap with no mouth');
      // Translate the mesh as a whole across a seam. Project the particle into
      // the measured mouth's image. A lost particle never gets a substitute.
      const mesh = JSON.stringify([cells.map(([type,,,r]) => [type,r]),links]);
      if (!layouts.has(mesh)) layouts.set(mesh, layouts.size);
      let dx = 0, dy = 0;
      if (alive) {
        const [,x,y] = cells[0];
        cx = nearestImage(x,cx ?? x,width); cy = nearestImage(y,cy ?? y,height);
        dx = cx-x; dy = cy-y;
      }
      const points = cells.map(([,x,y]) => [x+dx,y+dy]);
      const [x,y] = points[cell-1] ?? [cx,cy];
      const target = food && [nearestImage(food[0],x,width), nearestImage(food[1],y,height), food[2]];
      return { mesh:layouts.get(mesh), points, food:target, gap:f.gap, paid };
    });
    const p = row.firstPayment;
    assert.ok(caught === row.caught && near(paid,row.amount) &&
      (caught === null ? p === null : p?.tick === caught && nat(p.cell) && p.cell > 0 &&
        Number.isFinite(p.amount) && p.amount > 0 && p.amount <= paid && disk(p.mouth) && disk(p.food) &&
        near(p.gap,separation(p.mouth,p.food))), 'Inconsistent receipt');
    const { remappedAt, replacedAt } = row.policy ?? {};
    assert.ok([remappedAt,replacedAt].every(t => t == null || event(t)), 'Invalid policy event');
    // Feeding positions can precede movement or loss of the receiving cell.
    // Place the flash at the actual transfer in the same periodic image.
    const ref=p && (frames[p.tick-tick+1].points[0] ?? frames[p.tick-tick].points[0]);
    const site=p && [nearestImage(p.mouth[0],ref[0],width),nearestImage(p.mouth[1],ref[1],height),p.mouth[2]];
    return { frames, closest, paid, remappedAt, replacedAt, death:row.death, lostAt:row.lostAt,
      ...(data.visualReceipt && {other:Math.max(0,row.loose-paid)}),
      bite:p && { tick:p.tick, cell:p.cell, gap:p.gap, amount:p.amount, site } };
  }
  return { seed, rules, scale, id, earlyTick, tick, eye, signal, light, depth, gap, kind, steps,
    ...(data.visualReceipt && {visualReceipt:true}),
    tracks:(data.visualReceipt?visualArms:arms).map(track), meshes:Array.from(layouts.keys(), s => JSON.parse(s)) };
}

// A last partial bite can coincide with the removal of either participant.
function alreadyGone(row, tick) {
  return (row.death !== null && tick > row.death) || (row.lostAt !== null && tick > row.lostAt);
}

// This function runs entirely in the generated file. One step slider covers
// the opening sensor sample and the end of that very same tick separately.
function player() {
  const el = id => document.getElementById(id);
  const original = JSON.parse(el('study').textContent);
  const { tick, steps, earlyTick, eye, visualReceipt } = original;
  let { tracks, meshes } = original;
  const int = n => n.toLocaleString('en-US');
  const num = n => n && Math.abs(n) < .1 ? n.toPrecision(3) : n.toFixed(2);
  const position = t => t - tick + 1;
  const tabs = [...document.querySelectorAll('.tabs button')];
  let cards, step = 0, timer, selected;
  const palette = ['#fc806e','#ffd16d','#acd481','#bda5ee','#f49cc8','#78bcb4','#8bd3ff','#8faffb','#ffbb91','#d3c7f3'];
  const grain = '#ffcf60';

  function camera() {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    const add = (x,y,s) => { l=Math.min(l,x-s); t=Math.min(t,y-s); r=Math.max(r,x+s); b=Math.max(b,y+s); };
    for (const {track} of cards) {
      const f = track.frames[step], [cells] = meshes[f.mesh];
      f.points.forEach(([x,y],i) => add(x,y,cells[i][1]));
      if (f.food) add(...f.food);
    }
    if (r < l) return [0,0,1];
    const c = cards[0].canvas;
    // A page being restored or hidden can briefly have no layout box.
    // Never project the margins as a negative world-to-screen scale.
    if (c.clientWidth <= 30 || c.clientHeight <= 34) return null;
    return [(l+r)/2, (t+b)/2, Math.min((c.clientWidth-30)/Math.max(r-l,12), (c.clientHeight-34)/Math.max(b-t,12))];
  }

  function draw({canvas,track}, [cx,cy,s]) {
    const w=canvas.clientWidth, h=canvas.clientHeight, d=Math.min(devicePixelRatio, 3);
    const W=Math.round(w*d), H=Math.round(h*d);
    if (canvas.width !== W || canvas.height !== H) { canvas.width=W; canvas.height=H; }
    const g = canvas.getContext('2d'), f=track.frames[step], [cells,links]=meshes[f.mesh];
    g.setTransform(W/w,0,0,H/h,0,0);
    const xy = ([x,y]) => [w/2+(x-cx)*s,h/2+(y-cy)*s];
    function line([x,y],[a,b],color,width) {
      g.beginPath(); g.moveTo(x,y); g.lineTo(a,b); g.strokeStyle=color; g.lineWidth=width; g.stroke();
    }
    function circle(x,y,r,fill) {
      g.beginPath(); g.arc(x,y,r,0,2*Math.PI); g.fillStyle=fill; g.fill();
    }
    function disk(p,r,role) {
      const [x,y]=xy(p), color=role == null ? grain : palette[role] ?? '#dae3eb';
      const glow = role == null ? Math.max(7,r*2.5) : r*1.75;
      const halo=g.createRadialGradient(x,y,0,x,y,glow);
      halo.addColorStop(0,color+'9a'); halo.addColorStop(1,color+'00');
      circle(x,y,glow,halo);
      const fill=g.createRadialGradient(x-r*.24,y-r*.28,0,x,y,r);
      fill.addColorStop(0,'#f4fff2'); fill.addColorStop(.48,color); fill.addColorStop(.92,color+'c0'); fill.addColorStop(1,color);
      circle(x,y,r,fill);
      if (role != null) {
        circle(x,y,r*(role===1 ? .68 : .51),role===1 ? '#17232b' : role===6 ? '#153954' : '#082b3c72');
        if (role===0) circle(x,y,r*.29,'#ffdfb2');
        if (role===6) circle(x-r*.15,y-r*.19,r*.17,'#e9ffff');
      }
    }
    const bg=g.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.max(w,h)*.68);
    bg.addColorStop(0,'#194658'); bg.addColorStop(1,'#071d26');
    g.fillStyle=bg; g.fillRect(0,0,w,h);
    // Grid follows world coordinates. Keep its pitch bounded in screen space.
    const grid=5*Math.pow(2,Math.round(Math.log2(6/s))),pitch=grid*s,[u,v]=xy([0,0]);
    const mod=x=>(x%pitch+pitch)%pitch;
    for(let x=mod(u);x<w;x+=pitch) line([x,0],[x,h],'#a5d7ee18',.7);
    for(let y=mod(v);y<h;y+=pitch) line([0,y],[w,y],'#a5d7ee18',.7);
    g.lineCap='round';
    if(f.food) for(let i=Math.max(1,step-17);i<=step;i++){
      const prev=track.frames[i-1].food, now=track.frames[i].food;
      if (!prev || Math.hypot(now[0]-prev[0],now[1]-prev[1])*s>w) continue;
      g.globalAlpha=.74*(1-(step-i)/18); line(xy(prev),xy(now),grain,1.5);
    }
    g.globalAlpha=1;
    for(const [a,b] of links){
      const p=xy(f.points[a]),q=xy(f.points[b]);
      line(p,q,'#558c9a',Math.max(1,s*.6)); line(p,q,'#bfdadd',Math.max(.5,s*.14));
    }
    f.points.forEach((p,i)=>disk(p,s*cells[i][1],cells[i][0]));
    if (f.food) disk(f.food,s*f.food[2]);
    const age=track.bite ? step-position(track.bite.tick) : -1;
    if(age>=0 && age<9) {
      const [x,y]=xy(track.bite.site), radius=track.bite.site[2]*s+4+age*.9;
      g.save();
      g.globalAlpha=1-age/9;
      g.beginPath();g.arc(x,y,radius,0,2*Math.PI);
      g.lineWidth=3.5;g.strokeStyle='#142937';g.stroke();
      g.lineWidth=1.6;g.strokeStyle='#fff3c8';g.stroke();
      g.font='bold 12px system-ui';g.textAlign=x<w/2?'left':'right';
      const u=x+(x<w/2?1:-1)*(radius+4);
      g.strokeStyle='#082632';g.lineWidth=3;g.fillStyle='#fff3c8';
      g.strokeText('M'+track.bite.cell,u,y+4);g.fillText('M'+track.bite.cell,u,y+4);
      g.restore();
    }
    if (!step) {
      const [x,y]=xy(f.points[eye-1]);
      g.beginPath(); g.arc(x,y,cells[eye-1][1]*s+3,0,2*Math.PI);
      g.strokeStyle='#d8f2ff'; g.lineWidth=1.4; g.stroke();
    }
    canvas.setAttribute('aria-label',!f.points.length?'Animal absent':!f.food?'Particle absent':
      f.gap===null?'No mouth remaining':'Mouth edge gap '+num(f.gap)+' world units');
  }

  function sync() {
    el('play').textContent=timer?'Pause':step===steps?'Replay':'Play';
    el('scrub').value=step;
    el('back').disabled=!step; el('next').disabled=step===steps;
    const stamp = 'Tick '+int(tick+Math.max(0,step-1));
    el('tick').textContent=stamp;
    el('phase').textContent=step?'Step '+step+' / '+steps:'Before choice';
    el('scrub').setAttribute('aria-valuetext',stamp+', '+el('phase').textContent);
    const cam=camera();
    for(const card of cards) {
      const {track,gap,energy,cursor}=card, f=track.frames[step];
      if (cam && card.canvas.clientWidth && card.canvas.clientHeight) draw(card,cam);
      gap.textContent=!f.points.length?'Animal died':!f.food?'Particle gone':f.gap===null?'No mouth':
        (f.gap<0?'Overlap ':'Gap ')+num(Math.abs(f.gap));
      energy.textContent='Taken '+num(f.paid);
      cursor.style.left=100*step/steps+'%';
    }
  }
  function seek(n) {
    clearInterval(timer); timer=null; step=Math.min(steps,Math.max(0,n)); sync();
  }
  function toggle() {
    if(timer) return seek(step);
    if(step===steps) step=0;
    timer=setInterval(()=>{ if(++step>=steps) seek(steps); else sync(); },70);
    sync();
  }

  function select(tab) {
    selected=tab;
    const fixed = visualReceipt ? tab===2 : tab===1;
    const set=visualReceipt ? (fixed?tracks:tracks.slice(2*tab,2*tab+2)) :
      fixed?tracks.slice(2):tracks.slice(0,2);
    const panel=el('panes');
    panel.replaceChildren(); panel.classList.toggle('four',fixed);
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',i===tab));
    el('context').textContent=visualReceipt ? [
      'Use the visual connections this animal had at first sight. Hide the grain from its eyes on the right.',
      'Restore the strength of each visual connection when it first developed. Keep the animal’s current memory.',
      'At sight above, as received below. The animal can see the grain on the left. The right column hides it from the eyes.',
    ][tab] : fixed?
      'Weights held at first sight (top) or restored from '+(earlyTick==null?'an earlier tick':int(tick-earlyTick)+' ticks earlier')+' (bottom). Memory keeps moving forward.':
      'The animal keeps learning in both replays. Only its view of this one particle changes.';
    // Match the vertical range of all visible distance histories, including
    // negative overlaps. A missing mouth or grain breaks the line.
    let lo=0,hi=.01;
    for(const t of set) for(const f of t.frames) if(f.gap!==null) {
      lo=Math.min(lo,f.gap); hi=Math.max(hi,f.gap);
    }
    const ordinate=n=>3+38*(hi-n)/(hi-lo);
    cards=set.map((track,index)=>{
      const node=el('card').content.firstElementChild.cloneNode(true);
      const find=k=>node.querySelector('.'+k);
      const label=visualReceipt ? ((fixed ? index<2 : tab===0)?'At sight':'As received') :
        fixed?(index<2?'At sight':'Earlier'):(index?'Hidden':'Natural');
      find('name').textContent=label;
      find('signal').textContent=index%2?'Signal hidden':'Signal intact';
      node.classList.toggle('blind',!!(index%2));
      let path='', start=true;
      track.frames.forEach(({gap},i)=>{
        if(gap!==null) path+=(start?'M':'L')+(300*i/steps).toFixed(2)+' '+ordinate(gap).toFixed(2);
        start=gap===null;
      });
      find('curve').setAttribute('d',path);
      find('zero').setAttribute('d','M0 '+ordinate(0)+'h300');
      const {bite,closest,remappedAt,replacedAt}=track, jump=find('jump');
      const where=bite?position(bite.tick):closest?.step;
      jump.hidden=where===undefined;
      jump.textContent=bite?'First meal · '+int(bite.tick):'Closest frame';
      jump.onclick=()=>seek(where);
      find('result').textContent=track.paid?'+'+num(track.paid)+' energy':'No payment';
      const notes=[];
      if(bite) notes.push('Mouth '+bite.cell+' first took '+num(bite.amount)+' at tick '+int(bite.tick)+
        (bite.gap<0?' with '+num(-bite.gap)+' units of overlap.':'.'));
      else if(closest) notes.push('Closest sampled gap '+num(closest.gap)+' at tick '+int(tick+closest.step-1)+'.');
      if(visualReceipt) notes.push('Other loose food supplied '+num(track.other)+' energy.');
      if(track.death!=null) notes.push('Death at '+int(track.death)+'.');
      if(track.lostAt!=null && !bite) notes.push('Particle gone at '+int(track.lostAt)+'.');
      if(remappedAt!=null) notes.push('Wiring remapped at '+int(remappedAt)+'.');
      if(replacedAt!=null) notes.push('Brain replaced at '+int(replacedAt)+'. The new brain learns normally.');
      find('note').textContent=notes.join(' ');
      panel.appendChild(node);
      return {track,canvas:find('scene'),cursor:find('cursor'),gap:find('gap'),energy:find('energy')};
    });
    seek(step);
  }
  tabs.forEach((b,i)=>b.onclick=()=>select(i));
  el('play').onclick=toggle; el('back').onclick=()=>seek(step-1); el('next').onclick=()=>seek(step+1);
  el('scrub').oninput=e=>seek(+e.target.value);
  el('open').onclick=()=>seek(0); el('end').onclick=()=>seek(steps);
  document.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.tagName==='INPUT')return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();seek(step+(e.key==='ArrowLeft'?-1:1))}
    if(e.code==='Space'&&e.target===document.body){e.preventDefault();toggle()}
  });
  window.addEventListener('resize',sync);
  window.addEventListener('pageshow',sync);
  select(visualReceipt && innerWidth>800 ? 2 : 0);

  // A standalone file always plays the original. Only the optional
  // additional films need decompression, once, without network access.
  async function variants() {
    const bytes=Uint8Array.from(atob(el('alternates').textContent),c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const films=[original,...await new Response(stream).json()];
    const choices=[...el('draws').querySelectorAll('button')];
    choices.forEach((button,i)=>{
      button.disabled=false;
      button.onclick=()=>{
        ({tracks,meshes}=films[i]);
        choices.forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
        select(selected);
      };
    });
  }
  if(el('alternates')) variants().catch(()=>{
    el('draws').textContent='Original sequence only. This browser could not unpack the other recordings.';
  });
}

// Each extra row is a repetition of this encounter, never another animal.
// Require the original sequence as a control and exclude it from the tally.
function repetitions(input, rows) {
  if (!rows) return '';
  assert.ok(rows.length > 1 && rows[0].motorSeed === input.seed, 'Start with the original motor sequence');
  const tests = input.visualReceipt ? visualArms : arms;
  const labels = input.visualReceipt ? ['At sight','As received'] : ['Learning','At sight','Earlier'];
  const keys = new Set(), counts = Array.from({ length:labels.length },()=>[0,0,0,0]);
  for (const r of rows) {
    assert.ok(nat(r.motorSeed) && !keys.has(r.motorSeed),'Duplicate motor sequence');
    keys.add(r.motorSeed);
    for (const k of ['seed','id','earlyTick','rules','scale','width','height','sight','visualReceipt'])
      assert.deepEqual(r[k],input[k],'Encounter changed at '+k);
    for (const [j,name] of tests.entries()) {
      const a = r.arms[name], base = input.arms[name];
      if (input.visualReceipt) {
        for (const k of ['received','changed','coefficients','receivedNonzero','temporalUpdates'])
          assert.equal(a.policy[k],base.policy[k],'Different visual condition across motor draws');
      }
      assert.ok(a.start===base.start && a.end===base.end && a.id===input.id && a.steps===base.steps &&
        a.policy.tick===base.policy.tick && a.policy.from===base.policy.from &&
        a.policy.freeze===base.policy.freeze && a.policy.earlier===base.policy.earlier &&
        a.samples>0 && a.blanked===(j%2 ? a.samples : 0) &&
        Number.isFinite(a.amount) && (a.caught===null ? a.amount===0 && !a.firstPayment :
          nat(a.caught) && a.caught>=a.start && a.caught<=a.end && a.firstPayment?.tick===a.caught && a.amount>0));
      if (r===rows[0]) {
        assert.equal(a.caught,base.caught);
        assert.equal(a.amount,base.amount);
      } else if (j%2) {
        const visible = r.arms[tests[j-1]].caught !== null, hidden = a.caught !== null;
        counts[j>>1][visible ? hidden ? 0 : 1 : hidden ? 2 : 3]++;
      }
    }
  }
  const n=rows.length-1;
  return `<section class="repeats"><h2>Same encounter, ${n} new ${n===1?'set':'sets'} of motor draws</h2>
    <p>Each mark represents one paired test. The two worlds use the same random draws for this animal’s motors.
    Only its view of this particle differs. A catch requires a positive energy transfer.</p>
    <div class="repeat-grid"><b>Weights</b><span>Both<br>caught</span><span>Visible<br>only</span><span>Hidden<br>only</span><span>Both<br>missed</span>
    ${counts.map((c,i)=>'<strong>'+labels[i]+'</strong>'+c.map((v,j)=>
      '<b class="n'+j+'">'+v+'</b>').join('')+'<div class="dots" aria-hidden="true">'+
      c.map((v,j)=>('<i class="n'+j+'"></i>').repeat(v)).join('')+'</div>').join('')}</div>
    <p>Counts exclude the original sequence. Marks are grouped by outcome within each row. All runs start with this same animal and particle.</p></section>`;
}

function drawChooser(input, rows) {
  if (!input.visualReceipt || !rows || !rows.every(r=>visualArms.every(k=>r.arms[k].frames))) return '';
  assert.equal(input.motorSeed,input.seed,'Use the original replay as the initial sequence');
  const films=rows.slice(1).map(row=>{
    const {tracks,meshes}=prepare(row);
    assert.deepEqual(row.arms.adult.frames[0],input.arms.adult.frames[0],'Different opening pose between draws');
    return {tracks,meshes};
  });
  const data=gzipSync(JSON.stringify(films),{level:9}).toString('base64');
  const controls=rows.map((row,i)=>{
    const meals=visualArms.reduce((n,k)=>n+Number(row.arms[k].caught!==null),0);
    const label=i?'Draw '+i:'Original';
    return `<button disabled aria-pressed="${i===0}" title="${label} · ${meals} of 4 caught the particle"
      aria-label="${label}, ${meals} of 4 caught the particle">${i||label}${meals?'<i></i>':''}</button>`;
  }).join('');
  return `<div id="draws" role="group" aria-label="Motor draws"><b>Motor draws</b><div>${controls}</div>
    <span>Switch the animal’s exploratory movements at the same frame. A dot marks a catch in at least one replay.</span></div>
    <script type="application/octet-stream" id="alternates">${data}</script>`;
}

export function firstSightPage(input, rows) {
  const d=prepare(input);
  const {seed,scale,rules,id,tick,eye,kind,signal,light,depth,steps,earlyTick}=d;
  const pct = n => (100*n).toFixed(1)+'%';
  const start = earlyTick == null ? '' : ' Tracking began at tick '+earlyTick.toLocaleString("en-US")+'.';
  const visual=d.visualReceipt, policy=input.arms.adult?.policy;
  const repeats=repetitions(input,rows);
  const chooser=drawChooser(input,rows);
  const tabs=visual ?
    '<button>At sight</button><button>As received</button><button>All four</button>' :
    '<button id="natural">Learning continues</button><button id="fixed">Frozen weights</button>';
  const description=visual ?
    `<p>This controller had ${policy.coefficients} weights linking recent changes in vision to its outputs.
    ${policy.receivedNonzero} began with nonzero values. By the time of the sighting, ${policy.changed} differed from their starting values.</p>
    <p>At sight uses those connections as they stood just before this choice. As received uses their strengths when they first developed, including any learning passed on by a parent. We hold only this set of connections fixed while the brain chooses actions. The rest of the brain keeps learning and the same animal starts with the same sensory history. A change of wiring ends the substitution.</p>` :
    '<p>The frozen comparison holds this brain’s policy weights at their values just before the first choice, or restores its earlier weights at that moment. The prior outcome has already settled. Memory, new sensations and the rest of the world keep evolving. An eventual replacement brain learns normally.</p>';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<title>First sight · Organism #${id} · Neurogenesis</title>
<style>
:root{--ink:#10333b;--sea:#0b2632;--mint:#76efc6;--edge:#cad7d1;--dim:#47656b;--paper:#f7f7ef;--mono:ui-monospace,Menlo,monospace;--serif:Georgia,serif}
*{box-sizing:border-box}body{background:var(--paper);color:var(--ink);margin:0;font:15px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1080px,94%);margin:auto;padding:17px 0 26px}h1,h2,p,figure{margin:0}
button,input,summary{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
button{border:0;border-radius:7px;background:#e0ebe6;padding:8px 13px;font-size:13px;font-weight:600;min-height:36px}
button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #339adc;outline-offset:2px}
button:disabled{opacity:.45;cursor:default}button:hover:enabled{filter:brightness(1.08)}
header,.row,.intro,nav,.tabs,.legend,.bar,.reading,.title,.outcome{display:flex;align-items:center;gap:12px}
header,.intro,.reading,.title,.outcome{justify-content:space-between}
header{padding-bottom:12px;border-bottom:1px solid var(--edge);font:12px var(--mono);color:var(--dim)}
header b{font:600 20px var(--serif);letter-spacing:-.6px;color:var(--ink)}
.intro{margin:20px 0;gap:22px}h1{font:normal clamp(37px,5.5vw,64px)/1 var(--serif);letter-spacing:-.05em}
h1 em{color:#147564}p{color:var(--dim);font-size:14px;line-height:1.55}
.intro p{margin-top:9px}dl{display:flex;gap:22px;margin:0;white-space:nowrap}
dt{font-size:12px;color:var(--dim)}dd{margin:2px 0 0;font:500 19px var(--mono)}
nav{margin:0 0 14px;gap:20px}.tabs{background:#dfe9e4;padding:4px;border-radius:10px;gap:0;flex-shrink:0}
.tabs button{background:none;white-space:nowrap}.tabs button[aria-pressed=true]{color:white;background:#186859}
#draws,#draws div{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
#draws{font-size:13px;padding:0 0 12px}#draws div{gap:4px}
#draws span{flex:1;min-width:220px;color:var(--dim);font-size:12px}
#draws button{min-width:32px;min-height:33px;position:relative;padding:4px 9px 7px}
#draws button[aria-pressed=true]{background:#123d45;color:white}
#draws i{position:absolute;bottom:2px;left:calc(50% - 3px);width:6px;height:6px;border-radius:50%;background:#df8318}
#context{line-height:1.4;font-size:13px}
section{background:var(--sea);border-radius:16px;padding:14px;color:#e9f7fb}
.bar{gap:10px;padding:0 1px 14px}.bar button{background:#234650}.row{gap:5px}.row button{min-width:37px;padding:7px 9px}
#play{background:var(--mint);color:#0d3131;width:75px;margin-right:3px}
#scrub{flex:1;min-width:0;accent-color:var(--mint);height:30px;touch-action:none}
.clock{min-width:108px;padding-left:5px;font:14px/1.2 var(--mono)}
#phase{display:block;font-size:11px;color:#bfd3db;margin-top:4px}
#panes{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
figure{--tone:#86f1cd;background:#10313f;border:1px solid #385563;border-radius:11px;overflow:hidden;min-width:0}
.blind{--tone:#ffc598}
.title,.reading,.outcome{padding:10px 15px;flex-wrap:wrap;gap:5px}
.name{font-size:15px;font-weight:600}.signal{color:var(--tone);font-size:13px}
canvas{display:block;width:100%;height:clamp(222px,23vw,300px)}.four canvas{height:clamp(160px,14vw,196px)}
.reading{font:12px var(--mono);color:#d1e5ec;padding-bottom:6px}
.plot{height:45px;margin:0 16px 9px;position:relative}
.plot svg{display:block;width:100%;height:100%}.plot path{fill:none;vector-effect:non-scaling-stroke}
.curve{stroke:var(--tone);stroke-width:1.7}.zero{stroke:#50717f}.cursor{position:absolute;top:0;height:100%;width:1px;background:#f3f8f8}
.outcome{border-top:1px solid #355563;padding-bottom:4px}
.jump{color:var(--tone);background:none;padding:1px 0;text-decoration:underline;text-underline-offset:3px;min-height:28px}
.result{font:500 16px var(--mono)}.note{font-size:12px;color:#bcd0d9;line-height:1.4;padding:0 15px 12px}
.legend{color:#bed1d9;font-size:12px;padding:12px 1px 0;flex-wrap:wrap;gap:6px 16px}
.legend i{display:inline-block;height:9px;width:9px;border-radius:50%;background:var(--mint);margin-right:5px}
.legend span:last-child{margin-left:auto}.explain{margin:16px 0 11px}
details{border-top:1px solid var(--edge);padding-top:11px}summary{font-size:14px;font-weight:600}details p{margin-top:10px}
@media(max-width:800px){.intro{flex-wrap:wrap;gap:12px}dd{font-size:16px}.intro{margin:16px 0}nav{flex-wrap:wrap;gap:9px}
.bar{display:grid;grid-template-columns:auto 1fr auto auto}.clock{text-align:right;min-width:0}#scrub{grid-row:2;grid-column:1/-1;margin:0;width:100%}
.legend span:last-child{margin-left:0}.title,.reading,.outcome{padding-left:9px;padding-right:9px}.note{padding-left:9px;padding-right:9px}}
@media(max-width:570px){main{width:calc(100% - 22px);padding-top:11px}header{font-size:10px;gap:6px}header b{font-size:17px}
h1{font-size:clamp(33px,8.6vw,47px)}.intro p{font-size:13px}dl{justify-content:space-between;width:100%;gap:6px}dt{font-size:11px}dd{font-size:15px}
.tabs{width:100%}.tabs button{flex:1;padding:7px;font-size:12px}section{padding:8px;border-radius:13px}
.bar{grid-template-columns:auto 1fr auto;gap:5px;padding:2px 1px 5px}
#scrub{grid-column:2;grid-row:2}#open{grid-column:1;grid-row:2}#end{grid-column:3;grid-row:2}
.row{grid-column:1/3}.clock{grid-column:3;white-space:nowrap;grid-row:1}
#open,#end{padding:5px 6px;font-size:11px}.bar button{min-height:33px}
#panes{gap:6px}.name{font-size:13px}.signal{font-size:11.5px}.title,.reading,.outcome{display:grid;gap:2px;padding:8px}
canvas{height:193px}.four canvas{height:142px}.reading{font-size:11px;padding-bottom:4px}
.plot{margin:0 9px 7px;height:32px}.result{font-size:13px}.jump{text-align:left;font-size:11.5px}.outcome{padding-bottom:3px}
.note{font-size:11.5px;padding:0 8px 9px}.legend{gap:4px 10px;font-size:11px}.explain{font-size:13px;margin:10px 0}
}
.repeats{background:transparent;color:#173c42;border-radius:0;border-top:1px solid #c6d6d1;padding:20px 0 12px;margin-top:18px}
.repeats h2{font:600 20px/1.2 Georgia,serif;margin-bottom:6px;color:#173c42}
.repeat-grid{display:grid;grid-template-columns:1.4fr repeat(4,1fr);align-items:center;gap:8px 3px;text-align:center;max-width:640px;margin:16px auto;font:500 13px var(--mono)}
.repeat-grid strong,.repeat-grid>b:first-child{text-align:left}
.repeat-grid span{font-size:12px}.repeat-grid .n0{color:#1f618a}.repeat-grid .n1{color:#00705b}
.repeat-grid .n2{color:#aa4c1a}.repeat-grid .n3{color:#65747e}
.dots{grid-column:1/-1;display:grid;grid-template-columns:repeat(${rows ? rows.length-1 : 1},minmax(0,1fr));gap:3px;margin:0 0 5px}
.dots i{height:9px;background:currentColor;border-radius:2px}.dots i.n3{opacity:.36}
@media(max-width:480px){.repeat-grid,.repeat-grid span{font-size:10px}.dots{gap:2px}}
</style></head>
<body><main>
<header><b>Neurogenesis</b><span>Seed ${seed} · ${scale}× · R${rules}</span></header>
<div class="intro"><div><h1>First sight <em>· #${id}</em></h1>
<p>Eye ${eye} detected a ${kind==='plankton'?'plankton grain':'piece of detritus'} at tick ${tick.toLocaleString('en-US')}. What did that signal change?</p></div>
<dl><div><dt>Signal</dt><dd>${pct(signal)}</dd></div><div><dt>Light at food</dt><dd>${pct(light)}</dd></div><div><dt>Eye depth</dt><dd>${pct(depth)}</dd></div></dl></div>
<nav aria-label="Choose comparison"><div class="tabs">${tabs}</div><p id="context"></p></nav>
${chooser}
<section aria-label="Synchronized replays">
  <div class="bar">
    <div class="row"><button id="play">Play</button><button id="back" aria-label="Previous step">◀</button><button id="next" aria-label="Next step">▶</button></div>
    <div class="clock"><span id="tick"></span><span id="phase"></span></div>
    <input type="range" id="scrub" min="0" max="${steps}" value="0" aria-label="Completed steps">
    <button id="open">First sight</button><button id="end">End</button>
  </div>
  <div id="panes"></div>
  <div class="legend"><span><i style="background:transparent;border:2px solid #ffd16d"></i>Mouth</span><span><i style="background:#fc806e"></i>Fang</span><span><i style="background:#8bd3ff"></i>Eye</span>
    <span><i style="background:#ffcf60"></i>Tracked particle</span><span>Shared camera and gap scale</span></div>
</section>
<template id="card"><figure>
  <div class="title"><h2 class="name"></h2><span class="signal"></span></div>
  <canvas class="scene" role="img"></canvas>
  <div class="reading"><span class="gap"></span><span class="energy"></span></div>
  <div class="plot" aria-hidden="true"><svg viewBox="0 0 300 44" preserveAspectRatio="none"><path class="zero"/><path class="curve"/></svg><i class="cursor"></i></div>
  <figcaption><div class="outcome"><strong class="result"></strong><button class="jump"></button></div><p class="note"></p></figcaption>
</figure></template>
<p class="explain">Each curve follows the gap from the nearest mouth to this particle in world units. The white line marks the current frame.
“Taken” counts energy from this particle so far. The result below each curve covers all ${steps} ticks.</p>
<details><summary>What changed in these replays?</summary>
<p>This animal had no prior recorded sighting of the particle in the observation window.${start} Its earlier lifetime is unknown.
All ${visual?'four':'six'} worlds share the same history up to this choice. In the right column the eye still detects the particle, but its visual input to #${id} is blanked whenever it is seen. Other targets remain visible.</p>
${description}
<p>Only this organism and particle are drawn. The ring marks the reporting eye before the first choice. A numbered flash marks the first mouth to take energy from this particle. Step 1 is the end of that same tick. The gold trail marks up to 18 recent particle steps.
An end-of-tick gap can differ from the gap at feeding. Only a recorded transfer counts as a meal. A partial meal can leave the particle in the water. One encounter cannot establish intent or a general advantage.</p>
</details>
${repeats}
</main>
<script type="application/json" id="study">${JSON.stringify(d).replaceAll('<','\\u003c')}</script>
<script>(${player.toString()})();</script></body></html>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length > 2 && !(process.argv.length===4 && process.argv[2]==='--repeats')) {
    console.error('node scripts/show-first-sight.mjs [--repeats draws.jsonl] < one-animal.json > replay.html\nUse a single row from first-sight.mjs --id ID --film. Repeats use the same --id with --draws N.');
    if (process.argv[2] !== '--help') process.exitCode = 1;
  } else process.stdout.write(firstSightPage(JSON.parse(readFileSync(0,'utf8')),
    process.argv[3] && readFileSync(process.argv[3],'utf8').trim().split('\n').map(s=>JSON.parse(s))));
}
