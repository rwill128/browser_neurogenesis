// This function also travels with downloaded HTML replays. Keep all
// bindings local or pass them in the fixed presentation data. It reads
// poses and receipts only. It cannot resume or mutate a world.
export default function playTrial(root,r,signal,{N,icons,treatment,approach,motion},routeRenderer,motionRenderer,reachRenderer) {
  const wrapDelta=(d,span)=>d-Math.floor((d+span*.5)/span)*span;
  const palette=['#fc806e','#ffd16d','#a5df76','#c5a6fb','#f197dc','#7ce6cb','#87cafa','#4adebf','#e6a675','#cbb5ff'];
  const colors=['#6fe4ca','#f7b97c'];
  const fmt=(x,d=1)=>x==null?'—':x.toLocaleString('en-US',{maximumFractionDigits:d});
  const full=n=>fmt(n,0);
  const when=(arm,i)=>arm.frames[Math.min(i,arm.frames.length-1)];
  const change=(r,k)=>r.arms[1].frames.at(-1)[k]-r.arms[0].frames.at(-1)[k];
  const receipt=r.mode==='receipt', history=receipt || r.mode==='history', fang=history && r.cue==='fang';
  const mouth=r.mode==='mouth', onset=r.mode==='inheritance';
  let zoomMouth=false;
  const has=k=>r.arms.some(a=>a.frames.at(-1)[k]>1e-7);
  const single=!!(r.outlet && motion && motionRenderer);
  const rock=single && !has('loose') && has('gripped');
  const travel=single && !rock && !has('loose');
  const foodName=fang?'live prey':'loose food';
  let source=onset?'path':rock?'gripped':travel?'path':fang?'prey':'loose';
  let quantity=onset?'Distance traveled':rock?'Ticks gripping rock':travel?'Path length':fang?'Live prey':'Loose food';
  const bearingDeg=angle=>((Math.round(angle*180/Math.PI)%360+360)%360)+'°';
  const request=(value,angle)=>fmt(value*100,1)+'%'+(value?' · '+bearingDeg(angle):'');
  const preyName=s=>(s.offspring?'Offspring ':s.parent?'Parent ':'')+'#'+s.victim;
  const cell=s=>(s.cell ?? s.fang)+(s.opening===undefined?'':s.opening?' (was '+s.opening+')':' (new)');

  // Share one camera offset relative to the chosen mouth. The copy
  // where the first particle remains visible guides both close-ups.
  // Limit the pan so a particle drifting away cannot pull the mouth
  // out of frame. Ease back after a transfer, even when scrubbing.
  function mouthCamera(t,span) {
    const clamp=(d,limit)=>Math.max(-limit,Math.min(limit,d));
    for (let age=0;age<=Math.min(t,12);age++) {
      for (const i of [1,0]) {
        const row=r.arms[i].frames[t-age];
        if (!row?.pose || !row.mouth.cell) continue;
        const m=row.mouth,target=m.disk??m.events?.find(e=>e.tracked);
        if (!target) continue;
        const {cells,x,y}=row.pose,j=4*(m.cell-1);
        const dx=wrapDelta(target.x-x-cells[j],r.width),dy=wrapDelta(target.y-y-cells[j+1],r.height);
        const fade=1-age/12;
        return [fade*clamp(dx*.5,span),fade*clamp(dy*.5,span*.69)];
      }
    }
    return [0,0];
  }

  // The mouth follows living tissue even if its number changes. Particle
  // marks, in contrast, are at the instant of contact before the new pose.
  function mouthMarks(c,row,blocked,k,x,y,width,height,cx,cy) {
    const {cell,events,disk}=row.mouth, cells=row.pose.cells;
    c.save();
    function mark(color) {
      c.lineWidth=5;c.strokeStyle='#02121f';c.stroke();
      c.lineWidth=2.3;c.strokeStyle=color;c.stroke();
    }
    if (cell) {
      const j=4*(cell-1),u=cells[j]*k,v=cells[j+1]*k,radius=cells[j+2]*k+5;
      c.beginPath();c.arc(u,v,radius,0,2*Math.PI);
      if (blocked) {
        const d=radius*.7;
        c.moveTo(u-d,v+d);c.lineTo(u+d,v-d);
      }
      mark('#ffdc78');
    }
    c.translate(k*cx,k*cy);
    function at(e) {
      const u=k*wrapDelta(e.x-x-cx,r.width),v=k*wrapDelta(e.y-y-cy,r.height);
      const edge=Math.max(1,Math.abs(u)/(width/2-13),Math.abs(v)/(height/2-13));
      c.save();c.translate(u/edge,v/edge);
      c.beginPath();
      if (edge>1) {
        c.rotate(Math.atan2(v,u));
        c.moveTo(-8,-5);c.lineTo(0,0);c.lineTo(-8,5);
        return false;
      }
      return true;
    }
    for (const e of events??[]) {
      const color={touch:'#e7f2ff',blocked:'#ff927c',paid:'#6fe4ca',recovered:'#8acfff',other:'#d4adff'}[e.kind];
      if (at(e)) {
        const size=Math.max(7,e.radius*k+3);
        c.arc(0,0,size,0,2*Math.PI);
        if (e.kind!=='touch') {
          if (e.kind==='blocked') c.rotate(Math.PI/4);
          c.moveTo(-3.5,0);c.lineTo(3.5,0);c.moveTo(0,-3.5);c.lineTo(0,3.5);
        }
      }
      mark(color);c.restore();
    }
    // Follow the measured particle until it disappears. On the last
    // transfer we have only the recorded pre-uptake position.
    const tracked=disk??events?.find(e=>e.tracked);
    if (tracked) {
      if (at(tracked)) {
        const d=Math.max(12,tracked.radius*k+8);
        for (const a of [-1,1]) for(const b of [-1,1]) {
          c.moveTo(a*d,b*(d-6));c.lineTo(a*d,b*d);c.lineTo(a*(d-6),b*d);
        }
      }
      mark('#83d9ff');c.restore();
    }
    c.restore();
  }

  const receivingAnimal=e=>(e.offspring?'Offspring':e.parent?'Parent':'Animal')+' #'+e.id;

  function mouthEvent(f,previous) {
    if (!previous) return 'Same starting world';
    const m=f.mouth;
    const events=(m.events??[]).map(e=>{
      const what=e.tracked?'First particle · ':e.remains?'Remains · ':'Plankton · ';
      if (e.kind==='blocked') return what+'uptake blocked';
      if (e.kind==='touch') return what+'touch only';
      const delay=e.sinceContact==null?'':e.sinceContact===0?' · same tick':
        ' · '+full(e.sinceContact)+(e.sinceContact===1?' tick':' ticks')+' after first contact';
      return what+(e.kind==='other'?receivingAnimal(e)+' · ':'')+'Mouth '+e.cell+' +'+fmt(e.amount,2)+delay;
    });
    if (!m.events) {
      if (m.blocked>previous.mouth.blocked) events.push('Touched food · uptake blocked');
      else if (m.contacts>previous.mouth.contacts && m.intake===previous.mouth.intake) events.push('Touch without intake');
      for(const p of f.mouths??[]) if (p.selected||p.recovered) events.push('Mouth '+cell(p)+' +'+fmt(p.amount,2));
    }
    return events.join(' · ') || (m.disk?'First particle still drifting':m.cell?'No contact here':'Mouth detached');
  }

  // Preserve the pre-movement sensor and motor positions, even when
  // a new organ appears or an old one breaks off before the next frame.
  function historyMarks(c,row,x,y,k,tint) {
    const u=v=>k*wrapDelta(v-x,r.width), v=q=>k*wrapDelta(q-y,r.height);
    c.save();
    if (row.strike) {
      const s=row.strike;
      c.beginPath();c.arc(u(s.x),v(s.y),k*s.radius+3,0,Math.PI*2);
      c.lineWidth=2.2;c.strokeStyle=s.paid?'#ff856a':'#b3c4d4';c.stroke();
    }
    if (row.cue?.peak) {
      const a=u(row.cue.x), b=v(row.cue.y);
      c.beginPath();c.arc(a,b,10+3*Math.abs(row.cue.peak),0,Math.PI*2);
      c.lineWidth=4;c.strokeStyle='#001020';c.stroke();
      c.lineWidth=1.8;c.strokeStyle='#ffdc78';c.stroke();
    }
    const s=row.stroke;
    if (s) {
      c.translate(u(s.x),v(s.y));c.rotate(s.angle);
      c.beginPath();c.arc(0,0,4,0,Math.PI*2);c.fillStyle=tint;c.fill();
      if (s.effort>0) {
        const length=8+29*s.effort;
        c.beginPath();c.moveTo(0,0);c.lineTo(length,0);
        c.moveTo(length-6,-4);c.lineTo(length,0);c.lineTo(length-6,4);
        c.lineWidth=5;c.strokeStyle='#051622';c.stroke();
        c.lineWidth=2.4;c.strokeStyle=tint;c.stroke();
      }
    }
    c.restore();
  }

  // Keep the optical sample separate from the later physical pose. The
  // arrow originates at the eye before motion, never at the body center.
  function bearing(c,arm,t,k,x,y) {
    const row=arm.frames[t], focus=row?.focus;
    if (!focus) return;
    const {target,rays}=focus, flip=arm.mode==='bearing' && row.changed>arm.frames[t-1].changed;
    const dx=u=>k*wrapDelta(u-x,r.width), dy=v=>k*wrapDelta(v-y,r.height);
    const ring=(u,v,radius,color)=>{
      c.beginPath();c.arc(u,v,radius,0,Math.PI*2);c.strokeStyle='#041928';c.lineWidth=3.4;c.stroke();
      c.strokeStyle=color;c.lineWidth=1.6;c.stroke();
    };
    c.save();
    if (target) {
      const a=dx(target[0]), b=dy(target[1]);
      if (receipt) {
        const edge=Math.max(1,Math.abs(a)/175,Math.abs(b)/88);
        if (edge>1) {
          c.save(); c.translate(a/edge,b/edge); c.rotate(Math.atan2(b,a));
          c.beginPath(); c.moveTo(-7,-4); c.lineTo(0,0); c.lineTo(-7,4);
          c.lineWidth=3; c.strokeStyle='#82cfff'; c.stroke(); c.restore();
        } else {
          const size=Math.max(7,k*target[2]+3);
          ring(a,b,size,'#82cfff');
          c.beginPath();
          for (const j of [-1,1]) {
            c.moveTo(a+j*(size+2),b); c.lineTo(a+j*(size+6),b);
            c.moveTo(a,b+j*(size+2)); c.lineTo(a,b+j*(size+6));
          }
          c.stroke();
        }
      } else ring(a,b,Math.max(5,k*target[2]+3),'#ffe59d');
    }
    for (const m of focus.transfers ?? []) {
      const u=dx(m.x), v=dy(m.y);
      ring(u,v,11,'#fff6c7');
      const align=u>0?-1:1;
      c.font='bold 12px system-ui';
      c.textAlign=align<0?'right':'left';
      c.strokeStyle='#041928'; c.lineWidth=3.5; c.fillStyle='#fff6c7';
      c.strokeText('M'+m.cell,u+align*15,v+4);
      c.fillText('M'+m.cell,u+align*15,v+4);
    }
    for(let j=0;!receipt && j<rays.length;j+=4) {
      const u=dx(rays[j]),v=dy(rays[j+1]),a=k*rays[j+2],b=k*rays[j+3];
      const length=Math.hypot(a,b);
      c.save();
      c.translate(u,v);
      c.rotate(Math.atan2(b,a));
      c.lineWidth=1.3;c.strokeStyle='#ffdd8c';c.setLineDash([2,3]);
      c.beginPath();c.moveTo(0,0);c.lineTo(length,0);c.stroke();c.setLineDash([]);
      if (flip) c.rotate(Math.PI);
      const color=flip?'#ff936d':'#83fff1';
      // The short arrow marks direction only. Its minimum length keeps
      // a very close sighting legible without inventing a second particle.
      const size=Math.max(16,Math.min(31,length));
      c.beginPath();c.moveTo(0,0);c.lineTo(size,0);c.lineTo(size-5,-3.5);
      c.moveTo(size,0);c.lineTo(size-5,3.5);
      c.strokeStyle='#031a29';c.lineWidth=4.4;c.stroke();
      c.strokeStyle=color;c.lineWidth=2.2;c.stroke();
      ring(0,0,3,color);
      c.restore();
    }
    c.restore();
  }

  // Reconstruct one recorded pose. Both cameras follow the individual at
  // the same fixed scale. A surrounding dot represents one real loose disk.
  function draw(canvas,r,index,t,span,pan) {
    const arm=r.arms[index], row=when(arm,t), c=canvas.getContext('2d');
    c.setTransform(2,0,0,2,0,0);
    const width=canvas.width/2, height=canvas.height/2;
    const bg=c.createRadialGradient(width/2,height/2,0,width/2,height/2,width*.57);
    bg.addColorStop(0,'#102e3a'); bg.addColorStop(1,'#061322');
    c.fillStyle=bg; c.fillRect(0,0,width,height);
    if (!row.pose) {
      c.fillStyle='#f5c0b7'; c.textAlign='center'; c.font='600 15px system-ui';
      c.fillText('Died at +'+full(arm.death-r.start),width/2,height/2+4);
      return;
    }
    const {x,y,cells,links,food}=row.pose, k=height/(2*span), tint=colors[index];
    const j=zoomMouth && row.mouth.cell ? 4*(row.mouth.cell-1) : -1;
    const cx=j<0?0:cells[j]+pan[0],cy=j<0?0:cells[j+1]+pan[1];
    const disk=(x,y,r,fill,edge,line=1)=>{
      c.beginPath(); c.arc(x,y,r,0,2*Math.PI); c.fillStyle=fill; c.fill();
      if (edge) {c.strokeStyle=edge; c.lineWidth=line; c.stroke();}
    };
    c.save();
    c.translate(width/2,height/2);
    // The faint lattice stays fixed in the world while the camera follows.
    c.fillStyle='#89cae333';
    for (let u=-Math.ceil(width/(20*k))*10;u<width/(2*k)+10;u+=10)
      for (let v=-Math.ceil(span/10)*10;v<span+10;v+=10)
        c.fillRect((u-(x+cx)%10)*k,(v-(y+cy)%10)*k,1.15,1.15);
    if (zoomMouth) c.translate(-cx*k,-cy*k);
    c.lineJoin=c.lineCap='round';
    const rocks=row.outlet?.rocks;
    if (rocks) for (let i=0;i<rocks.length;i+=4) {
      const u=k*rocks[i],v=k*rocks[i+1],radius=k*rocks[i+2];
      const stone=c.createRadialGradient(u-radius*.28,v-radius*.4,radius*.05,u,v,radius);
      stone.addColorStop(0,'#4f6775');stone.addColorStop(1,'#223747');
      disk(u,v,radius,stone,'#7a919f',1.3);
      disk(u,v,radius*.93,'#00000000','#8da3b455',.6);
    }
    c.beginPath();
    for (let i=0;i<=t;i++) {
      const a=arm.frames[i].pose;
      c.lineTo(wrapDelta(a.x-x,r.width)*k,wrapDelta(a.y-y,r.height)*k);
    }
    c.setLineDash([2,3]); c.lineWidth=1.4; c.strokeStyle=tint+'ba'; c.stroke(); c.setLineDash([]);
    for (let i=0;i<food.length;i+=4) {
      const fill=food[i+3]?'#dc9272':'#ffda83';
      const u=k*food[i],v=k*food[i+1],size=Math.max(.65,k*food[i+2]);
      disk(u,v,size+2,fill+'20');
      disk(u,v,size,fill+'d9',fill,.6);
    }
    function silhouette(prey,peer=false) {
      c.save();
      c.translate(k*wrapDelta(prey.x-x,r.width),k*wrapDelta(prey.y-y,r.height));
      c.beginPath();
      for (let j=0;j<prey.links.length;j+=2) {
        const a=prey.links[j]*4,b=prey.links[j+1]*4;
        c.moveTo(k*prey.cells[a],k*prey.cells[a+1]);c.lineTo(k*prey.cells[b],k*prey.cells[b+1]);
      }
      c.strokeStyle=peer?'#c595fc99':'#ec9d8d88';c.lineWidth=1.5;c.stroke();
      for (let j=0;j<prey.cells.length;j+=4)
        disk(k*prey.cells[j],k*prey.cells[j+1],k*prey.cells[j+2],peer?'#462c64bf':'#512f3fbb',peer?'#d4adff':'#ed9587',1.1);
      c.restore();
    }
    if (row.strike) silhouette(row.strike.prey);
    for (const e of row.mouth?.events??[]) if (e.peer) silhouette(e.peer,true);
    c.beginPath();
    for (let i=0;i<links.length;i+=2) {
      const a=links[i]*4,b=links[i+1]*4;
      c.moveTo(k*cells[a],k*cells[a+1]); c.lineTo(k*cells[b],k*cells[b+1]);
    }
    c.strokeStyle='#87e3e234'; c.lineWidth=5; c.stroke();
    c.strokeStyle='#a3d9df'; c.lineWidth=1.35; c.stroke();
    for (let i=0;i<cells.length;i+=4) {
      const u=cells[i]*k,v=cells[i+1]*k,size=cells[i+2]*k,type=cells[i+3],color=palette[type]??'#9bbace';
      disk(u,v,size+1.9,color+'26');
      disk(u,v,size,'#0a1e2d',color,1.25);
      if (type!==N.EATER) disk(u,v,size*.70,color+'c9');
      if (type===N.EYE) disk(u,v,size*.38,'#102537','#c4ecff',.65);
      if (type===N.EATER) disk(u,v,size*.47,'#c392421f',color,.65);
      if (type===N.PREDATOR) disk(u,v,size*.29,'#ffdfb2');
      if (type===N.NEURON) disk(u,v,size*.33,'#f7edff');
      if (row.outlet?.holds?.includes(1+i/4)) {
        disk(u,v,size+2.5,'#00000000','#fff',2);
        c.beginPath();c.moveTo(u-3,v);c.lineTo(u+3,v);c.moveTo(u,v-3);c.lineTo(u,v+3);
        c.strokeStyle='#fff';c.lineWidth=1.6;c.stroke();
      }
    }
    if (onset) {
      const {cell,thrust}=row.neural;
      if (cell) {
        const j=4*(cell-1),u=k*cells[j],v=k*cells[j+1],radius=k*cells[j+2]+4;
        disk(u,v,radius,'#dec7ff44','#180c26',4.5);
        disk(u,v,radius,'#00000000','#e3c3ff',2);
      }
      for (const [,px,py,dx,dy] of thrust??[]) {
        const d=11+Math.min(26,7*Math.sqrt(Math.hypot(dx,dy)));
        c.save();c.translate(k*wrapDelta(px-x,r.width),k*wrapDelta(py-y,r.height));
        c.rotate(Math.atan2(dy,dx));
        c.beginPath();c.moveTo(0,0);c.lineTo(d,0);c.moveTo(d-6,-4);c.lineTo(d,0);c.lineTo(d-6,4);
        c.lineWidth=5;c.strokeStyle='#02121f';c.stroke();
        c.lineWidth=2.5;c.strokeStyle=tint;c.stroke();c.restore();
      }
    }
    if (row.outlet?.cell) {
      const m=row.outlet, j=4*(m.cell-1), u=k*cells[j], v=k*cells[j+1], size=cells[j+2]*k+6;
      c.save();c.translate(u,v);
      disk(0,0,size,'#00000000','#02121f',4.5);
      disk(0,0,size,'#00000000','#ffdc78',2);
      if (index || m.x || m.y) {
        c.beginPath();
        if (index) {
          const l=size*.62;
          c.moveTo(-l,l);c.lineTo(l,-l);
        } else {
          c.rotate(Math.atan2(m.y,m.x));
          c.moveTo(size+2,0);c.lineTo(size+21,0);
          c.moveTo(size+15,-4);c.lineTo(size+21,0);c.lineTo(size+15,4);
        }
        c.lineWidth=4.5;c.strokeStyle='#02121f';c.stroke();
        c.lineWidth=2;c.strokeStyle='#ffdc78';c.stroke();
      }
      c.restore();
    }
    if (mouth) mouthMarks(c,row,index,k,x,y,width,height,cx,cy);
    else for (let i=Math.max(0,t-9);i<=t;i++) {
      const a=arm.frames[i],age=t-i;
      c.globalAlpha=1-age/10;
      for (let j=0;j<a.paid.length;j+=3) {
        disk(k*wrapDelta(a.paid[j]-x,r.width),k*wrapDelta(a.paid[j+1]-y,r.height),
          6+age*1.5,'#ffca732e','#ffeab1',1.8);
      }
    }
    if (history) historyMarks(c,row,x,y,k,tint);
    if (row.focus) bearing(c,arm,t,k,x,y);
    c.restore();
    const units=k>6?5:10;
    c.fillStyle='#94afc3'; c.font='11px system-ui'; c.textAlign='left';
    c.fillRect(13,height-14,k*units,1.25); c.fillText(units+' u',15+k*units,height-11);
    if (mouth) return;
    if (row.focus?.rays.length) {
      const flipped=arm.mode==='bearing' && row.changed>arm.frames[t-1].changed;
      c.fillStyle=flipped?'#ffab87':'#83fff1';
      c.fillText(flipped?'REVERSED BEARING':'TRACKED PARTICLE IN VIEW',12,18);
    } else if (row.eye) {
      const muted=arm.mode==='vision' && row.changed>arm.frames[t-1].changed;
      c.fillStyle=muted?'#f4b880':'#a3dbff';
      c.fillText(muted?'READING MUTED':row.focus?'OTHER FOOD IN VIEW':'FOOD IN VIEW',12,18);
    }
    if (row.wake) {
      c.textAlign='right'; c.fillStyle='#92e8e1';
      c.fillText(row.outlet ? (row.outlet.x||row.outlet.y?'SELECTED PUSH':'OTHER MOTOR') : 'PUSH',width-12,height-11);
    }
  }

  function value(f) {
    return source==='intake' ? f.loose+f.prey+f.light+f.seeds+(f.nectar??0) : f[source];
  }

  function chart(r,end) {
    const high=Math.max(1,...r.arms.map(a=>value(a.frames.at(-1))));
    return '<svg viewBox="0 0 720 65" preserveAspectRatio="none" role="img" aria-label="'+quantity+' in the two copies">'+
      r.arms.map((a,i)=>{
        const pts=a.frames.map((f,j)=>'H'+(720*j/end).toFixed(3)+'V'+(59-53*value(f)/high).toFixed(3)).join('');
        return '<path d="M0 59'+pts+'" fill="none" stroke="'+colors[i]+'" stroke-width="2.2" '+
          (i?'stroke-dasharray="6 3"':'')+' vector-effect="non-scaling-stroke"/>';
      }).join('')+'<line id="trialMark" y1="0" y2="65" stroke="#f6f9ff" stroke-width="1.2"/></svg>';
  }

  function playback() {
    const other=r.arms[1], titles=[onset?'With parental learning':'Ordinary',treatment[2]];
    const end=Math.max(...r.arms.map(a=>a.frames.length-1));
    const paths=!!(r.supply?.samples && routeRenderer);
    const tabs=paths || single;
    const reach=single && r.arms[0].foodTarget && reachRenderer;
    const studied=r.mode==='bearing', target=other.pursuit?.target;
    // One fixed zoom for both arms, sized to contain the opening sight.
    const first=target && r.arms[0].frames[target.tick-r.start].pose;
    const span=Math.max(19,...r.arms.flatMap(a=>a.frames.map(f=>(f.pose?.reach??0)*1.42)),
      first ? 1.24*Math.abs(wrapDelta(target.y-first.y,r.height)) : 0,
      first ? .68*Math.abs(wrapDelta(target.x-first.x,r.width)) : 0);
    const startBrain=other.receipt ? other.receipt.tick-r.start : null;
    function different(t) {
      const a=r.arms[0].frames[t], b=other.frames[t];
      if (!a?.pose || !b?.pose) return false;
      const left=a.neural.thrust??[],right=b.neural.thrust??[];
      return left.length!==right.length || left.some(([cell,,,x,y],i)=>
        cell!==right[i][0] || Math.hypot(x-right[i][3],y-right[i][4])>1e-6);
    }
    const firstPush=onset ? r.arms[0].frames.findIndex((_,t)=>different(t)) : -1;
    const meal=t=>r.arms.some(a=>onset ? t===startBrain || different(t) || a.frames[t]?.ate :
      mouth ? t>0 && a.frames[t] && ['contacts','recovered','others'].some(k=>a.frames[t].mouth[k]>a.frames[t-1].mouth[k]) :
      rock ? t>0 && a.frames[t] && !!a.frames[t].grip!==!!a.frames[t-1].grip :
      travel ? t>0 && a.frames[t]?.outlet.pushes>a.frames[t-1]?.outlet.pushes :
      fang ? t>0 && a.frames[t]?.prey>a.frames[t-1]?.prey : a.frames[t]?.ate);
    const eventName=onset?'change in thrust, controller onset or feeding tick':mouth?'mouth contact or transfer after a block':rock?'rock grip change':travel?'selected motor push':'feeding tick';
    const offset=change(r,source);
    const note=!other.changed ? 'No '+treatment[3]+' in this interval.' :
      full(other.changed)+' '+treatment[3]+'. <button type="button" id="trialFirst">First intervention at +'+full(other.first-r.start)+'</button>';
    const final=k=>r.arms[k].frames.at(-1);
    const filtering=final(0).filtered>0 || final(1).filtered>0;
    const summary=rock?'Gripping a rock for '+full(final(0).gripped)+' ticks normally and '+full(final(1).gripped)+' with the motor blocked.':
      travel?'The body center traveled '+fmt(final(0).path,2)+' units normally and '+fmt(final(1).path,2)+' with the motor blocked.':
      Math.abs(offset)<.005?'Less than 0.01 difference in energy from '+foodName+'.':
      'The second copy took '+fmt(Math.abs(offset),2)+(offset>0?' more':' less')+' energy from '+foodName+'.';
    const outcome=a=>{
      const p=a.pursuit;
      if (!p) return '';
      const label=p.caught!=null ? '+'+fmt(p.amount,2)+' energy' :
        p.reason==='taken'?'Taken by #'+p.consumedBy:p.reason==='gone'?'Particle lost':
        p.reason==='death'?'Animal died':p.reason==='censored' && !receipt?'Trial ended early':
        p.contact!=null?'Touch only':'No contact';
      const jump=p.caught ?? p.contact ?? p.closestTick ?? p.end;
      const event=p.caught!=null?'First meal':p.contact!=null?'First touch':p.closestTick==null?'Last tick':'Closest';
      return '<button class="trial-catch" type="button" data-when="'+(jump-r.start)+'"><b>'+label+'</b>'+
        '<span>'+event+' · +'+(jump-r.start)+' ↗</span></button>';
    };
    const tracked=receipt && target ? `<div class="trial-track trial-grain">
      <div><strong>One ${target.detritus?'scrap':'grain'} · ${fmt(target.gap,2)} units from mouth ${target.cell}</strong>
        <button type="button" data-when="0">Start ↗</button></div>
      <p>The blue ring follows the same particle in each world. The graph includes all loose food.</p>
      <div>${r.arms.map(outcome).join('')}</div></div>` :
      target ? `<div class="trial-track"><div><strong>One ${target.detritus?'scrap':'grain'} · Eye ${target.eye}</strong>
      <button id="trialFirst" type="button">First sight · +${target.tick-r.start}</button></div>
      <p>At first sight, mouth ${target.cell} was ${fmt(target.gap,2)} units away. Gold marks the particle. The arrow shows the direction reported to the brain.</p>
      <div>${r.arms.map(outcome).join('')}</div></div>` : '';
    const ordinary=r.arms[0].frames;
    let peak=0, large=0;
    if (history) for (let i=1;i<ordinary.length;i++) {
      const shift=ordinary[i].stroke?.shift ?? 0;
      if (shift>=.05) large++;
      if (shift>(ordinary[peak].stroke?.shift??0)) peak=i;
    }
    const response=history ? ' On '+full(large)+(large===1?' tick':' ticks')+
      (receipt?', using the original weights':', muting this signal')+' for one decision changed the requested thrust by at least 5% of full scale.' : '';
    // Keep the threshold count and the two jump targets on the same clock
    // as the recorded poses. No command is inferred from a body's motion.
    const jump=(at,label,plot)=>at==null?'':'<button type="button" data-when="'+at+'"'+(plot?' data-plot="'+plot+'"':'')+'>'+label+' · +'+at+' ↗</button>';
    const firstMouth=(a,key)=>a.frames.findIndex(f=>f.mouth[key]>0);
    const firstMeal=mouth ? firstMouth(r.arms[0],'intake') : -1;
    const transfer=mouth?other.frames.findIndex(f=>f.mouth.events?.some(e=>e.tracked&&e.amount>0)):-1;
    const recipient=transfer<0?null:other.frames[transfer].mouth.events.find(e=>e.tracked&&e.amount>0);
    function receivingLabel() {
      const contact=other.frames[firstMouth(other,'others')]?.mouth.events?.find(e=>e.kind==='other');
      return contact ? receivingAnimal(contact) : 'Another animal';
    }
    const measures=onset ? [
      ['path','Distance traveled'],['loose','Loose food'],['light','Light'],['intake','Total intake'],
    ] : [];
    function chooseMeasure(key) {
      source=key;
      quantity=measures.find(([v])=>v===key)[1];
      el('#neuralPlot').value=key;
      for (const s of sections) s.querySelector('.trial-earn span').textContent=quantity;
      marker.ownerSVGElement.outerHTML=chart(r,end);
      marker=el('#trialMark');
    }
    let firstGap, reversal;
    function neuralJumps() {
      let leader=0;
      for(let i=1;i<=end;i++) {
        const a=r.arms[0].frames[i], b=other.frames[i];
        if (!a?.pose || !b?.pose) break;
        const diff=a.loose-b.loose;
        if (Math.abs(diff)<.01) continue;
        if (!leader) {
          if (a.ate===b.ate) continue;
          firstGap=i;
          leader=Math.sign(diff);
        } else if (Math.sign(diff)!==leader) {
          reversal=i;
          break;
        }
      }
      const j=firstPush<0 ? null : firstPush;
      return '<div class="motor-events">'+jump(0,'Start')+jump(startBrain,'First neuron')+
        jump(j,'First thrust difference')+jump(firstGap,'One copy eats','loose')+
        jump(reversal,'Food lead changes','loose')+jump(end,'End')+'</div>';
    }
    function neuralResult() {
      const r0=r.arms[0].receipt;
      if (!r0) return 'Neither copy had an active first controller at the end of any tick in this comparison.';
      return 'The first neuron grew at age '+full(r0.age)+' ticks. '+full(r0.count)+
        ' parameters matched parent #'+r.arms[0].donor+'. '+
        (other.receipt.sameInnate===false ? 'The starting weights also differed after development. This comparison includes that effect. ' : '')+
        (r0.shift>0 ? '':'No learned weight change carried over. ')+
        (firstPush<0?'No difference in propulsion was detected while both animals lived.':
          'Thrust first differed '+full(firstPush-startBrain)+(firstPush-startBrain===1?' tick':' ticks')+' later.')+
        ' The first copy took '+fmt(final(0).loose,2)+' energy from loose food and the second took '+fmt(final(1).loose,2)+'.';
    }
    function mouthJumps() {
      const buttons=[
        [firstMouth(r.arms[0],'contacts'),'First touch'],
        [firstMeal,'First meal here'],
        [firstMouth(other,'recovered'),'Another mouth'],
        [firstMouth(other,'others'),receivingLabel()],
        [end,'End'],
      ];
      if (recipient) {
        const index=buttons.findIndex(([t],i)=>i>1&&i<4&&t===transfer);
        const label=recipient.kind==='other'?receivingAnimal(recipient):'Mouth '+recipient.cell;
        if (index<0) buttons.splice(-1,0,[transfer,label]);
        else buttons[index][1]=label;
      }
      return '<div class="motor-events"><button type="button" id="mouthZoom" aria-pressed="false">Close-up</button>'+
        buttons.map(([t,label],i)=>t<0 || (!i && t===firstMeal) ? '' : jump(t,label)).join('')+'</div>';
    }
    function mouthResult() {
      const normal=final(0), blocked=final(1);
      const effect=!offset?'Both copies took the same total energy from loose food.':
        'Across all mouths, the blocked copy took '+(Math.abs(offset)<.005?'under 0.01':fmt(Math.abs(offset),2))+
        (offset>0?' more':' less')+' energy from loose food.';
      const gained=normal.mouth.intake;
      return (gained?'The selected mouth took '+fmt(gained,2)+' energy in the ordinary copy. ':
        normal.mouth.contacts?'The selected mouth touched food but took no energy. ':'The selected mouth never touched loose food. ')+
        effect+' ('+fmt(normal.loose,2)+' ordinary · '+fmt(blocked.loose,2)+' blocked)';
    }
    function changes(a) {
      const event={touch:'First touch',taken:'Taken by another animal',gone:'Particle lost',death:'Death'}[a.event];
      const until={touch:'first touch',taken:'loss',gone:'loss',death:'death'}[a.event];
      const count=a.ticks ? a.large+' of '+a.ticks+' ticks ≥5%'+(until?' before '+until:'') :
        'No earlier tick';
      const x=t=>(t*720/end).toFixed(2);
      const bars=['',''];
      for (let i=1;i<ordinary.length;i++) {
        const shift=ordinary[i].stroke?.shift;
        if (shift>0) bars[+(i>a.ticks)]+='M'+x(i)+' 41v-'+(20*shift).toFixed(2);
      }
      const width=.82*720/end;
      const line=(at,color,id='')=>'<line '+id+' x1="'+x(at)+'" x2="'+x(at)+'" y1="0" y2="42" stroke="'+color+'" stroke-width="1.5"/>';
      return `<div><b>Change in requested thrust</b><small>${count}</small></div>
        <section class="cue-timeline"><svg viewBox="0 0 720 42" preserveAspectRatio="none" aria-hidden="true">
          <path d="${bars[0]}" stroke="#6fe4ca" stroke-width="${width}"/>
          <path d="${bars[1]}" stroke="#758ba1" stroke-width="${width}"/>
          ${a.boundary==null?'':line(a.boundary,'#80caff')}${line(0,'white','id="cueCursor"')}
        </svg><input type="range" id="cueSeek" min="0" max="${end}" aria-label="Explore thrust changes by tick"></section>
        <div class="cue-jumps">
          ${a.first===a.peak?'':jump(a.first,'First ≥5%')}
          ${jump(a.peak,a.peak===peak?'Peak overall':'Earlier peak')}
          ${jump(a.boundary,a.boundary===peak?event+' & peak':event)}
          ${peak && peak!==a.peak && peak!==a.boundary ? jump(peak,'Peak overall'):''}
        </div>`;
    }
    const comparison=history?`<div class="cue-compare">
      ${approach ? changes(approach) : '<div><b>One decision in the ordinary copy</b>'+(peak?jump(peak,'Largest change'):'')+'</div>'}
      <span></span>
      ${receipt?`<section class="cue-commands" aria-label="One motor command using three responses">
        ${['Current','Original','Muted'].map((label,i)=>`<div style="--ink:${[...colors,'#c1a7fe'][i]}">
          <svg viewBox="-21 -21 42 42" aria-hidden="true"><circle r="19"/><path d="M-19 0H19M0 -19V19"/><g><circle r="2"/><path/></g></svg>
          <b>${label}</b><small></small></div>`).join('')}</section>`:''}</div>
      <div class="cue-steps"><small>Gold ring · strongest signal<br>Arrow · requested thrust</small>
        <button type="button" data-step="-1" aria-label="Step back one tick">−1 tick</button>
        <button type="button" data-step="1" aria-label="Step forward one tick">+1 tick</button>
      </div>`:'';
    root.innerHTML=`${tabs?`<div class="route-tools" role="group" aria-label="Replay view">
      <button type="button" data-view="pair">Bodies</button>
      ${single?'<button type="button" data-view="motion">Motion</button>':''}
      ${reach?'<button type="button" data-view="reach">At the mouth</button>':''}
      ${paths?'<button type="button" data-view="food">Food along both paths</button>':''}
      </div>`:''}
      ${paths?'<div class="route-plot" hidden></div>':''}
      ${single?'<div class="motion-plot" hidden></div>':''}
      ${reach?'<div class="reach-plot" hidden></div>':''}
      <div class="trial-pair">${titles.map((title,i)=>`
      <section style="--arm:${colors[i]}">
        <h3><i></i>${title}</h3><canvas width="760" height="406" aria-label="${title} recorded body and nearby food"></canvas>
        ${history?'<div class="cue-sample"><span></span><b></b></div>':''}
        ${single || mouth || onset?'<div class="motor-readout"></div>':''}
        <div class="trial-earn"><span>${mouth?'All mouths':!fang && (studied || target)?'All loose food':quantity}</span><strong></strong></div>
        <div class="trial-event"></div>
      </section>`).join('')}</div>
      ${tracked}${comparison}
      ${single?'<div class="motor-events"></div>':''}
      ${mouth?mouthJumps():onset?neuralJumps():''}
      <div class="trial-chart"><div>${onset?'<select id="neuralPlot" aria-label="Compare metric">'+measures.map(([key,name])=>'<option value="'+key+'">'+name+'</option>').join('')+'</select>':rock || travel?quantity:fang?'Energy from live prey':studied?'All loose food':'Loose food energy'} <span id="trialAt"></span></div>${chart(r,end)}</div>
      <div class="trial-play">
        <button id="trialPlay" type="button">${icons.play} Play</button>
        <button id="trialPrev" type="button" aria-label="Previous ${eventName}">‹</button>
        <input id="trialTime" type="range" min="0" max="${end}" value="${end}" aria-label="Ticks after starting point">
        <button id="trialNext" type="button" aria-label="Next ${eventName}">›</button>
      </div>
      ${mouth?'<div class="trial-track"><strong id="mouthAt"></strong><p id="mouthFate"></p></div>':''}
      <p class="trial-result">${studied && !target ? 'This animal saw no new food particle clear of its mouths. Both copies ran unchanged.' :
        '<b>After '+end+(end===1?' tick':' ticks')+'</b> · '+(onset ? neuralResult() : mouth ? mouthResult() : summary+response+' '+(studied?full(other.changed)+(other.changed===1?' tick':' ticks')+' with a reversed bearing.':note))}</p>
      <div class="trial-ledger"></div>
      <details><summary>What this test measures</summary>
      <p>${treatment[1]} Both copies use the same starting world, solver and random draws for corresponding motors. Only the selected animal receives the intervention. Its actions can change the world around it. One comparison cannot establish a strategy.</p>
      ${reach?'<p>At the mouth follows the closest intact, initially separate loose particle within 48 units of a mouth at the opening. Both copies follow that exact mouth and particle. The close-ups share one scale and origin at each tick. After the opening pose, each reading comes from the start of the feeding pass, before this animal takes food. Mint shows overlap. Capacity and competition can still prevent intake. The intake label counts only this particle at this mouth.</p>':''}
      ${single?`<p>Gold circles the motor you chose. Its arrow points in the direction of the actual push, with fixed length. A slash marks a blocked outlet. A white cross marks a cell gripping a rock. A closed gripper in open water has no grip. A push can happen before a cell breaks off at the end of a tick.</p>
        <p>Motion follows the same surviving cells in both copies, leaving out the chosen motor and any new growth. Paths begin together and continue across world edges until the last tick both animals are alive. A cell width is the opening mean diameter.</p>
        <p>Turn is the shortest rotation that aligns the blocked copy with the ordinary one around their respective centers. Shape match is 100% when those cells differ only in position, angle or uniform scale. When the shapes differ, one angle can describe them poorly. A single remaining cell gives position only.</p>`:''}
      ${history?`<p>The gold ring marks the cell with the largest normalized change from its recent average. A falling reading can stay negative after a meal. A signal can change even on a tick without a new stroke.</p>
        ${approach?'<p>Each bar compares the strongest change in a fresh thrust request in the ordinary animal, holding the random draw fixed. The full height is a reversal at full power (200%). Mint covers ticks before the first feeding contact with the tracked particle, its loss or the animal’s death in either copy. Blue marks that event. Grey includes that tick and later decisions. A command on the contact tick can still affect the catch. A later one cannot.</p>':''}
        <p>For each fresh jet or swimming command, repeat the same draw with ${receipt?'the original weights for this signal':'just this signal muted'}. The arrow shows the actual thrust request most affected, with jet thrust opposite the exhaust. The other view follows that same motor if sampled. The two animals can diverge after the first change.</p>
        <p>Cell numbers can shift when tissue breaks off. “Was” gives the same cell’s number at the start. “New” marks tissue added since then.</p>
        <p>The 5% count measures the distance between the two requested thrust vectors. Either direction or effort can change it. A request does not guarantee motion. The gold ring shows the strongest normalized reading in the group. Other cells in the same group can contribute to the change.</p>
        ${receipt?`<p>Current, Original and Muted compare the same decision in the ordinary animal. Original uses each connection’s strength when it developed. Muted removes this signal from sensory history. Neither change rewinds the brain. The second world uses Original on every decision. The count of changes to motor means includes all motor outputs, even when they are resting.</p>
        <p>When a connection mixes signals, only the part that disappears without the selected input uses the original weight. Other contributions keep their current weights. Both copies keep the full sensory readings for later learning.</p>
        ${!fang?'<p>At the starting tick we look for the nearest intact loose particle clear of all this animal’s mouths, within 12 units of a mouth edge. Each copy follows that particle until it disappears, the animal dies or the trial ends. A blue chevron points to it beyond the frame. The particle can escape or feed another animal. This choice is independent of what the subject sees.</p>':''}`:
        '<p>The single decision below the views keeps the ordinary brain and random draw fixed. The second world mutes this input after normalization on every step. The recurrent network still receives the raw reading. The other normalized signals stay intact, mixed inputs are recalculated and further learning uses the altered signals. Prior learning credit can still settle.</p>'}` : ''}
      ${fang?'<p>The coral silhouette shows the other animal at the strongest paying strike that tick, or the first blocked contact. A ring marks the struck cell. The graph and feeding buttons cover all energy taken from living animals. A fang can also eat compatible seeds, shown separately.</p>':''}
      ${studied?'<p>New means unseen and untouched by this animal since the split. Each copy follows the particle even after it leaves sight. Each arrow starts at an eye before the body moves and shows direction only. The dotted gold line points to the true sighting. The gold ring follows the particle after movement. A changed direction can affect later motion readings.</p><p>The gap runs from the nearest mouth edge to the particle after movement. They can overlap before the next feeding pass. A white ring and mouth number mark an actual transfer from that particle. The two buttons show the total from that particle during tracking. The graph and arrows beside the slider cover all loose meals.</p>':''}
      ${paths?'<p><b>Food along both paths</b> compares the two routes in the water from the blocked run. The teal ring follows the ordinary body center at the same tick. The orange diamond follows the animal that lives in this copy. Trails show up to 120 ticks. The moving camera stays between the two positions.</p><p>Each circle counts energy left in loose particles whose centers are inside it just before this animal feeds. Gold marks plankton and coral marks remains. Larger dots have more energy. Dim dots are outside both circles. A shared particle counts in both circles. The display draws up to 160 nearby dots. All particles contribute to the measurements. A wide radius can include food well beyond a mouth.</p><p>The averages use only ticks when both animals reached a feeding pass. A gap means a missing observation. The largest leads compare nearby supply on a single tick. The intake and movement figures below the slider still describe the two actual worlds.</p>':''}
      ${onset?'<p>The test removes changes before development, including learning passed down from earlier generations. This can affect which mutations fit the controller’s limits. The replay flags any difference in the starting weights of the active connections. Lilac circles the active controller. Arrows show the direction of each actual push on the body from a jet or swimmer. Longer arrows indicate stronger pushes on a compressed scale. Switch the graph between distance traveled by the body center (including drift), loose food, light and total energy intake from all sources. Food jumps mark the first tick when only one copy eats and the first later reversal of the cumulative loose food lead. Both require a gap of at least 0.01 energy and two living copies. The arrows beside the time slider step through neuron growth, differences in physical thrust and loose food intake. The first difference compares both living animals at the same tick. Later movement can also change what they sense or learn.</p>':''}
      ${mouth?`<p>The wide gold ring follows the chosen mouth. Blue brackets track the first particle that fed it in the ordinary copy. If some food remains, the brackets show its position after movement. If the cell number changes, “was” gives its opening number. A slash marks the block. Contact still happens, even at full reserve. One particle can touch the same mouth many times.</p>
      <p>Particle marks show the instant of contact. White means touch only. A cross means uptake was blocked. A plus means energy went to this mouth (mint), another mouth of the same animal (blue) or a different animal (purple). A purple silhouette shows the other animal at the instant of transfer. A chevron points toward an event outside the view. The arrows beside the slider jump between these events.</p>
      <p>Displacement compares positions at the first block and the later meal, taking the shortest distance across the world boundary. Both the mouth and the food can drift. These distances alone cannot show whether the animal steered.</p>
      <p>After a block we follow the same particles in that copy. They can feed several mouths, even later in the same tick. The energy that goes to other mouths can differ from what the selected mouth would have taken. The graph shows the animal’s total loose food intake. Its path and later meals can also change.</p>`:''}
      <p>Each view follows the body at the same scale. Thin gold rings mark mouths and red disks mark fangs. Yellow dots show plankton and copper dots show remains. ${mouth?'':'A flash marks a transfer from a loose particle. “Food in view” refers to the optical sample before movement. It can be a different particle from the one eaten. '}The dotted line traces the center. Up to 160 nearby food disks appear. Neighbors, currents, rocks and seeds still interact in the full simulation.</p>
      ${onset || fang || mouth?'':'<p>'+(rock?'The graph counts completed ticks with one or more rock grips. The arrows jump to a change in attachment. ':travel?'The graph uses the total distance traveled by the body center. The arrows jump to a push by the selected cell. ':'The graph counts energy from plankton and remains. ')+(history?'':'Other intake includes light, seeds and prey. ')+'Particles eaten counts each disk with a positive transfer once, including partial meals. Each feeding tick counts once, even if several mouths fed.</p>'}
      <p>Upkeep includes movement. Reproduction, investment and losses also affect reserves. A copy stops at death.</p></details>`;
    const el=s=>root.querySelector(s), slider=el('#trialTime'), play=el('#trialPlay');
    let marker=el('#trialMark');
    const sections=[...root.querySelectorAll('.trial-pair section')];
    const seek=(n,dir)=>{
      for (let j=n+dir;j>=0 && j<=end;j+=dir) if (meal(j)) return j;
    };
    const rows=onset?[
      ['Loose food',f=>fmt(f.loose,2)],['Reserve',f=>fmt(f.reserve,2)],
      ['Distance traveled',f=>fmt(f.path,2)],['Total intake',f=>fmt(f.loose+f.prey+f.light+f.seeds+(f.nectar??0),2)],
      ['Light',f=>fmt(f.light)],['Prey, seeds and nectar',f=>fmt(f.prey+f.seeds+(f.nectar??0))],
      ['Ticks with thrust',f=>full(f.pushes)],['Movement cost',f=>fmt(f.movement,3)],
      ['Learning updates',f=>full(f.neural.updates)],['Offspring',f=>full(f.births)],
    ]:mouth?[
      ['Contacts here',f=>full(f.mouth.contacts)], ['Particles touched here',f=>full(f.mouth.particles)],
      ['Other mouths',f=>fmt(Math.max(0,f.loose-(f.filtered??0)-f.mouth.intake),2)], ['Reserve',f=>fmt(f.reserve,2)],
    ]:fang?[
      ['Loose food',f=>fmt(f.loose)],['Seeds',f=>fmt(f.seeds)],['Nectar',f=>fmt(f.nectar??0)],['Light',f=>fmt(f.light)],
      ['Upkeep',f=>fmt(f.upkeep)],['Reserve',f=>fmt(f.reserve)],['Movement cost',f=>fmt(f.movement)],
      ['Path length',f=>fmt(f.path)],['Offspring',f=>full(f.births)],
    ]:[
      ...(single ? [['Chosen motor pushes',f=>full(f.outlet.pushes)],rock?['Loose food',f=>fmt(f.loose)]:['Ticks gripping rock',f=>full(f.gripped)]] : []),
      [filtering?'Particles bitten directly':'Particles eaten',f=>full(f.particles)], ['Contact ticks',f=>full(f.encounters)],
      ['Reserve',f=>fmt(f.reserve)], [filtering?'Direct feeding ticks':'Feeding ticks',f=>full(f.meals)],
      ...(history ? [['Live prey',f=>fmt(f.prey)],['Seeds',f=>fmt(f.seeds)],['Nectar',f=>fmt(f.nectar??0)],['Light',f=>fmt(f.light)]]
        : [['Other intake',f=>fmt(f.light+f.seeds+f.prey+(f.nectar??0))]]),['Upkeep',f=>fmt(f.upkeep)],
      ['Ticks with thrust',f=>full(f.pushes)], travel?['Loose food',f=>fmt(f.loose)]:['Path length',f=>fmt(f.path)],
      ['Movement cost',f=>fmt(f.movement)], ['Offspring',f=>full(f.births)],
    ];
    if (filtering) rows.push(['Loose food from filter',f=>fmt(f.filtered,2)]);
    el('.trial-ledger').innerHTML=rows.map(([label])=>'<div><span>'+label+'</span><b></b><b></b></div>').join('');
    const values=[...root.querySelectorAll('.trial-ledger b')];
    const commands=el('.cue-commands'), cursor=el('#cueCursor'), cueSeek=el('#cueSeek');
    function compareDraw(s) {
      const vectors=s && [[s.effort,s.angle],[s.initial,s.angle-s.turn],[s.muted,s.angle-s.mutedTurn]];
      commands.classList.toggle('idle',!s);
      for (let i=0;i<3;i++) {
        const tile=commands.children[i], g=tile.querySelector('g');
        if (!s) { tile.querySelector('small').textContent='—'; continue; }
        const [effort,angle]=vectors[i];
        const length=16*effort, head=Math.min(4,length*.55);
        g.setAttribute('transform','rotate('+(angle*180/Math.PI)+')');
        g.querySelector('path').setAttribute('d',effort ?
          'M0 0H'+length+'l-'+head+' -'+head+'M'+length+' 0l-'+head+' '+head : '');
        tile.querySelector('small').textContent=request(effort,angle);
      }
    }
    let anim, routes, plot, closeup, view='pair';
    function update(t) {
      slider.value=t;
      routes?.(t,view==='food');
      plot?.(t,view==='motion');
      closeup?.update(t,view==='reach');
      slider.setAttribute('aria-valuetext','Tick '+(r.start+t));
      el('#trialAt').textContent='Tick '+full(r.start+t)+'   ·   +'+full(t);
      marker.setAttribute('x1',720*t/end);marker.setAttribute('x2',720*t/end);
      if (cursor) {
        cursor.setAttribute('x1',720*t/end);cursor.setAttribute('x2',720*t/end);
        cueSeek.value=t;
        const shift=ordinary[t]?.stroke?.shift;
        cueSeek.setAttribute('aria-valuetext','Tick '+full(r.start+t)+
          (shift?' · '+fmt(100*shift,1)+'% difference':' · no detected thrust change'));
      }
      el('#trialPrev').disabled=!seek(t,-1);el('#trialNext').disabled=!seek(t,1);
      if (mouth) {
        const m=when(other,t).mouth;
        const later=m.events?.find(e=>!e.tracked && (e.kind==='recovered' || e.kind==='other'));
        const heading=later ?
          (later.kind==='other'?receivingAnimal(later):'Mouth '+later.cell)+
          (firstMeal>=0 && t>=firstMeal?' fed on a different particle after a block':' fed after a block') :
          recipient&&t>=transfer ?
          (recipient.kind==='other'?receivingAnimal(recipient):'Mouth '+recipient.cell)+' fed on the first particle '+
          (transfer===firstMeal?'in the same tick':full(transfer-firstMeal)+(transfer-firstMeal===1?' tick later':' ticks later')) :
          m.disk?'Blue brackets follow the first particle':'Food touched by the blocked mouth';
        el('#mouthAt').textContent=heading+' · +'+full(t);
        el('#mouthFate').textContent=m.blocked ?
          full(m.blocked)+(m.blocked===1?' contact':' contacts')+' at the blocked mouth with '+full(m.particles)+
          (m.particles===1?' particle. ':' particles. ')+(m.recaptured?
            'Other mouths on #'+r.id+' took '+fmt(m.recovered,2)+' energy from '+full(m.recaptured)+
            (m.recaptured===1?' particle. ':' particles. '):'')+
          (m.others?'Other animals took '+fmt(m.others,2)+' energy.':m.recaptured?'':'No recorded intake from that food since the block.') :
          'No contact at the blocked mouth yet.';
        if (recipient?.displacement && t>=transfer && transfer>firstMeal) {
          const d=recipient.displacement;
          el('#mouthFate').textContent+=' Net displacement from block to meal · particle '+fmt(d.particle,2)+
            ' units · mouth '+recipient.cell+' moved '+fmt(d.mouth,2)+' units.';
        }
      }
      if (history) {
        const s=ordinary[t]?.stroke;
        el('[data-step="-1"]').disabled=t===0;
        el('[data-step="1"]').disabled=t===end;
        if (commands) compareDraw(s);
        el('.cue-compare > span').textContent=s ? (s.jet?'Jet ':'Swimmer ')+cell(s)+' · '+
          (receipt?'same draw · difference '+(s.shift<.0005?'<0.05':fmt(100*s.shift,1))+'% of full thrust':s.shift<.0005?'Less than 0.05% of full thrust changed.':request(s.effort,s.angle)+
          '   →   '+request(s.muted,s.angle-s.turn)+' if muted only now') :
          !t?'Same starting state. Step forward to see the next reading.':
          !ordinary[t]?.pose?'The ordinary animal has died.':'No detectable change to a fresh jet or swimming command.';
      }
      const visibleSpan=zoomMouth?span/2.25:span;
      const pan=zoomMouth?mouthCamera(t,visibleSpan):null;
      sections.forEach((section,i)=>{
        const f=when(r.arms[i],t);
        draw(section.querySelector('canvas'),r,i,t,visibleSpan,pan);
        section.querySelector('strong').textContent=fmt(value(f),2);
        if (onset) {
          const m=f.neural;
          section.querySelector('.motor-readout').textContent=!f.pose?'Observation ended':
            !m.cell ? startBrain!==null && t>=startBrain?'Controller lost':'No controller yet':
            'Neuron '+m.cell+' · '+(m.thrust?.length ? m.thrust.length+(m.thrust.length===1?' push':' pushes'):'No thrust');
        }
        if (mouth) {
          const m=f.mouth;
          section.querySelector('.motor-readout').textContent=(!f.pose?'Died':!m.cell?'Mouth lost':
            'Mouth '+m.cell+(m.cell!==r.mouth?' (was '+r.mouth+')':''))+' · '+fmt(m.intake,2)+' energy';
        }
        if (single) {
          const m=f.outlet;
          section.querySelector('.motor-readout').textContent=(!f.pose?'Died':!m.cell?'Motor lost':
            'Cell '+m.cell+(m.cell!==r.outlet?' (was '+r.outlet+')':''))+
            ' · '+full(m.pushes)+(m.pushes===1?' push':' pushes')+(!rock && f.grip?' · Gripping rock':'');
        }
        if (history) {
          const s=f.pose && f.stroke, q=f.pose && f.cue;
          section.querySelector('.cue-sample span').textContent=q?.peak ?
            'Cell '+cell(q)+' · '+(q.peak>0?'+':'−')+(Math.abs(q.peak)<.001?'<0.001':fmt(Math.abs(q.peak),3))+
              (i && !receipt?' muted':'') : q?'No change in signal':'No sample';
          section.querySelector('.cue-sample b').textContent=s ? (s.jet?'Jet ':'Swimmer ')+cell(s)+' · '+
            request(s.effort,s.angle) : '—';
        }
        const paid=f.paid.reduce((n,x,j)=>j%3===2?n+x:n,0);
        const p=r.arms[i].pursuit;
        const meals=f.mouths?.map(m=>'Mouth '+cell(m)+' · '+(m.tracked?'tracked ': '')+(m.remains?'remains':'plankton')+' +'+fmt(m.amount,2)) ?? [];
        if (f.strike) meals.unshift('Fang '+cell(f.strike)+' → '+preyName(f.strike)+' · cell '+f.strike.target+
          (f.strike.paid?' · +'+fmt(f.strike.paid,2):' · no intake'));
        section.querySelector('.trial-event').textContent=!f.pose?'Died at +'+(r.arms[i].death-r.start):
          onset && t===startBrain ? 'First neural connections formed' :
          onset && f.ate ? 'Loose food +'+fmt(paid,2):
          onset && f.neural.thrust ? f.neural.thrust.map(([cell,,,x,y])=>'Cell '+cell+' · '+fmt(Math.hypot(x,y),2)+' impulse').join(' · '):
          onset ? t?'No loose food taken':'Same starting world':
          mouth ? mouthEvent(f,r.arms[i].frames[t-1]):
          meals.length?meals.join(' · '):
          rock ? (f.grip ? 'Gripping rock · '+(f.grip>1?'cells ':'cell ')+f.outlet.holds.join(', ') : 'No rock grip'):
          travel ? (f.outlet.x || f.outlet.y?'Chosen motor pushed':f.wake?'Another motor pushed':'No thrust'):
          fang && t ? 'No strike on prey':
          receipt && p?.contact===r.start+t?'Touched the tracked particle':
          receipt && f.focus?.gap!=null?'Tracked gap · '+fmt(Math.max(0,f.focus.gap),2)+' units':
          history && t ? (f.touch?'Loose food touched · no intake':'No loose food contact'):
          f.focus?.transfers?.length ? f.focus.transfers.map(m=>'Mouth '+m.cell+' took +'+fmt(m.amount,2)).join(' · '):
          p?.contact===r.start+t?'Touched the tracked particle':
          f.focus?.gap!=null?'Tracked gap · '+fmt(Math.max(0,f.focus.gap),2)+' units':
          f.ate?'Ate  +'+fmt(paid,2):f.touch?'Touch without intake':t?'No food contact':'Same starting world';
        rows.forEach(([,get],j)=>values[2*j+i].textContent=get(f));
      });
    }
    function stop() {
      cancelAnimationFrame(anim); anim=null; play.innerHTML=icons.play+' Play';
    }
    play.onclick=()=>{
      if (anim) return stop();
      const from=+slider.value===end?0:+slider.value, origin=performance.now();
      play.innerHTML=icons.pause+' Pause';
      // A single tick is easy to miss. Linger on the first recorded
      // transfer in the blocked copy without changing the sampled clock.
      const handoff=transfer>from ? (transfer-from)/.03 : Infinity;
      const go=now=>{
        const elapsed=now-origin;
        const t=elapsed>=handoff && elapsed<handoff+900 ? transfer :
          Math.min(end,from+Math.max(0,Math.floor((elapsed-(elapsed>handoff?900:0))*.03)));
        update(t);
        if (t===end) stop(); else anim=requestAnimationFrame(go);
      };
      anim=requestAnimationFrame(go);
    };
    signal.addEventListener('abort',stop,{once:true});
    slider.oninput=()=>{stop();update(+slider.value);};
    if (mouth) el('#mouthZoom').onclick=e=>{
      zoomMouth=!zoomMouth;
      e.currentTarget.setAttribute('aria-pressed',zoomMouth);
      e.currentTarget.textContent=zoomMouth?'Full body':'Close-up';
      update(+slider.value);
    };
    if (cueSeek) cueSeek.oninput=()=>{stop();update(+cueSeek.value);};
    if (el('#trialFirst')) el('#trialFirst').onclick=()=>{stop();update((studied?target.tick:other.first)-r.start);};
    if (onset) el('#neuralPlot').onchange=e=>{chooseMeasure(e.target.value);update(+slider.value);};
    for (const b of root.querySelectorAll('[data-when]')) b.onclick=()=>{
      stop();
      const at=+b.dataset.when;
      if (onset && b.dataset.plot) chooseMeasure(b.dataset.plot);
      update(at);
    };
    for (const b of root.querySelectorAll('[data-step]')) b.onclick=()=>{stop();update(+slider.value + Number(b.dataset.step));};
    for (const [selector,dir] of [['#trialPrev',-1],['#trialNext',1]])
      el(selector).onclick=()=>{stop();update(seek(+slider.value,dir));};
    const go=t=>{stop();update(t);};
    if (paths) routes=routeRenderer(root,r,go,fmt,colors);
    if (single) plot=motionRenderer(root,r,motion,go,fmt,colors);
    if (reach) closeup=reachRenderer(root,r,go,fmt,colors);
    if (tabs) {
      const buttons=[...root.querySelectorAll('.route-tools [data-view]')];
      const show=next=>{
        view=next;
        for (const b of buttons) b.setAttribute('aria-pressed',b.dataset.view===view);
        el('.trial-pair').hidden=view!=='pair';
        el('#trialMark').closest('.trial-chart').hidden=view==='food';
        if (paths) el('.route-plot').hidden=view!=='food';
        if (single) el('.motion-plot').hidden=view!=='motion';
        if (reach) el('.reach-plot').hidden=view!=='reach';
        if (view==='reach' && !r.arms.some(a=>a.frames[+slider.value]?.reach))
          return go(closeup.focus);
        update(+slider.value);
      };
      for (const b of buttons) b.onclick=()=>show(b.dataset.view);
      window.addEventListener('resize',()=>update(+slider.value),{signal});
      show('pair');
    }
    const firstEvent=onset ? firstPush>=0 ? firstPush : startBrain : mouth ? firstMeal>=0?firstMeal:seek(0,1) : single && !travel && seek(0,1);
    update(firstEvent || (approach ? approach.peak??0 : studied && target ? target.tick-r.start : history && peak ? peak : target ? 0 : end));
  }
  playback();
}
