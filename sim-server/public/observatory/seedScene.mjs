// All positions are in the original simulation coordinates. Lines connect
// recorded samples. The playhead never synthesizes an intervening cell pose.
const names=['Original','No cleaning','No grip'];
const colors=['#79e8c6','#ffc28a','#b9adff'];
const fmt=t=>t.toLocaleString('en-US');

export function prepareRoute(r){
  const sites=new Map(r.path.map(p=>[p[0],p]));
  for(const point of [r.launch,r.landing,r.sprout])if(point)sites.set(point[0],point);
  const track=[...sites.values()].sort((a,b)=>a[0]-b[0]);
  const events=[r.start[0],...track.map(p=>p[0]),r.ended,r.death,r.reproduced].filter(Number.isFinite);
  return {...r,track,events};
}

export function seedAt(r,t){
  const points=r.track.filter(p=>p[0]<=t);
  const last=points.at(-1);
  const born=r.sprout?.[0]<=t;
  const ended=r.ended<=t||r.death<=t;
  const status=r.reproduced<=t?'#'+r.child+' had #'+r.firstChild:
    r.death<=t?'#'+r.child+' died':r.ended<=t?(r.status==='eaten'?'Eaten':r.status==='ruptured'?'Ruptured':'Lost track'):
    born?'Sprout #'+r.child:r.landing?.[0]<=t?'Landed':last?'Drifting':'Pollen released';
  const delta=last?Math.hypot(last[1]-r.launch[1],last[2]-r.launch[2]):0;
  return {status,last:last??r.start,points,born,ended,delta};
}

function mapPainter(canvas,routes){
  const all=routes.flatMap(r=>[r.start,...r.track]);
  const bounds=k=>[Math.min(...all.map(p=>p[k])),Math.max(...all.map(p=>p[k]))];
  const [x0,x1]=bounds(1),[y0,y1]=bounds(2);
  return (rows,chosen)=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const d=Math.min(3,window.devicePixelRatio||1);
    const ctx=canvas.getContext('2d');
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.scale(d,d);
    const scale=Math.min((w-48)/Math.max(1,x1-x0),(h-60)/Math.max(1,y1-y0));
    const xy=p=>[w/2+(p[1]-(x1+x0)/2)*scale,h/2+(p[2]-(y1+y0)/2)*scale];
    const step=[1,2,5,10,20,50,100,200,500,1000,2000].find(s=>s*scale>=38)??5000;
    const grid=step*scale;
    ctx.lineJoin='round';ctx.lineCap='round';
    const segment=(x,y,u,v,color,width)=>{
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
    };
    for(let x=w/2%grid;x<w;x+=grid)segment(x,0,x,h,'#182a3e',1);
    for(let y=h/2%grid;y<h;y+=grid)segment(0,y,w,y,'#182a3e',1);
    function dot(x,y,r,fill,stroke){
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke()}
    }
    // All three launches lie within eleven world units here. The leader
    // names the cluster, leaving the individual starts at their own positions.
    const [sx,sy]=xy(routes[0].launch);
    const caption=rows.some(r=>r.points.length)?'Seed origins':'Pollen';
    ctx.font='600 12px system-ui';
    const lx=Math.min(w-ctx.measureText(caption).width-10,sx+33);
    segment(sx+2,sy-10,lx,sy-46,'#9bafc9',1);
    ctx.fillStyle='#c5d7ed';ctx.fillText(caption,lx,sy-51);
    function mark(i){
      const row=rows[i],color=colors[i],r=routes[i],dark='#08101d';
      ctx.save();
      if(chosen!==-1&&i!==chosen)ctx.globalAlpha=.19;
      const line=[...row.points];
      const [x,y]=xy(row.last);
      if(line.length){
        dot(...xy(r.launch),4.25,dark,color);
        for(let n=1;n<line.length;n++){
          const a=line[n-1],b=line[n];
          if(a[0]>=r.sprout?.[0])break;
          segment(...xy(a),...xy(b),color,2.3);
        }
        if(row.born){
          ctx.beginPath();ctx.moveTo(...xy(r.sprout));
          for(const p of line)if(p[0]>r.sprout[0])ctx.lineTo(...xy(p));
          ctx.setLineDash([4,4]);ctx.lineWidth=2.2;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([]);
          const [u,v]=xy(r.sprout);
          ctx.save();ctx.translate(u,v);ctx.rotate(Math.PI/4);
          ctx.fillStyle=color;ctx.fillRect(-4,-4,8,8);ctx.restore();
        }
      }
      if(row.ended){
        dot(x,y,7,dark);
        for(const k of [-1,1])segment(x-4,y-4*k,x+4,y+4*k,color,2.3);
      }else{
        dot(x,y,11,color+'2b');dot(x,y,5,color,dark);
      }
      ctx.restore();
    }
    rows.forEach((_,i)=>{if(i!==chosen)mark(i)});
    if(chosen!==-1)mark(chosen);
    ctx.font='11px system-ui';ctx.fillStyle='#c1d1e8';
    ctx.textAlign='right';ctx.fillText(step+' units',w-14,h-17);
    segment(w-14-grid,h-9,w-14,h-9,'#c1d1e8',2);
  };
}

