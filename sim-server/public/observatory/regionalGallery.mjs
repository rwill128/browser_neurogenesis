import { regionalForms } from './regionalForms.mjs';
import { tissueColor, nodeNames, thornColor } from './tissues.mjs';

const count=n=>n.toLocaleString('en-US');
function make(tag,cls,value){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(value!=null)node.textContent=value;
  return node;
}

// All thumbnails on a page share this transform, including any earlier
// page in the comparison. Give even very small animals a legible centre.
export function drawForm(canvas,body,scale){
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  canvas.width=canvas.height=240;
  ctx.setTransform(2,0,0,2,120,120);
  const point=i=>body.points[i];
  ctx.beginPath();
  for(const [i,j] of body.links){
    const p=point(i),q=point(j);
    ctx.moveTo(p.x*scale,p.y*scale);ctx.lineTo(q.x*scale,q.y*scale);
  }
  ctx.strokeStyle='#78a1b5';ctx.lineWidth=1.35;ctx.stroke();
  const dot=(x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2)};
  for(const p of body.points){
    const x=p.x*scale,y=p.y*scale,r=Math.max(1.2,p.radius*scale);
    dot(x,y,r);
    ctx.fillStyle=p.color;ctx.strokeStyle='#020e1b';ctx.lineWidth=.95;
    ctx.fill();ctx.stroke();
    if(r<3.3)continue;
    if(p.role===1 || p.role===6){
      dot(x,y,r*.55);
      ctx.fillStyle='#091628';ctx.fill();
    }
    dot(x-r*.25,y-r*.29,r*.18);
    ctx.fillStyle='#ffffff88';ctx.fill();
  }
}

function anatomy(body){
  const totals=new Map();
  for(const p of body.points)totals.set(p.name,(totals.get(p.name)??0)+1);
  const tissues=Array.from(totals,([name,n])=>name+' × '+n).join(', ');
  const links=body.links.length;
  return links+(links===1?' spring':' springs')+' · '+tissues;
}

function strip(area,snapshot,saved,scale,recorded){
  const row=make('section','forms-row'+(saved?' forms-old':''));
  const title=make('div','forms-area');
  if(saved!=null)title.append(make('span','', 'Tick '+count(snapshot.tick)));
  title.append(make('h3','',area.name),make('b','',count(area.count)+' living'));
  if(area.count)title.append(make('small','','Median '+area.median+' cell'+(area.median===1?'':'s')));
  row.append(title);
  if(!area.count)row.append(make('span','empty-region','No living residents at this tick'));
  const list=make('div','forms-list');
  for(const body of area.samples){
    const inspectable=!saved || recorded;
    const card=make(inspectable?'button':'div','form-sample');
    const info='#'+body.id+' · '+body.count+(body.count===1?' cell':' cells')+' · '+anatomy(body);
    if(inspectable){
      card.type='button';
      card.dataset.follow=body.id;
      card.dataset.tick=snapshot.tick;
      card.setAttribute('aria-label','Inspect '+info+' in '+area.name+' at tick '+snapshot.tick);
    }
    card.title=info+' · Tick '+count(snapshot.tick);
    if(!inspectable)card.setAttribute('aria-label',card.title);
    const pic=make('canvas');
    pic.setAttribute('aria-hidden','true');
    drawForm(pic,body,scale);
    card.append(pic,make('span','', '#'+body.id));
    list.append(card);
  }
  if(area.count)row.append(list);
  return row;
}

