#!/usr/bin/env node
// node scripts/illustrate-shaft-star.mjs
// The same four resting meshes as the controlled three-generation test.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { config, star } from '../node-harness/fixtures/shaftStar.mjs';
import { forkShaft } from '../sim-server/public/full-sim/js/engine/forkMutation.mjs';
import { forkStats } from '../sim-server/public/full-sim/js/engine/shaftForks.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';

const body = star();
for (const p of body.blueprintPoints) { p.radius *= 1.12; p.mass = 1; }
const stages = [structuredClone(body)];
for (const [i, angle] of [-1.35, 1.5, -1.5].entries()) {
  body.planChange = null;
  assert.ok(forkShaft(body, config, { link: i ? 11 + 10*i : 1, angle, length: .78 }));
  assert.equal(body.planChange.shaftFork.copies, 5);
  stages.push(structuredClone(body));
}

const n = x => +x.toFixed(3);
const svg = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1584" height="668" viewBox="0 0 1584 668">
<title>Branching on five matching arms</title>
<desc>Four controlled body plans with identical scale and orientation. Gold marks the latest five side branches. As tissue divides, cell count rises from 16 to 46 without adding mass. Each new joint is a chloroplast ringed in mint.</desc>
<style>
text{font-family:"Avenir Next",system-ui,sans-serif;fill:#e6f5fc;font-size:19px}
.title{font-size:38px;font-weight:600;letter-spacing:-1px}
.kind{font-size:16px;letter-spacing:2px;font-weight:600;fill:#84e6d2}
.desc{font-size:21px;fill:#b2cde2}
.count{font-size:32px;font-weight:600;letter-spacing:-.8px}
.detail{fill:#adcadc}
</style>
<defs>
 <radialGradient id="pool"><stop stop-color="#145061" stop-opacity=".57"/><stop offset="1" stop-color="#0b2a38" stop-opacity="0"/></radialGradient>
 <radialGradient id="leaf" cx=".34" cy=".25" r=".83"><stop stop-color="#a5f177"/><stop offset=".72" stop-color="#328763"/><stop offset="1" stop-color="#0a3940"/></radialGradient>
 <radialGradient id="violet" cx=".34" cy=".24" r=".8"><stop stop-color="#ddaeff"/><stop offset=".55" stop-color="#9158dc"/><stop offset="1" stop-color="#42216d"/></radialGradient>
 <radialGradient id="pearl" cx=".4" cy=".2" r=".85"><stop stop-color="#fffef4"/><stop offset=".6" stop-color="#ffefcb"/><stop offset="1" stop-color="#9e9372"/></radialGradient>
 <g id="neuron">
  <circle r="1.14" fill="#cf8bff" opacity=".2"/>
  <circle r="1" fill="url(#violet)" stroke="#d5b9ff" stroke-width=".08"/>
  <path d="M0-.8V.8M-.7-.4L.7.4M.7-.4L-.7.4" stroke="#e1baff" stroke-width=".1"/>
  <circle r=".49" fill="#813dbb" stroke="#f0ceff" stroke-width=".13"/>
  <circle r=".18" fill="#dfa8ff"/>
 </g>
 <g id="chloroplast">
  <circle r="1.14" fill="#78f2a9" opacity=".16"/>
  <circle r="1" fill="url(#leaf)" stroke="#a1e398" stroke-width=".1"/>
  <path d="M-.57-.36V.36M-.2-.65V.65M.2-.65V.65M.57-.36V.36" stroke="#145646" stroke-width=".19" stroke-linecap="round" transform="rotate(-25)"/>
 </g>
 <g id="thorn">
  <path d="M-.18-.8L0-1.91.18-.8" fill="#fff1d0"/>
  <circle r="1.16" fill="#fff7d1" opacity=".16"/>
  <circle r="1" fill="url(#pearl)" stroke="#ffefce" stroke-width=".1"/>
  <path d="M0-.72L.4 0 0 .64-.4 0Z" fill="#382745"/>
 </g>
 <circle id="pivot" r="1" fill="none" stroke="#74ffdc" stroke-width=".18"/>
</defs>
<rect width="100%" height="100%" fill="#071522"/>
<text x="40" y="55" class="title">Branching on five matching arms</text>
<text x="1544" y="49" class="kind" text-anchor="end">CONTROLLED GEOMETRY STUDY</text>
<text x="40" y="94" class="desc">Each mutation splits five shafts at their midpoints. The new side branches end in thorns and can branch again.</text>`];

function icon(name, x, y, radius, angle = 0) {
  svg.push(`<use xlink:href="#${name}" transform="translate(${n(x)} ${n(y)}) rotate(${n(angle)}) scale(${n(radius)})"/>`);
}

for (const [i, plan] of stages.entries()) {
  const { blueprintPoints: points, blueprintSprings: links } = plan;
  const { forks, depth } = forkStats(plan);
  assert.equal(points.length, 16 + i*10);
  assert.equal(points.reduce((sum,p) => sum+p.mass,0), 16);
  assert.equal(depth, i);
  const thorns = points.filter(p => p.thorn).length;
  const scale = 7.94, cx = 210 + 388*i;
  const cells = points.map(p => ({ x: n(p.relX*scale), y: n(p.relY*scale), r: p.radius*scale }));
  svg.push(`<g transform="translate(${cx} 310)">
<title>${points.length} cells, ${thorns} thorns and ${forks} inserted joints</title>
<circle r="210" fill="url(#pool)"/>`);
  const paths = ['', ''];
  for (const {p1Index:a, p2Index:b} of links) {
    const isNew = [points[a],points[b]].some(p => p.fork?.group === i && p.fork.role);
    paths[+isNew] += `M${cells[a].x} ${cells[a].y}L${cells[b].x} ${cells[b].y}`;
  }
  for (const [k,path] of paths.entries()) if (path) {
    const tint = k ? '#ffbb45' : '#52c6c5';
    svg.push(`<g fill="none" stroke-linecap="round" stroke="${tint}">
<path d="${path}" stroke-width="8" opacity=".16"/>
<path d="${path}" stroke-width="${k ? 5 : 3.3}"/>
<path d="${path}" stroke-width="1.2" stroke="${k ? '#fff4a0' : '#c8fff6'}" opacity=".75"/>
</g>`);
  }
  for (const [j,p] of points.entries()) {
    const {x,y,r} = cells[j];
    if (p.thorn) {
      const s = links.find(e => e.p1Index === j || e.p2Index === j);
      const base = points[s.p1Index === j ? s.p2Index : s.p1Index];
      icon('thorn', x, y, r, 90+Math.atan2(p.relY-base.relY,p.relX-base.relX)*180/Math.PI);
    } else icon(p.nodeType === N.NEURON ? 'neuron' : 'chloroplast', x, y, r);
    if (p.fork?.role === 0) icon('pivot', x, y, r + 3.3);
  }
  svg.push(`<text y="222" class="count" text-anchor="middle">${points.length} cells</text>
<text y="254" class="detail" text-anchor="middle">${thorns} thorns  ·  ${forks} inserted joints</text>
</g>`);
  if (i < 3) svg.push(`<path d="M${cx+173} 522h42l-9-8m9 8-9 8" fill="none" stroke="#559aab" stroke-width="2" stroke-linecap="round"/>`);
}

svg.push('<path d="M40 594H1544" stroke="#254353"/>');
for (const [name,label,x] of [['neuron','Neuron',52],['chloroplast','Chloroplast',192],['thorn','Thorn',372],['pivot','Inserted joint',495]]) {
  icon(name, x, 631, 10);
  svg.push(`<text x="${x+21}" y="638">${label}</text>`);
}
svg.push(`<path d="M677 631h34" stroke="#ffbb45" stroke-width="5" stroke-linecap="round"/>
<text x="724" y="638">Newest branches</text>
<text x="1544" y="638" text-anchor="end" class="detail">All four plans have the same mass and use the same scale.</text>
</svg>`);
writeFileSync(new URL('../docs/shaft-star.svg', import.meta.url), svg.join('\n')+'\n');
