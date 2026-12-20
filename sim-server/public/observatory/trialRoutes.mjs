// This renderer also travels inside the standalone HTML file. Do not
// import runtime helpers or read the current world while playing a film.
export default function trialRoutes(root,r,seek,fmt,colors) {
  const el=s=>root.querySelector(s);
  const [a,b]=r.arms.map(x=>x.route.samples), radii=r.arms[1].route.radii;
  const last=Math.max(...r.arms.map(x=>x.frames.length-1));
  const pair=i=>a[i] && b[i]?.cross;
  const stats=[r.supply.ordinaryInBlocked,r.supply.blocked];
  const wrap=(d,n)=>d-n*Math.floor(d/n+.5);
  const labels=['Ordinary path','Blocked path'];
  const picker=el('.route-tools'), pane=el('.route-plot'), chart=el('.trial-chart');
  picker.innerHTML='<button type="button" aria-pressed="true">Bodies</button><button type="button" aria-pressed="false">Food along both paths</button>';
  pane.innerHTML=`<div class="route-head"><span>Food before feeding · blocked world</span>
    <div role="group" aria-label="Survey radius">Radius ${radii.map(n=>'<button type="button">'+n+'</button>').join('')}</div></div>
    <canvas role="img" aria-label="Locations of both paths over food in the blocked world"></canvas>
    <div class="route-values">${labels.map((name,i)=>'<div style="--tone:'+colors[i]+'"><span>'+name+'</span><strong></strong><small></small></div>').join('')}</div>
    <div class="route-caption"></div>
    <div class="trial-chart"><div><span>Energy nearby</span><span class="route-tick"></span></div><svg role="img" aria-label="Food energy at each path before feeding" viewBox="0 0 720 65" preserveAspectRatio="none"></svg></div>
    <div class="route-jumps"></div>`;
  const canvas=pane.querySelector('canvas'), ctx=canvas.getContext('2d');
  const views=[...picker.querySelectorAll('button')], buttons=[...pane.querySelectorAll('.route-head button')];
  const ledgers=[...pane.querySelectorAll('.route-values div')];
  const plot=pane.querySelector('svg'), jumps=el('.route-jumps');
  let active=false, radius=1, tick=0, cursor;
  // Plot the exact measurements. Missing samples break the lines and
  // never become empty patches, including after death or loss of a mouth.
  function rebuild() {
    const top=[0,0], at=[0,0];
    let high=1;
    const amounts=i=>[b[i].cross.stock[radius],b[i].stock[radius]];
    for (let i=1;i<=last;i++) if(pair(i)) {
      const x=amounts(i);
      high=Math.max(high,...x);
      for(const j of [0,1]) if(x[j]-x[1-j]>top[j]) {
        top[j]=x[j]-x[1-j];
        at[j]=i;
      }
    }
    plot.innerHTML=colors.map((color,j)=>{
      let path='', pen=false;
      for(let i=1;i<=last;i++) {
        if(!pair(i)) { pen=false; continue; }
        path+=(pen?'L':'M')+(720*i/last).toFixed(2)+' '+(60-54*amounts(i)[j]/high).toFixed(2);
        pen=true;
      }
      return '<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="1.9" '+
        (j?'stroke-dasharray="5 3"':'')+' vector-effect="non-scaling-stroke"/>';
    }).join('')+'<line y1="0" y2="65" stroke="#f9fff8" stroke-width="1.3"/>';
    cursor=plot.querySelector('line');
    buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',i===radius));
    jumps.replaceChildren();
    ledgers.forEach((block,j)=>{
      const s=stats[j][radius];
      block.querySelector('small').textContent='Mean '+fmt(s.mean)+' · food on '+s.occupied+' of '+r.supply.samples+' ticks';
      if(top[j]<.005) return;
      const btn=document.createElement('button');
      btn.type='button';
      btn.textContent=labels[j]+' +'+fmt(top[j])+' at +'+at[j]+' ↗';
      btn.style.color=colors[j];
      btn.onclick=()=>seek(at[j]);
      jumps.append(btn);
    });
    if(jumps.children.length) jumps.prepend('Largest leads');
    else jumps.textContent='Both paths had the same supply to two decimal places.';
  }

  function draw(i) {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w || !h) return;
    const d=Math.min(3,window.devicePixelRatio||1);
    const W=Math.round(w*d), H=Math.round(h*d);
    if(canvas.width!==W || canvas.height!==H) { canvas.width=W; canvas.height=H; }
    const c=ctx;
    c.setTransform(W/w,0,0,H/h,0,0);
    const water=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.64);
    water.addColorStop(0,'#0e3042'); water.addColorStop(1,'#04101f');
    c.fillStyle=water; c.fillRect(0,0,w,h);
    if(!pair(i)) {
      c.fillStyle='#bdd3db'; c.font='13px system-ui'; c.textAlign='center';
      c.fillText(i?'No paired feeding pass':'Before the first feeding pass',w/2,h/2);
      return;
    }
    // Center between the two measurements in the nearest periodic image.
    const midX=b[i].x+wrap(a[i].x-b[i].x,r.width)/2, midY=b[i].y+wrap(a[i].y-b[i].y,r.height)/2;
    const R=radii[radius], reach=Math.max(20,R+5);
    const k=Math.min((w-24)/(2*(reach+Math.abs(midX-b[i].x))),(h-26)/(2*(reach+Math.abs(midY-b[i].y))));
    const x=u=>w/2+k*wrap(u-midX,r.width), y=v=>h/2+k*wrap(v-midY,r.height);
    const disk=(u,v,z,color)=>{
      c.beginPath(); c.arc(u,v,z,0,2*Math.PI); c.fillStyle=color; c.fill();
    };
    const pitch=k*(k<1.5?20:10);
    c.fillStyle='#91cfdd30';
    for(let u=w/2-(midX*k)%pitch-Math.ceil(w/2/pitch)*pitch;u<w;u+=pitch)
      for(let v=h/2-(midY*k)%pitch-Math.ceil(h/2/pitch)*pitch;v<h;v+=pitch) c.fillRect(u,v,1.2,1.2);
    const paths=[a,b];
    for (const [j,route] of paths.entries()) {
      const p=route[i];
      disk(x(p.x),y(p.y),R*k,colors[j]+'13');
    }
    const dots=b[i].dots;
    for (let j=0;j<dots.length;j+=4) {
      const u=x(dots[j]), v=y(dots[j+1]);
      if(u<-12 || u>w+12 || v<-12 || v>h+12) continue;
      const inside=paths.some(s=>(x(s[i].x)-u)**2+(y(s[i].y)-v)**2<=(k*R)**2);
      const z=Math.max(1,Math.min(6,Math.sqrt(dots[j+2])*.41)), color=dots[j+3]?'#fc956a':'#ffe198';
      if (inside) disk(u,v,z+2.5,color+'24');
      disk(u,v,z,inside?color:color+'52');
    }
    for(const [j,route] of paths.entries()) {
      const p=route[i], u=x(p.x), v=y(p.y), color=colors[j];
      c.save(); c.lineJoin='round'; c.lineCap='round';
      c.setLineDash(j?[5,4]:[]); c.lineWidth=1.7;
      c.strokeStyle=color;
      c.beginPath(); c.arc(u,v,k*R,0,2*Math.PI); c.stroke();
      c.beginPath();
      let prior;
      for(let t=Math.max(1,i-120);t<=i;t++) {
        const q=route[t];
        if(!q || !pair(t)) {prior=null;continue;}
        const X=x(q.x), Y=y(q.y);
        if(prior && Math.abs(prior.X-X)<r.width*k/2 && Math.abs(prior.Y-Y)<r.height*k/2) c.lineTo(X,Y);
        else c.moveTo(X,Y);
        prior={X,Y};
      }
      c.lineWidth=4; c.strokeStyle='#041b29'; c.stroke();
      c.lineWidth=2; c.strokeStyle=color; c.stroke(); c.setLineDash([]);
      c.translate(u,v);
      if(j) {c.rotate(Math.PI/4); c.fillStyle=color; c.fillRect(-3,-3,6,6);}
      else {disk(0,0,6.5,'#082331');disk(0,0,5.5,color);disk(0,0,3.2,'#082331');}
      c.restore();
    }
    c.textAlign='left'; c.font='11px system-ui'; c.fillStyle='#b4cddc';
    c.fillRect(11,h-12,k*10,1.5); c.fillText('10 u',15+k*10,h-9);
  }

  function update(t) {
    tick=t;
    if (!active) return;
    const now=pair(t);
    ledgers.forEach((block,j)=>{
      block.querySelector('strong').textContent=now?fmt((j?b[t]:b[t].cross).stock[radius]):'—';
    });
    el('.route-tick').textContent='Tick '+fmt(r.start+t,0)+' · +'+t;
    el('.route-caption').textContent='Teal follows the ordinary route. Both circles measure food in the world where the animal follows the orange route.'+
      (b[t]?.omitted?' '+b[t].omitted+' dots omitted from the drawing.':'');
    cursor.setAttribute('x1',720*t/last);cursor.setAttribute('x2',720*t/last);
    draw(t);
  }
  function show(on) {
    active=on;
    views.forEach((button,j)=>button.setAttribute('aria-pressed',Boolean(j)===on));
    el('.trial-pair').hidden=chart.hidden=on;
    pane.hidden=!on;
    if(on && !cursor) rebuild();
    update(tick);
  }
  views.forEach((button,i)=>button.onclick=()=>show(!!i));
  buttons.forEach((btn,i)=>btn.onclick=()=>{ radius=i; rebuild(); update(tick); });
  return update;
}
