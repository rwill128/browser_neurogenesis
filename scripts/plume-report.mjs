// Build a self-contained comparison from captured maps and counts.
// Usage: node scripts/plume-report.mjs trials.json replay.html
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const measures = [
  ['focal', 'Group alive', 'Living members of the tracked group, including descendants.'],
  ['born', 'Births', 'Cumulative births in the group since the two runs split.'],
  ['producersAlive', 'Producers alive', 'Surviving original green producers, even if they lost their emitter tissue later.'],
  ['children', 'Producers’ children', 'Births since the split with at least one parent that released green dye before the split and was alive at the split. Each child counts once.'],
  ['childrenAlive', 'Children alive', 'Surviving direct children of the original producers, including those from pollen or seeds.'],
  ['original', 'Originals alive', 'Members of the starting group that are still alive.'],
  ['local', 'Others nearby', 'Living organisms outside the group in the boxed area on each map.'],
  ['other', 'Others worldwide', 'All living organisms outside the group, including those nearby.'],
  ['green', 'Green water', 'Share of the map above the green dye threshold. The difference is in percentage points.'],
  ['localGreen', 'Green nearby', 'Share of the boxed area above the green dye threshold. The difference is in percentage points.'],
];
const labels = {
  normal: ['Normal emission', 'Emitters release their usual dye into the water.'],
  blocked: ['Dye blocked', 'Selected emitters still pay for the dye. Their new emissions never reach the water.'],
  free: ['Dye and cost removed', 'Selected emitters stop releasing dye and paying its energy cost. Their tissue stays in place.'],
  blue: ['Green and blue swapped', 'Selected emitters swap green and blue at the same cost. The red component stays the same.'],
};

// Strip the pedigree, raw counters and experiment settings from the
// recording. Include producer and local measurements when supplied.
function recording({ title, summary, trials }) {
  assert.equal(typeof title, 'string');
  assert.equal(typeof summary, 'string');
  assert.ok(Array.isArray(trials) && trials.length, 'Supply a trial with recorded maps');
  return { title, summary, trials: trials.map(({ label, note, arms }) => {
    assert.equal(typeof label, 'string');
    assert.equal(typeof note, 'string');
    const normal = arms.find(a => a.mode === 'normal')?.frames;
    assert.ok(normal?.length && arms.length >= 2, 'A normal run and comparison are required');
    assert.equal(new Set(arms.map(a => a.mode)).size, arms.length, 'Duplicate run');
    const keys = measures.map(([key]) => key).filter(key =>
      key === 'children' ? normal[0].sources?.born !== undefined : !['localGreen', 'producersAlive', 'childrenAlive'].includes(key) || normal[0][key] !== undefined);
    const runs = arms.map(({ mode, frames }) => {
      assert.ok(Object.hasOwn(labels, mode), 'Unknown comparison');
      assert.equal(frames.length, normal.length, 'Missing comparison samples');
      const samples = frames.map((f, i) => {
        assert.ok(Number.isSafeInteger(f.tick) && f.tick >= 0 && (!i || f.tick > frames[i-1].tick), 'Invalid tick order');
        assert.equal(f.tick, normal[i].tick, 'Cannot compare maps from different ticks');
        const sample = { tick:f.tick, map:f.map };
        for (const key of keys) {
          const value = key === 'children' ? f.sources?.born : f[key];
          const fraction = key === 'green' || key === 'localGreen';
          assert.ok(value >= 0 && (fraction ? Number.isFinite(value) && value <= 1 : Number.isSafeInteger(value)),
            'Invalid ' + key + ' at tick ' + f.tick);
          sample[key] = value;
        }
        assert.ok(typeof f.map === 'string' && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(f.map),
          'Use embedded PNG maps at every tick');
        return sample;
      });
      return { mode, frames:samples };
    });
    return { label, note, arms:runs };
  }) };
}

