import {decodeAnglePlate} from './anglePlate.mjs';

const tau=Math.PI*2, sky='#91d7ff', red='#ff526d', dark='#061321';
const scale=14;
const pretty=n=>n.toLocaleString('en-US');
const amount=x=>x>0&&x<.01?'<0.01':x.toFixed(2);
function disk(c,x,y,r,fill,rim,width=1.5){
  c.beginPath();c.arc(x,y,r,0,tau);
  if(fill){c.fillStyle=fill;c.fill()}
  if(rim){c.lineWidth=width;c.strokeStyle=rim;c.stroke()}
}
function line(c,a,b,color,width){
  c.beginPath();c.moveTo(...a);c.lineTo(...b);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function organ(c,[x,y],site,power){
  const r=site.r*scale;
  const color=site.color;
  const glass=c.createRadialGradient(x-6,y-8,2,x,y,r);
  glass.addColorStop(0,'#30718c');glass.addColorStop(.81,'#122a47');glass.addColorStop(1,'#315778');
  disk(c,x,y,r,glass,'#79aec4');
  disk(c,x,y,r-3,null,'#061d30');
  c.save();c.translate(x,y);
  if(site.role==='Eye'){
    c.globalAlpha=.18+.82*power;
    disk(c,0,0,r*.72,sky,'#c4ecff');
    disk(c,0,0,r*.53,'#176a98');
    disk(c,0,0,r*.41,'#021424');
    disk(c,-4,-6,3.2,'white');
  }else if(site.role==='Fang'){
    disk(c,0,0,r*.69,'#a41d46',color);
    for(const x of [-8,0,8])line(c,[x+3,-5],[x-3,5],'#ffdacb',3.3);
  }else if(site.role==='Thorn'){
    disk(c,0,0,r*.68,color);
    c.beginPath();c.moveTo(0,-13);c.lineTo(7,0);c.lineTo(0,13);c.lineTo(-7,0);
    c.fillStyle='#3f2e51';c.fill();
  }else{
    for(const i of [-1,1]){
      c.beginPath();c.arc(0,0,13,i*Math.PI/2-1.15,i*Math.PI/2+1.15);
      c.strokeStyle=color;c.lineWidth=3;c.stroke();
    }
    disk(c,0,0,6,'#f9b078');
  }
  c.restore();
}

// Every rendered pose is a measured tick. The free projection can extend
// into the eye. Draw only the part up to the first tangent in that case.
export function drawSocket(c,plate,f,compact=false){
  c.setTransform(2,0,0,2,0,0);
  const background=c.createRadialGradient(167,103,8,167,103,174);
  background.addColorStop(0,'#123144');background.addColorStop(1,'#06111f');
  c.fillStyle=background;c.fillRect(0,0,320,224);
  c.lineCap=c.lineJoin='round';
  const xy=([x,y])=>[178+x*scale,112+y*scale];
  const points=f.cells.map(xy),eye=points[0],base=points[1];
  for(const [a,b] of plate.links){
    line(c,points[a-4],points[b-4],'#406780',22);
    line(c,points[a-4],points[b-4],'#1a3953',19);
    line(c,points[a-4],points[b-4],'#83bbce',2);
  }
  const end=f.stop??f.tip, tip=xy([end.x,end.y]);
  line(c,base,tip,'#450e23',2*f.tip.r*scale+3);
  line(c,base,tip,'#e94461',2*f.tip.r*scale);
  line(c,base,tip,'#ff9c94',4);
  plate.sites.forEach((site,i)=>organ(c,points[i],site,f.activity));
  if(f.loss){
    const angle=Math.atan2(f.hit.y-f.cells[0][1],f.hit.x-f.cells[0][0]);
    c.save();c.translate(...eye);c.rotate(angle);
    c.beginPath();c.arc(0,0,28,.24,tau-.24);
    c.lineWidth=3.4;c.strokeStyle=red;c.stroke();
    c.restore();
  }
  if(f.hit)disk(c,...xy([f.hit.x,f.hit.y]),f.loss?5:3.5,f.loss?'#fff4c0':'#abd7ef',f.loss?red:dark,2);
  // Keep annotations on the outside of the four cells as they rotate.
  c.textBaseline='middle';
  plate.sites.forEach(({role,slot,color,r},i)=>{
    const [x,y]=points[i], left=i===3, sign=left?-1:1;
    const anchor=left?9:310;
    const label=compact?role:role+' '+slot;
    c.font='600 '+(compact?(left?16:19):13)+'px system-ui, sans-serif';
    c.textAlign=left?'left':'right';
    c.fillStyle=color;c.fillText(label,anchor,y);
    const inner=anchor-sign*(c.measureText(label).width+7);
    if(sign*(inner-x)>r*scale+6)line(c,[x+sign*(r*scale+4),y],[inner,y],color+'99',1);
  });
}

function timeline(c,frames,index){
  c.setTransform(2,0,0,2,0,0);
  c.clearRect(0,0,320,40);
  const x=i=>12+296*i/(frames.length-1);
  c.lineCap='butt';
  for(let i=0;i<frames.length;i++)if(frames[i].loss)
    line(c,[x(i),36],[x(i),30-Math.min(7,frames[i].loss)],red,1);
  c.beginPath();
  for(let i=0;i<frames.length;i++)c.lineTo(x(i),5+21*(1-frames[i].activity));
  c.strokeStyle=sky;c.lineWidth=1.8;c.stroke();
  line(c,[x(index),1],[x(index),39],'#fff',1);
  disk(c,x(index),5+21*(1-frames[index].activity),3.5,'#fff',dark);
}

function pane(figure){
  const find=s=>figure.querySelector(s);
  const [pose,history]=[...figure.querySelectorAll('canvas')].map(el=>el.getContext('2d'));
  const title=find('figcaption span'), event=find('.angle-event'), power=find('b'), sum=find('.angle-sum');
  return (plate,arm,index)=>{
    const f=arm.frames[index];
    title.textContent=(arm.angle*180/Math.PI).toFixed(1).replace('-','−')+'°';
    drawSocket(pose,plate,f,pose.canvas.clientWidth<245);
    timeline(history,arm.frames,index);
    event.dataset.event=f.loss?'injury':f.contact?'touch':'clear';
    event.textContent=f.loss?amount(f.loss)+' lost now':f.contact?'Touch · no loss':'Tip clear';
    power.textContent=Math.round(f.activity*100)+'%';
    sum.textContent=pretty(f.count)+(f.count===1?' hit':' hits')+' · '+amount(f.total)+' lost';
  };
}

export function angleCaption(plate,key,tick){
  const {original}=plate.arms;
  if(tick===plate.last)return 'Over 375 ticks the eye took '+original.frames.at(-1).count+' injuries in the original and '+
    plate.arms[key].frames.at(-1).count+' in this replay. The animal survived in both worlds.';
  if(tick<original.firstHit)return 'The original tip already touches the eye. The red marks below the blue power line show when contact actually drains energy.';
  if(tick===original.firstHit)return 'The first loss comes after 13 ticks of contact. The eye still has enough energy to work at full power.';
  if(tick===original.minimum)return 'The original eye is at its weakest. It can recover as energy flows in through its joints, even while the fang keeps hitting it.';
  if(key==='observed')return 'The angle from #7836 still puts the eye in reach. A change of angle can work differently on another body.';
  return 'Each red mark is a loss. The blue line shows eye power over time. The totals count injuries through the selected tick.';
}

export function setupAngleReplay(dialog,syncClock){
  const find=s=>dialog.querySelector(s),slider=find('input'),play=find('[data-play]');
  const output=find('output'),caption=find('[data-caption]'),message=find('[data-message]'),study=find('[data-study]');
  const arms=[...dialog.querySelectorAll('[data-arm]')],jumps=[...dialog.querySelectorAll('[data-jump]')];
  let plate,panes,timer,request,key;
  const resize=new ResizeObserver(()=>{if(plate&&dialog.open)show(+slider.value)});
  function stop(){
    clearTimeout(timer);timer=undefined;
    play.textContent='Play';
  }
  function show(tick){
    slider.value=tick;
    output.textContent='Tick '+pretty(tick);
    for(const button of arms)button.setAttribute('aria-pressed',button.dataset.arm===key);
    for(const button of jumps)button.setAttribute('aria-pressed',button.value===String(tick));
    panes[0](plate,plate.arms.original,tick-plate.first);
    panes[1](plate,plate.arms[key],tick-plate.first);
    caption.textContent=angleCaption(plate,key,tick);
  }
  slider.oninput=()=>{stop();show(+slider.value)};
  for(const button of arms)button.onclick=()=>{key=button.dataset.arm;show(+slider.value)};
  for(const button of jumps)button.onclick=()=>{stop();show(+button.value)};
  play.onclick=()=>{
    if(timer!==undefined)return stop();
    if(+slider.value===plate.last)show(plate.first);
    play.textContent='Pause';
    function next(){
      if(!dialog.open||!plate)return stop();
      show(+slider.value+1);
      if(+slider.value===plate.last)return stop();
      timer=setTimeout(next,50);
    }
    timer=setTimeout(next,50);
  };
  dialog.addEventListener('close',()=>{
    stop();request?.abort();resize.disconnect();plate=undefined;study.hidden=true;
  });
  return async ()=>{
    dialog.showModal();
    syncClock();dialog.scrollTop=0;
    message.hidden=false;
    message.textContent='Loading both recordings…';
    const controller=request=new AbortController();
    try{
      const response=await fetch(new URL('./anglePlate.json',import.meta.url),{signal:controller.signal});
      if(!response.ok)throw Error('Recording unavailable');
      const data=await response.json();
      if(!dialog.open || controller!==request)return;
      plate=decodeAnglePlate(data);
      key='plus';
      panes??=[...dialog.querySelectorAll('figure')].map(pane);
      for(const b of jumps)b.value=b.dataset.jump==='last'?plate.last:plate.arms.original[b.dataset.jump];
      message.hidden=true;study.hidden=false;
      show(plate.arms.original.minimum);
      resize.observe(study);
    }catch{
      if(!controller.signal.aborted){
        study.hidden=true;
        message.hidden=false;
        message.textContent='The fang recordings could not load. Close this comparison and open it again to retry.';
      }
    }
  };
}
