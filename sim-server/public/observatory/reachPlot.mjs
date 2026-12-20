// This renderer travels in the standalone replay. Both panels use the
// same view of the same periodic image at the pre-feeding instant.
export default function reachPlot(root,r,seek,fmt,colors) {
  const pane=root.querySelector('.reach-plot'), target=r.arms[0].foodTarget;
  const kind=target.detritus?'scrap':'grain';
  const wrap=(v,n)=>v-n*Math.floor(v/n+.5);
  const rows=r.arms.map(a=>a.frames.map(f=>f.reach));
  const number=v=>v!==0 && Math.abs(v)<.0005?'<0.001':fmt(Math.abs(v),3);
  pane.innerHTML=`<div class="reach-head"><b>Mouth ${target.cell} · one ${kind}</b><span>Before feeding</span></div>
    <div class="reach-pair">${['Ordinary','Motor '+r.outlet+' blocked'].map((name,i)=>
      `<section style="--arm:${colors[i]}"><b>${name}</b>
        <canvas role="img" aria-label="${name} mouth and tracked ${kind} at the feeding pass"></canvas>
        <strong></strong><small></small></section>`).join('')}</div>
    <div class="reach-note"></div><div class="reach-jumps"></div>`;
  const cards=[...pane.querySelectorAll('section')],note=pane.querySelector('.reach-note');
  const canvases=cards.map(card=>card.querySelector('canvas'));
  const jumps=pane.querySelector('.reach-jumps');
  function jump(t,label) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label+' · +'+t;
    button.onclick=()=>seek(t);
    jumps.append(button);
  }
  const keyTicks=rows.map(a=>{
    const paid=a.findIndex(row=>row?.paid>0);
    let closest=0;
    a.forEach((row,t)=>{if (row && row.gap<a[closest].gap) closest=t;});
    return {paid,closest};
  });
  for (const [k,{paid,closest}] of keyTicks.entries())
    jump(paid>=0 ? paid : closest,(k?'Blocked':'Ordinary')+(paid>=0?' meal':' closest'));
  const previous=document.createElement('button'),next=document.createElement('button');
  jumps.append(previous,next);
  previous.type=next.type='button';previous.textContent='−1 tick';next.textContent='+1 tick';
  const end=Math.max(...rows.map(a=>a.length))-1;
  const selected=keyTicks.map(s=>s.paid).filter(t=>t>=0);
  const focus=selected.length?Math.min(...selected):keyTicks[0].closest;
  function update(t,active) {
    if (!active) return;
    previous.disabled=t===0;next.disabled=t===end;
    previous.onclick=()=>seek(t-1);next.onclick=()=>seek(t+1);
    const [a,b]=rows.map(line=>line[t]);
    const ref=a||b;
    const pair=[a,b].map(p=>{
      if (!p) return;
      const x=wrap(p.x-ref.x,r.width),y=wrap(p.y-ref.y,r.height);
      return {...p,x,y,fx:x+wrap(p.fx-p.x,r.width),fy:y+wrap(p.fy-p.y,r.height)};
    });
    const x=[],y=[];
    for (const p of pair) if (p) {
      x.push(p.x-p.radius,p.x+p.radius,p.fx-p.foodRadius,p.fx+p.foodRadius);
      y.push(p.y-p.radius,p.y+p.radius,p.fy-p.foodRadius,p.fy+p.foodRadius);
    }
    const mid=axis=>(Math.min(...axis)+Math.max(...axis))/2;
    const span=axis=>Math.max(...axis)-Math.min(...axis);
    const w=Math.min(...canvases.map(c=>c.clientWidth)),h=canvases[0].clientHeight;
    if (w<=32 || h<=28) return;
    const d=Math.min(3,window.devicePixelRatio||1);
    cards.forEach((card,k)=>{
      const p=pair[k],canvas=canvases[k],c=canvas.getContext('2d');
      const W=Math.round(w*d),H=Math.round(h*d);
      if (canvas.width!==W || canvas.height!==H) { canvas.width=W;canvas.height=H; }
      c.setTransform(W/w,0,0,H/h,0,0);c.clearRect(0,0,w,h);
      const status=card.querySelector('strong'),paid=card.querySelector('small');
      if (!p) {
        status.textContent='No paired reading';
        const meal=keyTicks[k].paid;
        paid.textContent=meal>=0 && t>meal?'First meal at +'+meal:'No mouth and particle sample';
        c.textAlign='center';c.fillStyle='#a9bed1';c.font='12px system-ui';
        c.fillText('—',w/2,h/2);return;
      }
      const scale=Math.min((w-32)/span(x),(h-28)/span(y));
      const X=u=>w/2+(u-mid(x))*scale,Y=v=>h/2+(v-mid(y))*scale;
      const ring=(x,y,r,fill,stroke,line)=>{
        c.beginPath();c.arc(x,y,r,0,Math.PI*2);
        c.fillStyle=fill;c.fill();c.strokeStyle=stroke;c.lineWidth=line;c.stroke();
      };
      const u=X(p.x),v=Y(p.y),fx=X(p.fx),fy=Y(p.fy),radius=p.radius*scale,z=p.foodRadius*scale;
      const grid=Math.max(1,Math.ceil(14/scale))*scale;
      c.fillStyle='#7195ad57';
      for(let i=X(0)%grid;i<w;i+=grid)for(let j=Y(0)%grid;j<h;j+=grid)c.fillRect(i,j,1.3,1.3);
      c.beginPath();c.moveTo(u,v);c.lineTo(fx,fy);
      c.setLineDash([3,3]);c.strokeStyle='#a4b8c9';c.stroke();c.setLineDash([]);
      const thick=Math.min(5,radius*.14);
      ring(u,v,radius,'#8463313c','#ffda89',Math.min(1.7,thick));
      ring(u,v,radius*.78,'#06132099','#f4bd6336',thick);
      ring(u,v,radius*.52,'#0c2236ae','#efbc6b84',Math.min(1.3,thick));
      const light=c.createRadialGradient(fx-z*.28,fy-z*.3,0,fx,fy,z);
      light.addColorStop(0,target.detritus?'#ffd0a2':'#fff5b9');
      light.addColorStop(1,target.detritus?'#e17352':'#c7ae48');
      ring(fx,fy,z,light,'#fff1bc',Math.min(z*.2,1));
      // Highlight only the actual lens shared by the two disks. A positive
      // overlap is geometry, not necessarily a payment to this mouth.
      if (p.gap<0) {
        c.save();c.beginPath();c.arc(u,v,radius,0,Math.PI*2);c.clip();
        ring(fx,fy,z,'#7ef8df','#b0ffed',1);c.restore();
      }
      status.textContent=p.gap===0?'Edges touching':number(p.gap)+' units '+(p.gap<0?'of overlap':'apart');
      paid.textContent=p.paid>0?'Mouth '+p.cell+' took +'+fmt(p.paid,3):
        p.others?.length?'Paid another mouth':t?'No intake here':'Opening pose';
    });
    note.textContent=a && b?'Between copies · mouth shifted '+number(Math.hypot(pair[1].x,pair[1].y))+
      ' units · '+kind+' shifted '+number(Math.hypot(wrap(a.fx-b.fx,r.width),wrap(a.fy-b.fy,r.height)))+' units':
      'The two views use the same mouth and particle through their last available feeding pass.';
  }
  return {update,focus};
}
