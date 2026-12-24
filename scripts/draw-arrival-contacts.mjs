// Render three end-of-tick poses. Tick-specific labels from the contact study.
// node scripts/draw-arrival-contacts.mjs landfall.gz > docs/arrival-contacts.svg
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

const {settings,meshes}=JSON.parse(gunzipSync(readFileSync(process.argv[2])));
assert.equal(settings.seed,1322);
assert.equal(settings.rules,199);
const scene=[
  [15130,912,840,'A fang draws energy','8.17 energy gained'],
  [15165,912,840,'The coating holds','0 gained on this strike'],
  [17460,1119,1600,'The fang misses','0 gained during the stay']
];
const svg=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 550" width="1200" height="550">',
  '<title>Fang encounters at the edge of a Tidelands feeding ground</title>',
  '<desc>Two animals feed and block a strike 35 ticks apart. Another pair touch without a fang reaching a cell. End-of-tick poses. Each panel has its own scale.</desc>',
  '<style>text{font-family:system-ui,sans-serif;fill:#e5f0fc;font-size:19px}.headline{font-size:23px;font-weight:600}.small{font-size:16px;fill:#b2c7db}.gain{font-size:20px;fill:#86ead8;font-weight:500}</style>',
  '<rect width="1200" height="550" rx="16" fill="#0a1624"/>'];
const red='#ff7669',mint='#7de0d2',blue='#a592f1';
const n=x=>Number(x.toFixed(2));
function label(x,y,s,cls='small',anchor='start'){
  svg.push('<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" class="'+cls+'">'+s+'</text>');
}
function circle(x,y,r,color){
  svg.push('<circle cx="'+n(x)+'" cy="'+n(y)+'" r="'+n(r)+'" fill="'+color+'"/>');
}
function line(x,y,u,v,w,color){
  svg.push('<path d="M'+n(x)+' '+n(y)+'L'+n(u)+' '+n(v)+'" stroke="'+color+'" stroke-width="'+n(w)+'" stroke-linecap="round"/>');
}
for(const [x,t,c] of [[32,'Traveler',mint],[160,'Other animal',blue],[337,'Traveler’s fangs',red]]){
  circle(x,36,6,c);label(x+14,42,t);
}
label(1170,42,'Tidelands  ·  Seed 1322  ·  4×','small','end');

for(const [i,[t,a,b,title,result]] of scene.entries()){
  const x=i*390+20,cx=x+190;
  svg.push('<rect x="'+x+'" y="70" width="380" height="458" rx="12" fill="#102337"/>');
  label(cx,110,title,'headline','middle');
  label(cx,143,'#'+a+' and #'+b+'  ·  Tick '+t.toLocaleString('en-US'),'small','middle');
  const bodies=[a,b].map(id=>{
    const m=meshes.find(m=>m.id===id&&m.t===t);
    assert.ok(m?.tips);
    return {...m,points:m.cells.map(([dx,dy,r,k])=>[m.x+dx/10,m.y+dy/10,r/10,k])};
  });
  const pts=bodies.flatMap(b=>b.points);
  const lo=j=>Math.min(...pts.map(p=>p[j]-p[2]));
  const hi=j=>Math.max(...pts.map(p=>p[j]+p[2]));
  const scale=Math.min(322/(hi(0)-lo(0)),253/(hi(1)-lo(1)));
  const ox=cx-scale*(lo(0)+hi(0))/2,oy=297-scale*(lo(1)+hi(1))/2;
  const X=v=>ox+v*scale,Y=v=>oy+v*scale;
  for(const [j,m] of bodies.entries()){
    const color=j?blue:mint;
    for(const [a,b] of m.links){
      const [sx,sy]=m.points[a],[ex,ey]=m.points[b];
      line(X(sx),Y(sy),X(ex),Y(ey),Math.max(1.6,.35*scale),color);
    }
    for(const [u,v,r,k] of m.points){
      const fill=k===0&&!j?red:color;
      circle(X(u),Y(v),r*scale+1.3,'#102337');
      circle(X(u),Y(v),r*scale,fill);
      circle(X(u),Y(v),r*scale*.79,'#162b40');
      circle(X(u),Y(v),r*scale*.45,fill);
    }
  }
  for(const [p,dx,dy,r] of bodies[0].tips){
    const [u,v]=bodies[0].points[p];
    const tx=X(u+dx/10),ty=Y(v+dy/10);
    line(X(u),Y(v),tx,ty,Math.max(1.4,r*scale/6),red);
    circle(tx,ty,Math.max(1.6,r*scale/10),red);
  }
  line(x+22,447,x+22+5*scale,447,1.6,'#9db4ce');
  label(n(x+30+5*scale),452,'5 units');
  label(cx,498,result,'gain','middle');
}
console.log(svg.join('\n')+'\n</svg>');
