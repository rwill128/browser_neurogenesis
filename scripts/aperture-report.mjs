// Render a tracked animal's real scan and its same-pose optical control.
// Both panels use the same positions, camera, time and scale at every tick.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { angularGain } from '../sim-server/public/full-sim/js/classes/eyeAperture.mjs';

function panel(title, id) {
  return `<section><h2>${title}</h2>
    <canvas id="${id}" width="1040" height="780" aria-label="${title}"></canvas>
    <div id="${id}Rows"></div></section>`;
}

export function apertureReport({ seed, rules, scale, track }, tick) {
  assert.ok(track?.frames?.length, 'Use audit-aperture --track with an animal that sampled its eyes');
  const { id, frames } = track;
  const start = tick === undefined ? 0 : frames.findIndex(f => f.tick === tick);
  assert.ok(start >= 0, 'No eye sample at that tick');
  for (const n of [seed,rules,scale,id]) assert.ok(Number.isSafeInteger(n));
  // Compute a small polar diagram with the same function as the engine.
  // The rim is normalized to each eye's peak, independently of its radius.
  const scans = frames.map(({tick,points,links,eyes,command}) => ({
    tick,points,links,command,
    eyes: eyes.map(p => {
      const {axisX:x,axisY:y} = p;
      const peak = angularGain(x,y,x,y);
      const rim = Array.from({length:80},(_,i) => {
        const a = i*Math.PI/40;
        return +(angularGain(x,y,Math.cos(a),Math.sin(a))/peak).toFixed(4);
      });
      return {...p,rim};
    }),
  }));
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Two views of #${id} · Neurogenesis</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#ddf2f4;background:#07111d;font:15px/1.5 system-ui,sans-serif}
main{max-width:1100px;margin:auto;padding:3.5vh 22px 24px}header,nav,.row{display:flex;align-items:center;gap:12px}
header{justify-content:space-between;flex-wrap:wrap}h1,h2,p{margin:0}h1{font-size:clamp(24px,3vw,32px);letter-spacing:-.04em}
small,output,b{font:13px/1.5 ui-monospace,monospace;color:#84e4d1}p{color:#acc4d3;max-width:850px;margin:6px 0}
nav{margin:21px 0 15px}button{border:1px solid #2e4958;background:#102433;color:#deeff3;border-radius:7px;font:inherit;padding:6px 14px;cursor:pointer}
button:disabled{opacity:.35}button:hover:enabled{border-color:#8de8d2}input{flex:1;min-width:50px;accent-color:#75e8c8}
output{min-width:88px;text-align:right}.views{display:grid;grid-template-columns:1fr 1fr;gap:16px}
section{min-width:0;background:#0c1b29;border:1px solid #203745;border-radius:12px;overflow:hidden}h2{font-size:16px;padding:12px 16px;font-weight:550}
canvas{display:block;width:100%;background:radial-gradient(ellipse at center,#113745,#061522)}
.row{justify-content:space-between;gap:6px;padding:9px 14px;border-top:1px solid #203745;color:#b6cfda;font-size:14px;flex-wrap:wrap}
.row b{text-align:right;color:#ffcf7a}#choice{color:#f3f7fa;margin:14px 0 6px}footer{font-size:14px}
@media(max-width:720px){main{padding:14px}.views{grid-template-columns:1fr}nav{gap:6px}button{padding:6px 10px}output{min-width:72px}}
</style>
<main><header><h1>What did #${id} see?</h1><small>Seed ${seed} · ${scale}× · Rules ${rules}</small></header>
<p>Each sample holds the body, water, pigment and brain state fixed. The right side repeats the scan with equal sensitivity in every direction.</p>
<nav><button id="prev" aria-label="Previous sample">←</button><button id="next" aria-label="Next sample">→</button>
<input aria-label="Eye sample" id="seek" type="range" min="0" max="${frames.length-1}" value="${start}"><output id="clock"></output></nav>
<div class="views">${panel('Inherited optics','actual')}${panel('All-around control','omni')}</div>
<footer><p id="choice" aria-live="polite"></p><p>Blue rims show where each eye collects the most light. Gold marks the reported spots. Faint dots show spots reported only in the other view. The surrounding world is omitted. Each sample starts from the original run.</p></footer></main>
<script>(${viewer.toString()})(${JSON.stringify(scans).replaceAll('<','\\u003c')})</script></html>`;
}

function viewer(scans) {
  const el = id => document.getElementById(id);
  const seek = el('seek');
  const tau = 2*Math.PI;
  // Fit the entire pair of measurements over the interval to avoid zoom jumps.
  let extent=1;
  for (const f of scans) {
    const n=f.points.length;
    f.x=f.points.reduce((s,p)=>s+p[0],0)/n;
    f.y=f.points.reduce((s,p)=>s+p[1],0)/n;
    function fit(x,y,r) {
      extent=Math.max(extent,(Math.abs(x-f.x)+r)*.75,Math.abs(y-f.y)+r);
    }
    for (const [x,y,r] of f.points) fit(x,y,r);
    for (const eye of f.eyes) for (const q of [eye.actual,eye.omni]) if (q) fit(q.x,q.y,0);
  }
  const z=342/extent;
  function draw(f,key) {
    const ctx=el(key).getContext('2d'), rows=el(key+'Rows');
    rows.replaceChildren();
    ctx.clearRect(0,0,1040,780);
    const X=x=>520+(x-f.x)*z,Y=y=>390+(y-f.y)*z;
    function line(x,y,u,v,c,w) {
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();
    }
    function disc(x,y,r,c) {
      ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fillStyle=c;ctx.fill();
    }
    function row(a,b) {
      const div=document.createElement('div'), val=document.createElement('b');
      div.className='row';val.textContent=b;div.append(a,val);rows.append(div);
    }
    for(const [i,j] of f.links){
      const a=f.points[i],b=f.points[j];
      line(X(a[0]),Y(a[1]),X(b[0]),Y(b[1]),'#55999e',7);
    }
    for(const [x,y,r] of f.points) {
      disc(X(x),Y(y),r*z,'#6cc0bf');disc(X(x),Y(y),Math.max(1,r*z-3),'#164653');
    }
    for(const e of f.eyes) for(const q of [e.actual,e.omni]) if(q) disc(X(q.x),Y(q.y),9,'#667786');
    for(const e of f.eyes) {
      const q=e[key],x=X(e.x),y=Y(e.y);
      const radius=Math.max(12,f.points[e.cell-1][2]*z);
      ctx.beginPath();
      for(let i=0;i<e.rim.length;i++) {
        const a=tau*i/e.rim.length, r=radius+3+13*(key==='actual'?e.rim[i]:1);
        ctx.lineTo(x+r*Math.cos(a),y+r*Math.sin(a));
      }
      ctx.closePath();ctx.fillStyle='#80cfffaa';ctx.fill();
      disc(x,y,radius+2,'#70ceff');disc(x,y,radius,'#0d2230');
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 22px system-ui';ctx.fillStyle='#d5f6ff';ctx.fillText(e.cell,x,y);
      if(q){
        line(x+radius*Math.cos(q.angle),y+radius*Math.sin(q.angle),X(q.x),Y(q.y),'#ffd586',3);
        disc(X(q.x),Y(q.y),11,'#ffcf72');disc(X(q.x),Y(q.y),6,'#433322');
      }
      const kind={loose:'Loose food',seed:'Seed',cell:'Body cell'};
      row('Eye '+e.cell,q?kind[q.kind]+' · '+q.distance.toFixed(1)+' units · '+(q.signal*100).toFixed(2)+'%':'No detection');
    }
    const c=f.command;
    if(c){
      const a=key==='actual'?c.angle:c.omniAngle;
      // This glyph represents the controller output. Its length is
      // independent of the animal's mass, actual thrust and displacement.
      const [px,py]=f.points[c.cell-1], x=X(px), y=Y(py);
      const len=80*c[key], u=x+len*Math.cos(a), v=y+len*Math.sin(a);
      const color='#ff93c8';
      disc(x,y,7,color);
      if(len>=1){
        line(x,y,u,v,color,5);
        for(const d of [-.55,.55]){
          const arm=Math.min(len*.6,18);
          line(u,v,u-arm*Math.cos(a+d),v-arm*Math.sin(a+d),color,5);
        }
      }
      row((c.jet?'Jet ':'Swimmer ')+c.cell,c[key].toFixed(3)+' effort · '+(Math.atan2(Math.sin(a),Math.cos(a))*360/tau).toFixed(1)+'°');
    }
  }
  function update(){
    const i=Number(seek.value),f=scans[i];
    el('clock').textContent='Tick '+f.tick.toLocaleString('en-US');
    el('prev').disabled=!i;el('next').disabled=i===scans.length-1;
    draw(f,'actual');draw(f,'omni');
    el('choice').textContent=f.command
      ? 'Pink shows the motor command with the largest change ('+f.command.shift.toFixed(3)+' in normalized effort). Angles run clockwise from right. The command precedes any motion.'
      : 'No new jet or swimmer command was sampled at this instant.';
  }
  seek.oninput=update;
  el('next').onclick=()=>{seek.stepUp();update()};
  el('prev').onclick=()=>{seek.stepDown();update()};
  update();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , source, tick] = process.argv;
  assert.ok(source,'node scripts/aperture-report.mjs TRACK.json [TICK] > comparison.html');
  console.log(apertureReport(JSON.parse(await readFile(source,'utf8')),tick === undefined ? undefined : Number(tick)));
}
