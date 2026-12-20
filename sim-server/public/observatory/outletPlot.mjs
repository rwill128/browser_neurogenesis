// Also serialized into the saved replay. Use only the captured poses and
// the measured paths. No simulation state or imported helpers are needed.
export default function outletPlot(root,r,m,seek,fmt,colors) {
  const pane=root.querySelector('.motion-plot'), events=root.querySelector('.motor-events');
  const {path,diameter,tracked}=m, pair=r.arms.map(a=>a.frames);
  const jump=(label,t)=>{
    if (t==null || t<0) return;
    const b=document.createElement('button');
    b.type='button';
    b.textContent=label+' · +'+t;
    b.onclick=()=>seek(t);
    events.append(b);
  };
  const first=(frames,fn)=>frames.findIndex((f,i)=>i>0 && fn(f,frames[i-1]));
  const meal=a=>first(a,f=>f.ate), grip=a=>first(a,(f,prev)=>f.grip && !prev.grip);
  const loss=a=>first(a,(f,prev)=>prev.outlet.cell && !f.outlet.cell && f.pose);
  const event=(label,fn)=>{
    const [a,b]=pair.map(fn);
    if (a===b) jump(label,a);
    else { jump(label+' · ordinary',a); jump(label+' · blocked',b); }
  };
  jump('First push',first(pair[0],f=>f.outlet.pushes));
  event('Meal',meal);
  event('Grip',grip);
  event('Motor lost',loss);
  if (!path.length) {
    pane.textContent='No other opening cell survived in both copies long enough to compare paths.';
    return ()=>{};
  }
  pane.innerHTML=`<div class="motion-stats">
    <div><span>Gap</span><b></b></div><div><span>Relative turn</span><b></b></div><div><span>Shape match</span><b></b></div>
    </div>
    <canvas role="img" aria-label="Overlaid paths of the same cells from the shared starting point"></canvas>
    <div class="motion-caption"><span>━ Ordinary</span><span>┄ Blocked</span><small></small></div>
    <div class="motion-jumps"></div>`;
  const stats=pane.querySelectorAll('b'), note=pane.querySelector('small');
  const canvas=pane.querySelector('canvas'), c=canvas.getContext('2d');
  const set=new Set(tracked);
  // In each pose find the offset from its body center to the mean of the
  // time-invariant subset. Uniform scaling and panning preserve distances.
  const low=[Infinity,Infinity], high=[-Infinity,-Infinity];
  const poses=pair.map((a,k)=>path.map((p,t)=>{
    const {pose:{cells,links},outlet}=a[t];
    let x=k?p.u:p.x, y=k?p.v:p.y;
    for (let i=0; i<outlet.ids.length; i++) if (set.has(outlet.ids[i])) {
      x-=cells[4*i]/tracked.length;
      y-=cells[4*i+1]/tracked.length;
    }
    for (let i=0;i<cells.length;i+=4) for (let j=0;j<2;j++) {
      const v=(j?y:x)+cells[i+j];
      low[j]=Math.min(low[j],v-cells[i+2]);
      high[j]=Math.max(high[j],v+cells[i+2]);
    }
    return {cells,links,x,y,outlet};
  }));
  const middle=low.map((v,i)=>(v+high[i])/2);
  const line=(x,y,u,v,color,width)=>{
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const dot=(x,y,z,fill,edge,width=1.25)=>{
    c.beginPath();c.arc(x,y,z,0,Math.PI*2);
    c.fillStyle=fill;c.fill();
    if (edge) { c.strokeStyle=edge;c.lineWidth=width;c.stroke(); }
  };
  const gap=m.gapAt, turn=m.turnAt;
  function peak(label,i) {
    if (i==null) return;
    const b=document.createElement('button');
    b.type='button';b.onclick=()=>seek(i);
    b.textContent=label+' · +'+i;
    pane.querySelector('.motion-jumps').append(b);
  }
  peak('Widest gap',gap);
  peak('Largest turn',turn);
  const n=tracked.length;
  function draw(t,active) {
    if (!active) return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return;
    const d=Math.min(3,window.devicePixelRatio || 1);
    const W=Math.round(w*d), H=Math.round(h*d);
    if (canvas.width!==W || canvas.height!==H) { canvas.width=W;canvas.height=H; }
    const scale=Math.min((w-30)/(high[0]-low[0]),(h-42)/(high[1]-low[1]));
    const X=x=>w/2+scale*(x-middle[0]),Y=y=>h/2+scale*(y-middle[1]);
    c.setTransform(W/w,0,0,H/h,0,0);
    c.clearRect(0,0,w,h);
    c.lineCap='round';c.lineJoin='round';c.setLineDash([]);
    const p=path[t];
    const at=Math.min(t,m.last);
    stats[0].textContent=p?fmt(p.gap,2)+(p.gap===1?' cell':' cells'):'—';
    stats[1].textContent=p?.angle==null?'—':fmt(Math.abs(p.angle),1)+'°'+(Math.abs(p.angle)>.05?(p.angle>0?' ↻':' ↺'):'');
    stats[2].textContent=p?.fit==null?'—':fmt(p.fit*100,1)+'%';
    note.textContent=p?'Same '+n+(n===1?' cell':' cells')+' · tick '+fmt(r.start+t,0):
      'Last shared pose · tick '+fmt(r.start+m.last,0);
    const unit=diameter*scale;
    const grid=Math.max(1,Math.ceil(17/unit))*unit;
    for (let x=X(0)%grid;x<w;x+=grid) for(let y=Y(0)%grid;y<h;y+=grid) dot(x,y,.9,'#3e667881');
    const pos=(k,i)=>k?[X(path[i].u),Y(path[i].v)]:[X(path[i].x),Y(path[i].y)];
    c.setLineDash([2,5]);line(...pos(0,at),...pos(1,at),'#ffcf79ad',1.5);c.setLineDash([]);
    for (const k of [0,1]) {
      const color=colors[k];
      c.setLineDash(k?[5,3]:[]);
      c.beginPath();
      for (let i=0;i<=at;i++) c.lineTo(...pos(k,i));
      c.lineWidth=2.5;c.strokeStyle=color;c.stroke();
      c.setLineDash([]);
      const {cells,links,x,y,outlet}=poses[k][at];
      const cell=j=>[X(x+cells[j*4]),Y(y+cells[j*4+1])];
      for (let i=0;i<links.length;i+=2)
        line(...cell(links[i]),...cell(links[i+1]),color+'ab',1.5);
      for (let j=0;j<cells.length/4;j++) {
        const radius=Math.max(1.2,cells[4*j+2]*scale), center=cell(j);
        if (k) c.setLineDash([3,2]);
        dot(...center,radius,set.has(outlet.ids[j])?color+'35':'#07182524',color);
        c.setLineDash([]);
        if (outlet.cell===j+1) dot(...center,radius+3,'#00000000','#ffdd80',1.5);
      }
      dot(...pos(k,at),4,color,'#07131c',1.8);
    }
    dot(X(0),Y(0),2.8,'#fff','#091c27');
    const count=Math.max(1,Math.round(39/unit));
    line(12,h-12,12+count*unit,h-12,'#b3cce0',2);
    c.fillStyle='#b3cce0';c.font='11px system-ui';
    c.fillText(count+' cell width'+(count===1?'':'s'),19+count*unit,h-9);
  }
  return draw;
}
