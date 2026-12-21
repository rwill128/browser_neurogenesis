import { CLASP_RULES } from '../full-sim/js/classes/claspGenes.mjs';
import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { seedState } from './seed-state.mjs';
import { snapshotPulses, startSurfacePulses } from './surfacePulses.mjs';
import { drawPulses, involvesPair, STING_COLOR, WASH_COLOR } from './surfaceDraw.mjs';
import { tissueName } from './tissues.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { feedingActivity } from '../full-sim/js/classes/dyeChemistry.mjs';

// Follow the two original individuals through every contact. Sum positive
// and negative transfers separately, including ticks between movie frames.
export function gripMeter(world,a,b) {
  if (!(world.rules>=CLASP_RULES) || a===b) throw Error('Choose two organisms in a world with living grips.');
  let first=true, last, sent=0, received=0, pollinations, seed;
  // Follow the most recent seed these exact two animals made during
  // filming. Read the packed parents, never materialize a dormant embryo.
  function sharedSeed() {
    const d=world.dispersal;
    if (!d?.stats) return;
    if (pollinations!==d.stats.pollinated) {
      pollinations=d.stats.pollinated;
      for (const m of d.motes) {
        if (m.kind!=='seed' || m.journey?.[3]!==world.tick) continue;
        const {parentBodyId:parent,pollenParentId:donor}=seedState(m);
        if ((parent===a && donor===b) || (parent===b && donor===a))
          seed={m,parent,donor};
      }
    }
    if (!seed) return;
    const {m,parent,donor}=seed;
    if (!d.motes.includes(m)) { seed=undefined; return }
    return {parent,donor,x:m.x,y:m.y,release:m.journey[0],fertilized:m.journey[3],landed:!!m.landed};
  }
  function observe() {
    if (first && (!world.living.has(a) || !world.living.has(b))) throw Error('Both animals must be alive at the start.');
    if (!first && last+1!==world.tick) throw Error('Missing grip observation');
    first=false;
    last=world.tick;
    const links=[];
    let out=0, back=0;
    for (const r of world.clasps??[]) {
      const direct=r.a===a && r.b===b;
      if (!direct && !(r.a===b && r.b===a)) continue;
      const flow=direct?r.flow:-r.flow;
      if (flow>0) out+=flow;
      else back-=flow;
      links.push({...r});
    }
    sent+=out; received+=back;
    const shared=sharedSeed();
    return {a,b,links,out,back,sent,received,...(shared && {shared})};
  }
  let prior;
  function center() {
    const p=world.living.get(a)?.getAveragePosition(),q=world.living.get(b)?.getAveragePosition();
    if(!p || !q)return prior;
    const x=prior?nearestImage(p.x,prior.x,world.width):p.x;
    const y=prior?nearestImage(p.y,prior.y,world.height):p.y;
    return prior={x:(x+nearestImage(q.x,x,world.width))/2,y:(y+nearestImage(q.y,y,world.height))/2};
  }
  return {observe,center};
}

// Only install in the recorder's private world. Keep cell identity even
// when the animal sheds an earlier point or loses the mouth entirely.
export function followMouth(world,id,number){
  const body=world.living.get(id), cell=body?.massPoints[number-1];
  if(!(world.rules>=158) || !Number.isSafeInteger(number) || number<1 ||
      cell?.nodeType!==NodeType.EATER || cell.detached)throw Error('Choose a living mouth on the partner in rules 158 or later.');
  const grid=world.state.spatialGrid;
  if('observeFood' in grid)throw Error('A food observer is already active.');
  let total=0, opening, meal;
  grid.observeFood={
    sight(){},
    contact(b,p,particle){
      if(p===cell)opening={particle,tick:world.tick,energy:b.creatureEnergy};
    },
    bite(b,p,particle){
      if(p!==cell)return;
      if(opening?.particle!==particle || opening.tick!==world.tick)throw Error('Missing mouth contact.');
      const credit=b.creatureEnergy-opening.energy;
      opening=undefined;
      if(!(credit>0))return;
      if(meal?.tick!==world.tick)meal={tick:world.tick,credit:0};
      meal.credit+=credit;
      total+=credit;
    },
  };
  return ()=>{
    const alive=world.living.get(id)===body;
    const slot=alive && !cell.detached ? body.massPoints.indexOf(cell) : -1;
    return {slot,total,...(alive && {reserve:body.creatureEnergy,capacity:body.currentMaxEnergy,cells:body.massPoints.length}),
      ...(slot>=0 && {activity:feedingActivity(cell),dye:cell.dyeLoad??0}),
      ...(meal && {meal:{...meal}})};
  };
}

