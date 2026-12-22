// The scene is the observed continuation of one archive. Both sets of
// measurements come from the same tick in independently replayed worlds.
import { replayAsset } from './replayAsset.mjs';
import { sequence } from './washing.mjs';

export function washFrame(index) {
  if (!Number.isInteger(index) || index < 0 || index >= sequence.length)
    throw Error('Missing wash frame');
  const [tick,x,y,r,u,v,s,dye,activity,food,otherDye,otherActivity,otherFood,cost,flow,reserve,otherReserve]=sequence[index];
  const phase=tick<13296?0:tick<13325?1:tick<13327?2:3;
  let caption;
  if (phase===0) caption='The mouth is coated with dye. While the cells hold on, the chloroplast automatically spends energy to wash a little off each tick.';
  else if (phase===1) caption='At tick 13,296 the ninth wash brought the dye below 0.8. The mouth could feed again, but it still had to touch food.';
  else if (phase===2) caption=tick===13325?
    'The mouth takes its first bite of loose food. In the other run, it touches the same food but takes in nothing.':
    'A second bite brings the total to 4.89 energy. The other mouth touches the food again and still takes in nothing.';
  else caption=tick===13327?
    'Another cell on the parent expires. Storage capacity falls from 500 to 400. Both copies now hold more than will fit.':
    'Both copies lose their excess reserves. Cleaning let the mouth eat, but almost none of the extra energy stayed with the parent.';
  return {tick,phase,caption,cleaner:{x,y,r},mouth:{x:u,y:v,r:s},cost,flow,
    rows:[[dye,otherDye],[activity,otherActivity],[food,otherFood],[reserve,otherReserve]]};
}

function highlight(ctx,site,side,label,color) {
  const {x,y,r}=site;
  const end=side<0?18:582, corner=x+side*(r+34), h=side<0?218:54;
  ctx.beginPath();
  ctx.arc(x,y,r+4,0,2*Math.PI);
  const dy=h-y,dx=corner-x,angle=Math.atan2(dy,dx);
  ctx.moveTo(x+Math.cos(angle)*(r+4),y+Math.sin(angle)*(r+4));
  ctx.lineTo(corner,h);
  ctx.lineTo(end,h);
  ctx.lineJoin='round';
  ctx.strokeStyle='#06121ce6';ctx.lineWidth=5;ctx.stroke();
  ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
  ctx.font='600 19px -apple-system, system-ui, sans-serif';
  const width=ctx.measureText(label).width+20;
  ctx.fillStyle='#08131fef';
  const left=side<0?end:end-width;
  ctx.beginPath();ctx.roundRect(left,h-17,width,34,7);ctx.fill();
  ctx.fillStyle=color;ctx.textBaseline='middle';ctx.fillText(label,left+10,h);
}

export function setupWashStory(dialog,syncClock) {
  const find=s=>dialog.querySelector(s), slider=find('input'), play=find('[data-play]');
  const jumps=[...dialog.querySelectorAll('[data-jump]')];
  const values=[...dialog.querySelectorAll('td')];
  const canvas=find('canvas'),message=find('[data-message]');
  let ctx,sheet,loaded=false,timer;
  const last=sequence.length-1;
  slider.max=last;
  function stop(){
    clearTimeout(timer);
    timer=null;
    play.textContent='Play';
  }
  function draw(i){
    const frame=washFrame(i);
    slider.value=i;
    slider.setAttribute('aria-valuetext','Tick '+frame.tick.toLocaleString('en-US'));
    find('output').textContent='Tick '+frame.tick.toLocaleString('en-US');
    for(const [k,b] of jumps.entries())b.setAttribute('aria-pressed',k===frame.phase);
    find('[data-caption]').textContent=frame.caption;
    find('[data-cost]').textContent=frame.cost.toFixed(2);
    find('[data-flow]').textContent=frame.flow.toFixed(2);
    for(const [row,pair] of frame.rows.entries()) for(const [col,value] of pair.entries()){
      values[row*2+col].textContent=row===1?(value*100).toFixed(2)+'%':value.toFixed(row===0?4:2);
    }
    if(!loaded)return;
    const {width,height}=canvas;
    ctx.drawImage(sheet,i%6*width,Math.floor(i/6)*height,width,height,0,0,width,height);
    highlight(ctx,frame.cleaner,-1,'#1650  Chloroplast','#7ce9c8');
    highlight(ctx,frame.mouth,1,'#1254  Mouth','#ffda87');
  }
  slider.oninput=()=>{stop();draw(+slider.value)};
  for(const b of jumps)b.onclick=()=>{stop();draw(+b.dataset.jump)};
  play.onclick=()=>{
    if(timer)return stop();
    if(+slider.value===last)draw(0);
    play.textContent='Pause';
    // Dwell on the same moments as the chapter buttons. A meal takes
    // only two simulation ticks and would otherwise be hard to read.
    function next(){
      if(!dialog.open)return stop();
      draw(+slider.value+1);
      if(+slider.value>=last)return stop();
      timer=setTimeout(next,[8,38,40].includes(+slider.value)?1800:170);
    }
    timer=setTimeout(next,170);
  };
  dialog.addEventListener('close',()=>{
    stop();
    // The decoded sheet is much larger than the file. Do not keep it
    // alive while the user is running the simulation.
    if(sheet)sheet.onload=sheet.onerror=null;
    sheet=undefined;
    loaded=false;
    ctx?.clearRect(0,0,canvas.width,canvas.height);
  });
  return ()=>{
    stop();
    dialog.showModal();
    syncClock();
    dialog.scrollTop=0;
    draw(0);
    if(sheet)return;
    sheet=new Image();
    message.hidden=false;
    message.textContent='Loading the recording…';
    sheet.onload=()=>{
      ctx??=canvas.getContext('2d');
      if(!ctx)return sheet.onerror();
      loaded=true;
      message.hidden=true;
      draw(+slider.value);
    };
    sheet.onerror=()=>{
      message.textContent='Image unavailable. Both runs’ measurements are still here.';
      sheet=undefined;
    };
    sheet.src=replayAsset('washing.webp').href;
  };
}