export function plumeReport(input) {
  const data = recording(input);
  // No runtime requests or data-dependent HTML. Prevent raw text from
  // closing the JSON script element, even in notes copied from elsewhere.
  const payload = JSON.stringify({ data, measures, labels }).replaceAll('<', '\\u003c');
  const js = '(' + viewer.toString() + ')()';
  const hash = createHash('sha256').update(js).digest('base64');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-${hash}'">
<title>Green dye · Neurogenesis</title>
<style>
:root{color-scheme:dark;--ink:#ecf5ff;--pale:#afc3d7;--muted:#90a9c2;--line:#293d53;--mint:#7ae5c8;--gold:#ffcb79;--panel:#0c1a29}
*{box-sizing:border-box}
body{margin:0;background:#07111d;color:var(--ink);font:15px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{width:min(1300px,94%);margin:clamp(16px,3.7vh,46px) auto}
h1,h2,p,figure{margin:0}
h1{font-size:clamp(26px,3.2vw,40px);letter-spacing:-.04em;line-height:1.13;margin:18px 0 9px;text-wrap:balance}
h2{font-size:16px;letter-spacing:-.02em;font-weight:580}
p{color:var(--pale);max-width:95ch}
header,.brand,.bar,.legend,.pair figcaption,.playback,.stats h2,.legend span,.pick{display:flex;gap:10px;align-items:center}
header,.bar,.pair figcaption,.stats h2{justify-content:space-between}
header,.bar,.legend,.pick{flex-wrap:wrap}
header{border-bottom:1px solid var(--line);padding-bottom:13px}
.brand{font-weight:650;letter-spacing:-.02em;font-size:16px}
.brand svg{width:26px;height:26px;color:var(--mint)}
.brand small{font:11px ui-monospace,monospace;letter-spacing:.12em;color:var(--mint);text-transform:uppercase}
.brand small::before{content:"/";margin-right:10px;color:#467080}
.pick{font-size:13px;color:var(--pale);max-width:100%}
select,button{background:#102336;color:var(--ink);font:inherit;border:1px solid #344b61;border-radius:8px;padding:7px 10px;cursor:pointer;max-width:100%}
button:disabled{opacity:.38;cursor:default}
button:hover:enabled,select:hover{border-color:var(--mint)}
:focus-visible{outline:2px solid var(--mint);outline-offset:3px}
.bar{margin:22px 0 12px}
.bar p{font-size:14px;flex:1;max-width:none;min-width:min(420px,100%)}
#arm{color:var(--gold);font-size:14px;font-weight:550}
.layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(335px,30%);gap:18px}
.maps,figure,.stats{min-width:0}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
figure,.stats{border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden}
.pair figcaption{flex-wrap:wrap;gap:4px;padding:11px 14px}
figcaption strong{font-weight:600}
figcaption span,output,.time,td{font:13px/1.5 ui-monospace,monospace}
.a{color:var(--mint)}.b{color:var(--gold)}
img{display:block;aspect-ratio:15/11;width:100%;background:#030812}
.map{position:relative}
.nearby .map::after{content:"";position:absolute;inset:25% calc(100% / 3);border:1px dashed #fff;box-shadow:0 0 0 1px #04101f88,0 0 0 100vmax #02081261}
.nearby .map{overflow:hidden}
.legend{justify-content:center;margin:11px 0 15px;color:var(--pale);font-size:13px;gap:8px 17px}
.legend span{gap:6px}
.legend span::before{content:"";height:8px;width:8px;background:#fff;border-radius:50%}
.legend span+span::before{background:#639fff}
.playback{padding-top:13px;border-top:1px solid var(--line)}
.playback button{line-height:1;padding:9px 11px;font-size:14px;height:35px}
#play{background:var(--mint);color:#081b21;min-width:80px;font-weight:650;border:none}
#play:hover:enabled{background:#a9f5de}
input[type=range]{flex:1;min-width:50px;cursor:pointer;accent-color:var(--mint)}
output{text-align:right;min-width:97px;color:var(--ink)}
.stats{padding:13px 16px;align-self:start}
.stats h2 span{font:12px/1.4 ui-monospace,monospace;color:var(--pale)}
table{width:100%;margin:7px 0 14px;border-collapse:collapse;font-size:13px}
th,td{padding:6px 2px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
th{font-weight:480;color:var(--pale)}
th:first-child{text-align:left}
thead th{font-size:12px}
th button{padding:0;border:none;background:transparent;color:inherit;text-align:left;font-size:13px}
tbody tr{cursor:pointer}
tbody tr:hover{background:#142538}
th button:hover,th button[aria-pressed=true]{color:var(--ink);text-decoration:underline;text-underline-offset:4px;text-decoration-color:var(--mint)}
td{font-size:12px}
.stats p{font-size:13px;line-height:1.45;margin-top:5px}
.stats .hint{color:var(--muted);font-size:12px}
#graph{width:100%;height:auto;display:block;margin:4px 0}
#graph text{font:11px ui-monospace,monospace;fill:var(--muted)}
#note{margin-top:14px;font-size:14px}
[hidden]{display:none!important}
@media(max-width:1080px){
  .layout{grid-template-columns:1fr}
  .stats{display:grid;grid-template-columns:1fr 1fr;gap:18px}
  table{margin-bottom:0}
}
@media(max-width:750px){
  .stats{display:block}
  table{margin-bottom:14px}
  main{width:93%}
  .pair{gap:7px}
  .pair figcaption{padding:8px;align-items:start;min-height:74px;flex-direction:column;font-size:13px}
  figcaption span{font-size:12px}
  .playback{gap:6px;flex-wrap:wrap}
  .playback input{order:5;flex-basis:100%;height:22px}
  output{margin-left:auto}
  .legend{font-size:12px;gap:5px 10px}
  .stats{padding:12px}
  td,th button,thead th{font-size:11px}
  #note{font-size:13px}
}
</style>
</head>
<body>
<main>
<header>
  <div class="brand"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
    <path d="M14 2C11 7 4.5 13 4.5 18a9.5 9.5 0 0 0 19 0C23.5 13 17 7 14 2Z"/>
    <path d="M9 17q0 5 5 5" stroke-linecap="round"/></svg>Neurogenesis <small>Paired replay</small></div>
  <label class="pick">Trial <select id="trial"></select></label>
</header>
<h1 id="title"></h1>
<p id="summary"></p>
<div class="bar">
  <label class="pick">Compare with <select id="arm"></select></label>
  <p id="description"></p>
</div>
<div class="layout">
  <section class="maps" aria-label="Water and organisms">
    <div class="pair">
      <figure><figcaption class="a"><strong>Normal emission</strong><span id="countA"></span></figcaption><div class="map"><img id="mapA" alt="Dye and organisms with normal emission"></div></figure>
      <figure><figcaption class="b"><strong id="nameB"></strong><span id="countB"></span></figcaption><div class="map"><img id="mapB" alt=""></div></figure>
    </div>
    <div class="legend"><span>Tracked group</span><span>Other organisms</span>Background shows dye in water</div>
    <div class="playback">
      <button id="play">Replay</button>
      <button id="prev" aria-label="Previous sample">←</button>
      <button id="next" aria-label="Next sample">→</button>
      <input type="range" id="seek" aria-label="Replay sample" min="0" step="1">
      <output for="seek" id="tick"></output>
    </div>
    <p id="note"></p>
  </section>
  <section class="stats" aria-label="Comparison">
    <div>
      <h2>At this tick <span id="elapsed"></span></h2>
      <table><thead><tr><th scope="col">Measure</th><th scope="col" class="a">Normal</th><th scope="col" class="b">Test</th><th scope="col" title="Test minus normal">Change</th></tr></thead>
      <tbody id="readings"></tbody></table>
      <p class="hint">Change is test minus normal. Choose a row to plot it.</p>
    </div>
    <div>
      <h2 id="metric"></h2>
      <svg id="graph" viewBox="0 0 340 137" role="img"></svg>
      <p id="meaning"></p>
    </div>
  </section>
</div>
<noscript>Enable JavaScript to compare the two recordings.</noscript>
</main>
<script id="recording" type="application/json">${payload}</script>
<script>${js}</script></body></html>\n`;
}

function viewer() {
  'use strict';
  const el = id => document.getElementById(id);
  const { data, measures, labels } = JSON.parse(el('recording').textContent);
  const trial = el('trial'), arm = el('arm'), seek = el('seek');
  const number = x => x.toLocaleString('en-US');
  const percent = x => (100*x).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const fraction = key => key === 'green' || key === 'localGreen';
  const format = (key, x) => fraction(key) ? percent(x) + '%' : number(x);
  function change(key, x) {
    const value = fraction(key) ? percent(Math.abs(x)) : number(Math.abs(x));
    return (value === '0' ? '' : x < 0 ? '−' : '+') + value + (fraction(key) ? ' pp' : '');
  }
  const graph = el('graph');
  function svg(type, attrs, text) {
    const node = document.createElementNS(graph.namespaceURI, type);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    graph.append(node);
    return node;
  }
  let a, b, index, timer, metric = measures[0], cursor, dots;
  function plot() {
    const [key,label,meaning] = metric;
    el('mapA').closest('.pair').classList.toggle('nearby',key === 'local' || key === 'localGreen');
    el('metric').textContent = label;
    el('meaning').textContent = meaning;
    graph.setAttribute('aria-label', label + ' over time, normal in mint and test in gold');
    graph.replaceChildren();
    const start = a[0].tick, end = a.at(-1).tick;
    const high = [...a,...b].reduce((m,f) => Math.max(m,f[key]),0);
    const x = f => 48 + 280 * (f.tick - start) / (end - start || 1);
    const y = f => 110 - 96 * f[key] / (high || 1);
    for (const pos of [14,62,110]) svg('line',{ x1:48,x2:328,y1:pos,y2:pos,stroke:'#2b4055' });
    if (high) svg('text',{ x:43,y:18,'text-anchor':'end' },format(key, high));
    svg('text',{ x:43,y:114,'text-anchor':'end' },'0');
    svg('text',{ x:48,y:131 },number(start));
    if (end > start) svg('text',{ x:328,y:131,'text-anchor':'end' },number(end));
    cursor = svg('line',{ y1:8, y2:115,stroke:'#b7d1e7',opacity:.55 });
    dots = [a,b].map((series,i) => {
      const color = i ? '#ffcb79' : '#7ae5c8';
      svg('polyline',{ points:series.map(f => x(f)+','+y(f)).join(' '),fill:'none',stroke:color,
        'stroke-width':2,'stroke-linejoin':'round','stroke-dasharray':i ? '5 3' : 'none' });
      const circle = svg('circle',{r:i ? 3 : 4.5, fill:color, stroke:'#0c1a29','stroke-width':1});
      return () => {
        const f = series[index];
        circle.setAttribute('cx',x(f));
        circle.setAttribute('cy',y(f));
        cursor.setAttribute('x1',x(f));
        cursor.setAttribute('x2',x(f));
      };
    });
    for (const row of rows) row.button.setAttribute('aria-pressed',row.measure === metric);
    dots.forEach(move => move());
  }
  function makeRow(measure) {
    const row = el('readings').insertRow();
    const th = document.createElement('th'), button = document.createElement('button');
    button.textContent = measure[1];
    button.title = measure[2];
    th.scope = 'row';
    th.append(button);
    row.append(th);
    row.onclick = () => { metric = measure; plot(); };
    const left = row.insertCell(), right = row.insertCell(), delta = row.insertCell();
    left.className = 'a';
    right.className = 'b';
    return { button, measure, left, right, delta };
  }
  let rows;

  function show(n) {
    index = n;
    const t = a[n].tick, last = n === a.length-1;
    seek.value = n;
    el('tick').textContent = 'Tick ' + number(t);
    seek.setAttribute('aria-valuetext',el('tick').textContent);
    el('elapsed').textContent = '+' + number(t - a[0].tick) + ' ticks';
    el('prev').disabled = !n;
    el('next').disabled = last;
    el('play').textContent = timer ? 'Pause' : last ? 'Replay' : 'Play';
    el('mapA').src = a[n].map;
    el('mapB').src = b[n].map;
    el('countA').textContent = number(a[n].focal) + ' in group';
    el('countB').textContent = number(b[n].focal) + ' in group';
    for (const { measure:[key], left, right, delta } of rows) {
      left.textContent = format(key,a[n][key]);
      right.textContent = format(key,b[n][key]);
      delta.textContent = change(key,b[n][key]-a[n][key]);
    }
    dots.forEach(move => move());
  }
  function pause() {
    clearInterval(timer);
    timer = null;
  }
  function choose(reset) {
    pause();
    const { arms, note } = data.trials[trial.selectedIndex];
    if (reset) {
      const mode = arm.value || 'blocked';
      arm.replaceChildren();
      for (const {mode} of arms) if (mode !== 'normal') arm.add(new Option(labels[mode][0],mode));
      if (mode && arms.some(s => s.mode === mode)) arm.value = mode;
    }
    a = arms.find(s => s.mode === 'normal').frames;
    b = arms.find(s => s.mode === arm.value).frames;
    if (reset) {
      el('readings').replaceChildren();
      rows = measures.filter(([key]) => Object.hasOwn(a[0],key)).map(makeRow);
      if (!Object.hasOwn(a[0],metric[0])) metric = measures[0];
    }
    index = reset ? a.length-1 : index;
    seek.max = a.length-1;
    seek.disabled = el('play').disabled = a.length === 1;
    el('note').textContent = note;
    el('description').textContent = labels[arm.value][1];
    el('nameB').textContent = labels[arm.value][0];
    el('mapB').alt = 'Dye and organisms · ' + labels[arm.value][0];
    plot();
    show(index);
  }
  trial.onchange = () => choose(true);
  arm.onchange = () => choose(false);
  seek.oninput = () => { pause(); show(seek.valueAsNumber); };
  el('prev').onclick = () => { pause(); show(index-1); };
  el('next').onclick = () => { pause(); show(index+1); };
  el('play').onclick = () => {
    if (timer) pause();
    else {
      timer = setInterval(() => {
        if (index+1 === a.length-1) pause();
        show(index+1);
      }, Math.max(220, Math.min(900, 8500 / a.length)));
      if (index === a.length-1) index = 0;
    }
    show(index);
  };
  el('title').textContent = data.title;
  document.title = data.title + ' · Neurogenesis';
  el('summary').textContent = data.summary;
  for (const t of data.trials) trial.add(new Option(t.label));
  choose(true);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw Error('Usage: node scripts/plume-report.mjs trials.json replay.html');
  await writeFile(output, plumeReport(JSON.parse(await readFile(input, 'utf8'))));
}