export function gripFilm(source,world,a,b,control,partnerMouth) {
  const meter=gripMeter(world,a,b);
  const mouth=partnerMouth===undefined?null:followMouth(world,b,partnerMouth);
  if(typeof world.step==='function')startSurfacePulses(world);
  function observe(){
    const row=meter.observe();
    const pulses=(world.surfacePulses??snapshotPulses(world))?.filter(r=>involvesPair(r,row));
    if(pulses?.length)row.pulses=pulses;
    if(mouth)row.mouth=mouth();
    return row;
  }
  const film=document.createElement('canvas');
  const w=film.width=source.width,h=film.height=source.height;
  const ctx=film.getContext('2d'),scale=Math.min(w/960,h/600);
  const gold='#ffcd7e', mint='#76f3ce', ink='rgba(6,15,29,.92)';
  let side,vertical;
  function rect(x,y,width,height,r=10) {
    ctx.fillStyle=ink;
    ctx.beginPath();ctx.roundRect(x,y,width,height,r);ctx.fill();
  }
  function text(str,x,y,color,size=16){
    ctx.fillStyle=color;
    ctx.font='600 '+size+'px system-ui';
    ctx.fillText(str,x,y);
  }
  function draw(view,row){
    ctx.drawImage(source,0,0);
    ctx.save();
    ctx.translate(w/2,h/2);ctx.scale(scale,scale);
    ctx.textAlign='center';ctx.textBaseline='middle';
    const pos=p=>[(nearestImage(p.x,view.x,world.width)-view.x)*view.z/scale,
      (nearestImage(p.y,view.y,world.height)-view.y)*view.z/scale];
    // Label the outside of each body. Keep the two contact faces visible.
    function tag(id,color,s){
      const body=world.living.get(id);
      if(!body)return;
      const [x,y]=pos(body.getAveragePosition());
      if(Math.abs(x)>w/scale/2||Math.abs(y)>h/scale/2)return;
      if(side===undefined) {
        side=x>=0?1:-1;
        vertical=y>=0?1:-1;
      }
      const ty=s*vertical*Math.min(174,Math.abs(y)+82);
      // Use an actual cell as the pin, even on a crescent whose centre
      // of mass falls in the water or on a third creature.
      let px=x,py=y,best=Infinity;
      for(const cell of body.massPoints){
        if(cell.detached)continue;
        const [u,v]=pos(cell.pos),d=(x-u)**2+(y-v)**2;
        if(d<best){best=d;px=u;py=v}
      }
      const cleaning=row.links.some(r=>(id===r.a?r.scrubB:r.scrubA)>0);
      const stinging=row.pulses?.some(r=>r.a===id && r.sting && r.tick===world.tick);
      const label='#'+id+(cleaning && stinging?'  ·  Stinging + cleaning':cleaning?'  ·  Cleaning':stinging?'  ·  Stinging':'');
      ctx.font='600 17px system-ui';
      const width=ctx.measureText(label).width+28;
      const tx=s*side*Math.min(385,w/(2*scale)-width/2-8,Math.max(232,Math.abs(x)+125));
      ctx.strokeStyle=color;ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(px,py);ctx.stroke();
      ctx.beginPath();ctx.arc(px,py,3.5,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      rect(tx-width/2,ty-16,width,32,9);
      text(label,tx,ty,color,17);
    }
    // Outer arcs identify the two real endpoints even when other animals
    // overlap the pair. Keep the tissue and moving transfer pulse visible.
    for (const r of row.links) {
      for (const [id,i] of [[r.a,r.i],[r.b,r.j]]) {
        const cell=world.living.get(id)?.massPoints[i];
        if (!cell) continue;
        const [x,y]=pos(cell.pos), radius=cell.radius*view.z/scale+3;
        ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);
        ctx.strokeStyle=ink;ctx.lineWidth=4;ctx.stroke();
        ctx.strokeStyle=id===a?gold:mint;ctx.lineWidth=2;ctx.stroke();
      }
    }
    // Put the chemical marks over the ownership rings. Otherwise a wash
    // is hidden precisely when its grip is active.
    if(row.pulses){
      ctx.save();
      ctx.resetTransform();
      drawPulses(ctx,world,view,row.pulses,row);
      ctx.restore();
    }
    tag(a,gold,1);tag(b,mint,-1);
    const n=row.links.length;
    const header='Tick '+world.tick.toLocaleString('en-US')+'   ·   '+(n?n+' grip'+(n===1?'':'s'):'No grip');
    const top=28-h/(2*scale),bottom=h/(2*scale)-54;
    rect(-114,top-16,228,32);
    text(header,0,top,'#e9f2ff',15);
    if(row.mouth){
      const {slot,activity,total,meal,reserve,capacity,cells}=row.mouth;
      const x0=w/(2*scale)-151;
      const age=meal?world.tick-meal.tick:Infinity;
      const label=slot<0?'Mouth lost':activity===0?'Inactive':activity<.01?'Below 1%':Math.round(activity*100)+'% active';
      rect(x0-139,top-16,278,capacity?85:58);
      text('#'+b+' mouth  ·  '+label,x0,top,mint,15);
      text('Loose food   +'+total.toFixed(2)+' energy',x0,top+24,age<12?gold:'#e9f2ff',15);
      if(capacity)text(cells+' cells   ·   '+reserve.toFixed(1)+' / '+capacity.toFixed(0)+' stored',
        x0,top+49,reserve>capacity?'#ff98a4':'#bdcbde',14);
      if(slot>=0){
        const p=world.living.get(b).massPoints[slot];
        const [x,y]=pos(p.pos),radius=p.radius*view.z/scale+14;
        ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);
        ctx.strokeStyle=ink;ctx.lineWidth=6;ctx.stroke();
        ctx.strokeStyle='#fff';ctx.lineWidth=1.4;ctx.stroke();
        if(activity>0){
          ctx.beginPath();ctx.arc(x,y,radius,-Math.PI/2,Math.PI*(2*activity-.5));
          ctx.strokeStyle=mint;ctx.lineWidth=4;ctx.stroke();
        }
        if(age<12){
          ctx.globalAlpha=1-age/12;
          ctx.beginPath();ctx.arc(x,y,radius+4+age,0,2*Math.PI);
          ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.stroke();
          ctx.globalAlpha=1;
        }
      }
    }
    if(control || row.mouth){
      rect(-w/(2*scale)+12,top-16,256,32);
      text(control==='apart'?'Control · No grip':control==='unclean'?'Control · No cleaning':
        control==='closed'?'Control · Closed pores':control?'Control · Grip only':'Normal · Cleaning enabled',
        -w/(2*scale)+140,top,'#ffcd7e',15);
    }
    if(row.shared) {
      const [x,y]=pos(row.shared), color='#f4bfff';
      const label=row.shared.landed?'Shared seed landed':'Shared seed';
      const ty=top+38;
      const tx=x>0?-156:156;
      if (Math.abs(x)<w/scale/2 && Math.abs(y)<h/scale/2) {
        ctx.beginPath();ctx.arc(x,y,12,0,2*Math.PI);
        ctx.strokeStyle=ink;ctx.lineWidth=4;ctx.stroke();
        ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
        const d=Math.hypot(tx-x,ty-y);
        if(d>12) {
          ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(x+12*(tx-x)/d,y+12*(ty-y)/d);
          ctx.lineWidth=1.2;ctx.stroke();
        }
        rect(tx-86,ty-15,172,30,8);
        text(label,tx,ty,color,15);
      }
    }
    const total=row.sent+row.received;
    if(row.pulses){
      const sting=row.pulses.findLast(r=>r.sting);
      const wash=row.pulses.findLast(r=>r.clean);
      const site=(id,i)=>'#'+id+' '+tissueName(world.living.get(id).massPoints[i])+' '+(i+1);
      const label=(r,title,y,color)=>{
        const legend=site(r.a,r.i)+'   →   '+site(r.b,r.j);
        const age=world.tick-r.tick;
        text(title,-209,y,color,16);
        text(legend,27,y,'#ecf7ff',15);
        text(age?'−'+age+'t':'Now',239,y,age?'#98aec6':color,14);
      };
      const mid=total ? bottom-79 : bottom+4, offset=sting && wash ? 15 : 0;
      rect(-292,mid-22-offset,584,44+2*offset,13);
      if(sting) label(sting,'Venom in',mid-offset,STING_COLOR);
      if(wash) label(wash,wash.venomRemoved?'Venom out':'Surface wash',mid+offset,WASH_COLOR);
    }
    if(total>0) {
      rect(-292,bottom-35,584,74,15);
      const units=v=>v>0 && v<.01?'<0.01':v.toFixed(2);
      const active=row.out>0 && row.back>0?'Both sending':row.out>0?'#'+a+' sending':
        row.back>0?'#'+b+' sending':'No flow';
      text(active+' now     ·     Grip transfers since the first frame',0,bottom-15,'#e5edf8',14);
      text('#'+a+'   →   #'+b+'     '+units(row.sent),-138,bottom+10,gold,18);
      text('#'+b+'   →   #'+a+'     '+units(row.received),138,bottom+10,mint,18);
      const k=530*row.sent/total;
      ctx.fillStyle=gold;ctx.fillRect(-265,bottom+28,k,3);
      ctx.fillStyle=mint;ctx.fillRect(-265+k,bottom+28,530-k,3);
    }
    ctx.restore();
    return film;
  }
  return {...meter,observe,draw};
}