export function seedScene(dialog,source){
  const routes=source.map(prepareRoute);
  const ticks=[...new Set([12000,...routes.flatMap(r=>r.events)])].sort((a,b)=>a-b);
  const find=s=>dialog.querySelector(s);
  const range=find('input'),play=find('[data-play]'),canvas=find('canvas');
  range.max=ticks.length-1;
  range.disabled=play.disabled=false;
  const paint=mapPainter(canvas,routes);
  const jumps=[[8119,'Pollen'],[8129,'Seeds'],[10045,'Sprout'],[routes[2].reproduced,'Grandchild'],[12000,'End']];
  let timer,selected=-1;
  function stop(){clearTimeout(timer);timer=null;play.textContent='Play'}
  const buttons=jumps.map(([tick,title])=>{
    const b=document.createElement('button');
    b.type='button';b.textContent=title;
    b.onclick=()=>{stop();draw(ticks.indexOf(tick))};
    find('.wash-jump').append(b);return b;
  });
  const views=names.map((name,i)=>{
    const b=document.createElement('button');
    b.type='button';b.style.setProperty('--route',colors[i]);
    b.innerHTML='<strong>'+name+'</strong><span></span><small></small>';
    b.onclick=()=>{selected=i===selected?-1:i;draw(+range.value)};
    find('.seed-lines').append(b);
    return b;
  });
  function draw(index){
    const t=ticks[index];range.value=index;
    const label='Tick '+fmt(t);
    find('output').textContent=label;
    range.setAttribute('aria-valuetext',label);
    const stage=jumps.findLastIndex(([tick])=>tick<=t);
    buttons.forEach((b,k)=>b.setAttribute('aria-pressed',k===stage));
    const readings=routes.map(r=>seedAt(r,t));
    for(const [i,b] of views.entries()){
      const v=readings[i];
      b.setAttribute('aria-pressed',selected===i);
      b.querySelector('span').textContent=v.status;
      b.querySelector('small').textContent=v.points.length?fmt(Math.round(v.delta))+' units':'';
    }
    paint(readings,selected);
    canvas.setAttribute('aria-label',label+'. '+readings.map((v,i)=>names[i]+', '+v.status).join('. '));
    const r=routes[selected];
    let story=t<8129?'The pollen reaches the same seed parent after three ticks without a grip, eight without cleaning and ten in the original run.':
      t<10045?'All three seeds formed within eleven units of each other. Select a row to follow one journey.':
      t<routes[2].reproduced?'The first sprout is #4086. Its parents could still pollinate each other without a grip. The diamond marks where it sprouted.':
      'In the run without a grip, #4086 produced #4437. Only that branch had a grandchild by tick 12,000. Select a row to see its history.';
    if(r){
      if(r.reproduced<=t)story='#'+r.child+' sprouted at tick '+fmt(r.sprout[0])+' and had its first child '+fmt(r.reproduced-r.sprout[0])+' ticks later. The original pair could still exchange pollen without a grip.';
      else if(r.death<=t)story='#'+r.child+' sprouted at tick '+fmt(r.sprout[0])+' and lived for '+fmt(r.death-r.sprout[0])+' ticks. No offspring had emerged by tick '+fmt(t)+'.';
      else if(r.ended<=t&&r.status==='ruptured')story='At tick '+fmt(r.ended)+', the casing ruptured as it landed at '+(100*r.depth).toFixed(1)+'% of maximum depth. Water entering the casing during the trip had made it less resistant to pressure.';
      else if(r.sprout?.[0]<=t)story='#'+r.child+' sprouted at tick '+fmt(r.sprout[0])+'. The dashed line follows its movement after sprouting.';
      else if(t<r.launch[0])story='Pollen from #2389 is still in transit. Its path before fertilization is excluded from seed travel.';
      else story='The seed formed '+(r.launch[0]-r.start[0])+' ticks after pollen release. It has been drifting for '+fmt(t-r.launch[0])+' ticks.';
    }
    find('[data-caption]').textContent=story;
  }
  function advance(){
    if(!dialog.open)return stop();
    draw(+range.value+1);
    if(+range.value===ticks.length-1)return stop();
    timer=setTimeout(advance,jumps.some(([t])=>t===ticks[+range.value])?1100:60);
  }
  play.onclick=()=>{
    if(timer)return stop();
    if(+range.value===ticks.length-1)draw(0);
    play.textContent='Pause';timer=setTimeout(advance,450);
  };
  range.oninput=()=>{stop();draw(+range.value)};
  new ResizeObserver(()=>{if(dialog.open)draw(+range.value)}).observe(canvas);
  return {stop,reset(){stop();selected=-1;draw(ticks.length-1)}};
}