export function regionalGallery(dialog,{current,syncClock,seek,select}){
  const find=key=>dialog.querySelector('[data-forms-'+key+']');
  const a=find('a'),b=find('b'),nav=find('nav'),list=find('list'),save=find('save');
  let pinned=null,snapshot=null,comparison=false,salt=0,page=0;
  const legend=find('legend');
  const key=nodeNames.map((name,i)=>[name,tissueColor(i)]);
  key.push(['Thorn',thornColor({})],['Venomous thorn',thornColor({venomStock:1})]);
  for(const [name,color] of key){
    const item=make('span','',name);
    item.style.setProperty('--tissue',color);
    legend.append(item);
  }
  function choices(w){
    const items=w.regions.areas.map(r=>new Option(r.name,r.id));
    a.replaceChildren(new Option('All populated regions',''),...items);
    b.replaceChildren(new Option('Add second region',''),...items.map(x=>x.cloneNode(true)));
  }
  function show(){
    const w=current();
    if(!w || !dialog.open)return;
    const saved=comparison?pinned:null;
    const ids=saved?saved.regions.map(r=>r.id):a.value===''?undefined:
      [a.value,b.value].filter(Boolean).map(Number);
    snapshot=regionalForms(w,{page:saved?0:page,salt:saved?saved.salt:salt,ids});
    if(!saved)page=snapshot.page;
    const {tick,regions,total,pages,size}=snapshot;
    const max=Math.max(snapshot.width,snapshot.height,saved?.width??0,saved?.height??0,1);
    const scale=106/max;
    const rows=[];
    for(const [i,area] of regions.entries()){
      if(saved)rows.push(strip(saved.regions[i],saved,true,scale,w.recorded));
      rows.push(strip(area,snapshot,saved?false:null,scale));
    }
    list.replaceChildren(...rows);
    if(!rows.length)list.append(make('p','forms-empty','No living organisms in this world.'));
    find('headline').textContent='Seed '+w.seed+'   ·   Tick '+count(tick)+'   ·   '+count(snapshot.population)+' living';
    nav.hidden=pages<2;
    find('prev').disabled=page===0;
    find('next').disabled=page>=pages-1;
    find('page').textContent=(page*size+1)+'–'+Math.min(total,(page+1)*size)+' of '+total;
    const unit=10**Math.floor(Math.log10(max/2));
    find('ruler').hidden=!rows.length || !snapshot.width&&!saved?.width;
    const distance=unit*(unit*5<=max/2?5:unit*2<=max/2?2:1);
    const ruler=find('ruler');
    ruler.textContent=distance+' units';
    ruler.style.setProperty('--ruler',(distance*scale/120*100)+'%');
    find('shuffle').disabled=!!saved||!total;
    // A saved sample can cover a different set of regions than the
    // current choices. Avoid showing those choices over the saved rows.
    a.hidden=b.hidden=!!saved;
    b.disabled=a.value==='';
    save.textContent=pinned?'Clear saved sample':'Keep sample';
    save.disabled=!pinned&&!total;
    const toggle=find('compare');
    toggle.hidden=!pinned;
    if(pinned){
      toggle.disabled=!saved && pinned.tick===tick;
      toggle.textContent=saved?'Current only':'Compare with tick '+count(pinned.tick);
    }
    const compareHint=w.recorded?'Gold rows show the saved sample. Select a body to visit its recorded tick.':
      'Gold rows show the saved sample. Select a current body to inspect it.';
    find('hint').textContent=saved?compareHint:
      pinned?'Sample kept for this session. Return at another tick to compare.':
        'Up to eight per region at one scale. Medians include every resident. Select a body to inspect it.';
    list.scrollTop=0;
  }
  async function open(pair){
    if(!current())return;
    dialog.showModal();
    await syncClock();
    if(!dialog.open || !current())return;
    comparison=!pair && !!pinned && pinned.tick!==current().tick;
    if(!a.options.length)choices(current());
    if(pair){
      a.value=pair[0];
      b.value=pair[1];
      a.onchange();
      return;
    }
    show();
  }
  a.onchange=()=>{
    if(!a.value || a.value===b.value)b.value='';
    page=0;
    for(const option of b.options)option.disabled=option.value!=='' && option.value===a.value;
    show();
  };
  b.onchange=()=>{page=0;show()};
  find('next').onclick=()=>{page++;show()};
  find('prev').onclick=()=>{page--;show()};
  find('shuffle').onclick=()=>{salt++;show()};
  save.onclick=()=>{
    pinned=pinned?null:snapshot;
    comparison=false;
    show();
  };
  find('compare').onclick=()=>{comparison=!comparison;show()};
  list.onclick=async e=>{
    const button=e.target.closest('button[data-follow]');
    if(!button || !snapshot)return;
    const id=Number(button.dataset.follow),tick=Number(button.dataset.tick);
    const sample=tick===snapshot.tick?snapshot:comparison&&pinned;
    if(!sample || sample.tick!==tick || !sample.regions.some(area=>area.samples.some(body=>body.id===id)))return;
    if(current().recorded){
      const before=snapshot;
      find('hint').textContent='Opening tick '+count(tick)+'…';
      const opened=await seek(tick);
      if(before!==snapshot || !dialog.open)return;
      if(!opened){find('hint').textContent='Could not open this recorded tick.';return}
    }
    const b=current().living.get(id);
    if(!b){show();find('hint').textContent='That organism has died. The sample has been refreshed.';return}
    dialog.close();
    select(b);
  };
  dialog.addEventListener('close',()=>{snapshot=null;list.replaceChildren()});
  return {open,reset(){
    if(dialog.open)dialog.close();
    pinned=snapshot=null;comparison=false;page=salt=0;
    a.replaceChildren();b.replaceChildren();
  }};
}
