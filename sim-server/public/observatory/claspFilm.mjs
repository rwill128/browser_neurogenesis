import { startFieldForces, snapshotForces, readForces } from './fieldForces.mjs';
import { drawFields } from './fieldDraw.mjs';
import { fieldLabels } from './fieldView.mjs';
import { CLASP_RULES } from '../full-sim/js/classes/claspGenes.mjs';
import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { gripSeeds, seedLabels } from './gripSeeds.mjs';
import { drawThornHits } from './thornDraw.mjs';
import { startThornHits, snapshotThornHits } from './thornHits.mjs';
import { PULSE_TICKS, snapshotPulses, startSurfacePulses, mutualWashes, washedMaterials } from './surfacePulses.mjs';
import { cleanerWoundLabels, drawPulses, involvesPair, STING_COLOR, WASH_COLOR } from './surfaceDraw.mjs';
import { tissueName } from './tissues.mjs';
import { washPercent } from './washDye.mjs';
import { idlePatch } from './washStatus.mjs';
import { gripBalance } from '../full-sim/js/engine/gripBalance.mjs';
import { transferSites } from './claspView.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { feedingActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { drawGripRoutes, shadeGripSurroundings, gripColors } from './gripArrows.mjs';

// Follow the two original individuals through every contact. Sum positive
// and negative transfers separately, including ticks between movie frames.
export function gripMeter(world,a,b) {
  if (!(world.rules>=CLASP_RULES) || a===b) throw Error('Choose two organisms in a world with living grips.');
  let first=true, last, sent=0, received=0;
  const seeds=gripSeeds(world,a,b);
  let nextId, newborns=[];
  // Only a stepped, private world has admission provenance and a monotonic
  // ID cursor. A packed display cannot prove a child was born on this tick.
  function births(){
    const next=world.state?.nextSoftBodyId;
    if(!Number.isSafeInteger(next))return;
    if(nextId!=null)for(let id=nextId;id<next;id++){
      const child=world.living.get(id);
      if(!child || child.observation?.tick!==world.tick)continue;
      seeds.admitted(id,child);
      if(child.observation.journey)continue;
      const parent=child.parentBodyId;
      if(parent===a || parent===b)newborns.push({id,parent,tick:world.tick});
    }
    nextId=next;
    if(!newborns.length)return;
    newborns=newborns.filter(c=>world.tick-c.tick<48 && world.living.has(c.id));
    if(newborns.length)return newborns.slice();
  }
  function observe() {
    if (first && (!world.living.has(a) || !world.living.has(b))) throw Error('Both animals must be alive at the start.');
    if (!first && last+1!==world.tick) throw Error('Missing grip observation');
    first=false;
    last=world.tick;
    const links=[];
    let out=0, back=0, single;
    for (const r of world.clasps??[]) {
      const direct=r.a===a && r.b===b;
      if (!direct && !(r.a===b && r.b===a)) continue;
      const flow=direct?r.flow:-r.flow;
      if (flow>0) out+=flow;
      else back-=flow;
      links.push({...r});
      single=r;
    }
    sent+=out; received+=back;
    const children=births();
    const idle=links.length===1 && idlePatch(world,single,gripBalance(single,world.tick));
    return {a,b,links,out,back,sent,received,...seeds.observe(),...(children && {children}),...(idle && {idle})};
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
export function followMouth(world,id,number,first=world.tick){
  const body=world.living.get(id), cell=body?.massPoints[number-1];
  if(!(world.rules>=158) || !Number.isSafeInteger(number) || number<1 ||
      cell?.nodeType!==NodeType.EATER || cell.detached)throw Error('Choose a living mouth on the partner in rules 158 or later.');
  const grid=world.state.spatialGrid;
  if('observeFood' in grid||'observeSeedBite' in grid)throw Error('A food observer is already active.');
  let total=0, opening, meal, target, seed, lastCell;
  // Stay with the first seed bitten by this mouth during filming. A
  // second eater may be a different cell, relative or bystander.
  grid.observeSeedBite=(eater,p,m,child,tick,gain,match,power)=>{
    if(tick<first)return;
    if(!target&&p===cell){
      target=m;
      seed={start:tick,initial:child.creatureEnergy+gain,parent:child.parentBodyId,
        donor:child.pollenParentId,formed:m.journey?.[3],portions:new Map()};
    }
    if(m!==target)return;
    const key=eater.id;
    lastCell=p;
    seed.last={tick,id:key,slot:eater.massPoints.indexOf(p),gain,match,power};
    seed.portions.set(key,(seed.portions.get(key)??0)+gain);
    seed.remaining=child.creatureEnergy;
  };
  grid.observeFood={
    sight(){},
    contact(b,p,particle){
      if(p===cell && world.tick>=first)opening={particle,tick:world.tick,energy:b.creatureEnergy};
    },
    bite(b,p,particle){
      if(p!==cell || world.tick<first)return;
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
      ...(seed && {seed:{...seed,last:{...seed.last},portions:[...seed.portions],
        activeSlot:world.tick===seed.last.tick ? world.living.get(seed.last.id)?.massPoints.indexOf(lastCell)??-1 : -1,
        ...(seed.remaining>0 && world.dispersal.motes.includes(target) && {x:target.x,y:target.y})}}),
      ...(meal && {meal:{...meal}})};
  };
}

// Local recorder only. The ordinary bite ledger omits a resting touch and
// an attacker that cannot feed. Keep those distinct from armor absorbing
// a load. No energy or shell changes are inferred from overlaps on screen.
export function followTeeth(world,a,b){
  const grid=world.state.spatialGrid;
  if('observeLoad' in grid)throw Error('A tooth observer is already active.');
  const member=id=>id===a || id===b;
  let tick,contacts;
  grid.observeLoad=(actor,other,p,q,tooth,load,before,after,paid)=>{
    if(!member(actor.id) && !member(other.id))return;
    if(world.tick!==tick){tick=world.tick;contacts=[]}
    contacts.push({attacker:actor.id,victim:other.id,i:actor.massPoints.indexOf(p),j:other.massPoints.indexOf(q),
      work:load?.work??0,wear:load?.patch?before-after:0,paid});
  };
  return ()=>world.tick===tick?contacts:undefined;
}

// Report the strongest outcome within each group on this exact tick.
// The complete ordered list remains in the frame for replay comparisons.
export function contactLabels({a,b,fangs}){
  const member=id=>id===a || id===b;
  const best=[];
  for(const r of fangs??[]){
    const group=member(r.attacker)&&member(r.victim)?0:1, prior=best[group];
    if(!prior || (r.paid-prior.paid || r.wear-prior.wear || r.work-prior.work)>0)best[group]=r;
  }
  return best.flatMap(r=>{
    const source='#'+r.attacker,target='#'+r.victim;
    if(r.paid>0)return [{label:source+' bit '+target,color:'#ff9b89'}];
    if(r.wear>0)return [{label:source+' wore down '+target+'’s armor',color:'#92caff'}];
    if(r.work>0)return [{label:source+' struck '+target+' · no intake',color:'#cbd8e4'}];
    return [{label:source+' touched '+target+' · no impact',color:'#a7bbd0'}];
  });
}

export function gripFilm(source,world,a,b,control,partnerMouth,teeth=false,first=world.tick) {
  const meter=gripMeter(world,a,b);
  const mouth=partnerMouth===undefined?null:followMouth(world,b,partnerMouth,first);
  const fangs=teeth && typeof world.step==='function' && followTeeth(world,a,b);
  if(typeof world.step==='function'){
    startThornHits(world);
    startSurfacePulses(world);
    startFieldForces(world);
  }
  function observe(){
    const row=meter.observe();
    const path=transferSites(world,row.links,a,b);
    if(path)row.transfer=path;
    const pulses=(world.surfacePulses??snapshotPulses(world))?.filter(r=>involvesPair(r,row));
    if(pulses?.length)row.pulses=pulses;
    const hits=(world.thornHits??snapshotThornHits(world))?.filter(r=>involvesPair(r,row));
    if(hits?.length)row.thornHits=hits;
    const data=world.fieldForces??readForces(snapshotForces(world),world,Number.MAX_SAFE_INTEGER);
    const forces=data?.filter(r=>involvesPair(r,row));
    if(forces?.length)row.fieldForces=forces;
    if(mouth)row.mouth=mouth();
    if(fangs)row.fangs=fangs();
    return row;
  }
  const film=document.createElement('canvas');
  const w=film.width=source.width,h=film.height=source.height;
  const ctx=film.getContext('2d'),scale=Math.min(w/960,h/600);
  const [gold,mint]=gripColors, ink='rgba(6,15,29,.92)';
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
  function draw(view,row,biteFlow,drawBites){
    ctx.drawImage(source,0,0);
    shadeGripSurroundings(ctx,world,view,row,source);
    if(biteFlow)drawBites(ctx,world,view,biteFlow,null);
    ctx.save();
    ctx.translate(w/2,h/2);ctx.scale(scale,scale);
    ctx.textAlign='center';ctx.textBaseline='middle';
    const pos=p=>[(nearestImage(p.x,view.x,world.width)-view.x)*view.z/scale,
      (nearestImage(p.y,view.y,world.height)-view.y)*view.z/scale];
    // Label the outside of each body. Keep the two contact faces visible.
    const labels=fieldLabels(row,row);
    const bite=row.pulses?.filter(r=>r.bite && r.bite.tick<=world.tick && r.bite.tick>world.tick-PULSE_TICKS)
      .sort((x,y)=>y.bite.tick-x.bite.tick)[0];
    const woundLabels=bite && cleanerWoundLabels(bite.bite);
    const hit=!bite && (row.thornHits?.findLast(r=>r.loss>0) ?? row.thornHits?.at(-1));
    const victim=hit && tissueName(world.living.get(hit.b).massPoints[hit.j]);
    const mutual=mutualWashes(row.pulses).size>0;
    const wash=row.pulses?.findLast(r=>r.clean && r.tick>world.tick-PULSE_TICKS);
    const total=row.sent+row.received;
    const top=28-h/(2*scale),bottom=h/(2*scale)-54;
    const pulse=row.pulses?.some(r=>r.tick>world.tick-PULSE_TICKS);
    const sting=pulse && row.pulses.findLast(r=>r.sting);
    const mid=total ? bottom-79 : bottom+4, offset=sting && wash ? 15 : 0;
    function tag(id,color,s){
      const body=world.living.get(id);
      if(!body)return;
      const [x,y]=pos(body.getAveragePosition());
      if(Math.abs(x)>w/scale/2||Math.abs(y)>h/scale/2)return;
      if(side===undefined) {
        side=x>=0?1:-1;
        vertical=y>=0?1:-1;
      }
      let ty=s*vertical*Math.min(174,Math.abs(y)+82);
      // Use an actual cell as the pin, even on a crescent whose centre
      // of mass falls in the water or on a third creature.
      let px=x,py=y,best=Infinity;
      for(const cell of body.massPoints){
        if(cell.detached)continue;
        const [u,v]=pos(cell.pos);
        // At high magnification the nearest pin can disappear behind
        // the transfer and wash captions. Prefer a visible cell.
        const occluded=Math.abs(u)<304 && v>(pulse?mid-26-offset:bottom-39);
        const d=(x-u)**2+(y-v)**2+(occluded?1e7:0);
        if(d<best){best=d;px=u;py=v}
      }
      const seed=row.mouth?.seed;
      const eating=seed?.last.id===id && seed.activeSlot>=0 && body.massPoints[seed.activeSlot];
      const struck=hit ? body.massPoints[id===hit.a?hit.i:hit.j] : eating;
      if(struck)[px,py]=pos(struck.pos);
      const cleaning=row.links.some(r=>(id===r.a?r.scrubB:r.scrubA)>0);
      const stinging=row.pulses?.some(r=>r.a===id && r.sting && r.tick===world.tick);
      const label='#'+id+(bite ? '  ·  '+woundLabels[bite.a===id?0:1] :
        hit?.loss ? (hit.a===id?'  ·  Pierced '+victim.toLowerCase():'  ·  '+victim+' lost energy') :
        hit ? (hit.a===id?'  ·  Thorn struck':'  ·  Coating chipped') :
        eating?'  ·  Eating seed':mutual?'  ·  Washed each other':cleaning && stinging?'  ·  Stinging + cleaning':cleaning?'  ·  Cleaning':stinging?'  ·  Stinging':labels?'  ·  '+labels[id===a?0:1]:'');
      ctx.font='600 17px system-ui';
      const width=ctx.measureText(label).width+28;
      const tx=s*side*Math.min(385,w/(2*scale)-width/2-8,Math.max(232,Math.abs(x)+125));
      // Keep a callout off a grip on a long arm. It may be far from
      // either centre of mass. Try the nearest clear height first.
      const obstruction=[];
      for(const r of row.links)for(const [owner,i] of [[r.a,r.i],[r.b,r.j]]){
        const p=world.living.get(owner).massPoints[i];
        const [u,v]=pos(p.pos),pad=p.radius*view.z/scale+9;
        if(Math.abs(u-tx)<width/2+pad)obstruction.push([v,pad+16]);
      }
      // The wash and transfer cards share the lower centre of the frame.
      // Reserve their actual top edge even when no grip lies under the tag.
      const overCard=Math.abs(tx)-width/2<298;
      const limit=overCard && pulse ? mid-22-offset-22 : bottom-57;
      ty=Math.min(ty,limit);
      if(obstruction.length){
        const clear=y=>y>=top+98 && y<=limit && obstruction.every(([v,pad])=>Math.abs(y-v)>pad);
        for(let step=0;step<360;step+=10){
          if(clear(ty-step)){ty-=step;break}
          if(clear(ty+step)){ty+=step;break}
        }
      }
      if(struck){
        // Pin the actual weapon and injured tissue. Stop at the facing
        // rim to leave the loss and the cell itself visible.
        const d=Math.hypot(tx-px,ty-py),r=struck.radius*view.z/scale+3;
        if(d>r){px+=(tx-px)*r/d;py+=(ty-py)*r/d}
      }
      ctx.strokeStyle=color;ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(px,py);ctx.stroke();
      ctx.beginPath();ctx.arc(px,py,3.5,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      rect(tx-width/2,ty-16,width,32,9);
      text(label,tx,ty,color,17);
    }
    // Outer arcs identify the two real endpoints even when other animals
    // overlap the pair. Keep the tissue and moving transfer pulse visible.
    if(row.links.length){
      ctx.save();ctx.resetTransform();
      drawGripRoutes(ctx,world,view,row);
      ctx.restore();
    }
    // Put the chemical marks over the ownership rings. Otherwise a wash
    // is hidden precisely when its grip is active.
    if(row.thornHits){
      ctx.save();ctx.resetTransform();
      drawThornHits(ctx,world,view,row.thornHits,row);
      ctx.restore();
    }
    if(row.pulses){
      ctx.save();
      ctx.resetTransform();
      drawPulses(ctx,world,view,row.pulses,row);
      ctx.restore();
    }
    if(row.fieldForces){
      ctx.save();ctx.resetTransform();
      drawFields(ctx,world,view,row,null,false,row.fieldForces);
      ctx.restore();
    }
    tag(a,gold,1);tag(b,mint,-1);
    const n=row.links.length;
    const header='Tick '+world.tick.toLocaleString('en-US')+'   ·   '+(n?n+' grip'+(n===1?'':'s'):'No grip');
    rect(-114,top-16,228,32);
    text(header,0,top,'#e9f2ff',15);
    if(row.fangs){
      const labels=contactLabels(row);
      rect(-138,top+21,276,8+22*labels.length,9);
      labels.forEach(({label,color},i)=>text(label,0,top+36+22*i,color,14));
    }
    const showFlow=n>1 && !row.mouth && (row.out || row.back || !wash?.series);
    if(showFlow){
      const x0=w/(2*scale)-135;
      rect(x0-123,top-16,246,64);
      const reading=(id,amount,y,color)=>{
        const units=amount>0 && amount<.001?'<0.001':amount.toFixed(3);
        text('#'+id+' sent '+units+' energy',x0,y,color,15);
      };
      reading(a,row.out,top,gold);
      reading(b,row.back,top+27,mint);
    }
    if(row.children){
      const recent=row.children.at(-1),age=world.tick-recent.tick;
      const left=135-w/(2*scale),ty=top+(control || row.mouth || teeth ? 36 : 0);
      rect(left-123,ty-16,246,58);
      text('Parent #'+recent.parent,left,ty,recent.parent===a?gold:mint,15);
      text('Newborn #'+recent.id+'  ·  '+(age?'−'+age+'t':'Now'),left,ty+24,'#fff',14);
      const child=world.living.get(recent.id);
      for(const cell of child.massPoints){
        if(cell.detached)continue;
        const [x,y]=pos(cell.pos), radius=cell.radius*view.z/scale+3;
        ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);
        ctx.strokeStyle='#061120';ctx.lineWidth=3.5;ctx.stroke();
        ctx.strokeStyle='#fff';ctx.lineWidth=1.65;ctx.stroke();
      }
    }
    if(row.mouth){
      const {slot,activity,total,meal,reserve,capacity,cells,seed}=row.mouth;
      const x0=w/(2*scale)-151;
      const age=world.tick-Math.max(meal?.tick??-Infinity,seed?.last.id===b&&seed.last.slot===slot?seed.last.tick:-Infinity);
      const label=slot<0?'Lost':activity===0?'Inactive':washPercent(activity)+' feeding power';
      rect(x0-139,top-16,278,capacity?85:58);
      text('#'+b+' mouth  ·  '+label,x0,top,mint,15);
      if(seed&&!total&&Number.isFinite(seed.formed))text('Seed formed at tick '+seed.formed.toLocaleString('en-US'),x0,top+24,'#e9f2ff',15);
      else text('Loose food   +'+total.toFixed(2)+' energy',x0,top+24,meal&&world.tick-meal.tick<12?gold:'#e9f2ff',15);
      if(capacity)text(cells+' cells   ·   '+reserve.toFixed(1)+' / '+capacity.toFixed(0)+' stored',
        x0,top+49,reserve>capacity?'#ff98a4':'#bdcbde',14);
      if(seed){
        const y0=top+98;
        const amounts=new Map(seed.portions);
        const left=amounts.get(a)??0,right=amounts.get(b)??0;
        const others=seed.initial-seed.remaining-left-right;
        rect(x0-139,y0-16,278,86);
        text('Seed   ·   '+(seed.remaining?seed.remaining.toFixed(1)+' at last bite':'Consumed'),x0,y0,'#f2deff',15);
        const report=(id,n,x,color)=>text('#'+id+'  '+n.toFixed(1),x,y0+25,color,14);
        report(a,left,x0-67,gold);report(b,right,x0+67,mint);
        const width=244/seed.initial;
        let start=x0-122;
        for(const [amount,color] of [[left,gold],[right,mint],[others,'#cb90ef'],[seed.remaining,'#344352']]){
          if(amount<=0)continue;
          ctx.fillStyle=color;ctx.fillRect(start,y0+45,width*amount,8);start+=width*amount;
        }
      }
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
      if(seed?.x!=null){
        const [x,y]=pos(seed);
        const color=seed.activeSlot<0?'#e6bdff':seed.last.id===a?gold:seed.last.id===b?mint:'#cb90ef';
        ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);
        ctx.fillStyle=ink;ctx.fill();
        ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.stroke();
        // The surface area of this marker follows the remaining share,
        // independent of the physical contact radius.
        ctx.beginPath();ctx.arc(x,y,11*Math.sqrt(seed.remaining/seed.initial),0,Math.PI*2);
        ctx.fillStyle=color;ctx.fill();
      }
    }
    // In a bite recording, identify the two actual tissues that made
    // the attachment. Its direction is independent of who just fed.
    const grip=teeth && row.links.length===1 && row.links[0];
    const heading=grip ? tissueName(world.living.get(grip.a).massPoints[grip.i])+' '+(grip.i+1)+
      ' grips '+tissueName(world.living.get(grip.b).massPoints[grip.j]).toLowerCase()+' '+(grip.j+1) :
      'Fangs and grips';
    if(control || row.mouth || teeth){
      rect(-w/(2*scale)+12,top-16,256,32);
      text(control==='apart'?'Control · No grip':control==='unclean'?'Pair · Cleaning disabled':
        control==='closed'?'Control · Closed pores':control?'Control · Grip only':teeth?heading:'Pair · Cleaning enabled',
        -w/(2*scale)+140,top,'#ffcd7e',15);
    }
    if(row.brood){
      const labels=seedLabels(row.brood),left=12-w/(2*scale);
      const y0=top+(control||row.mouth||teeth?36:0)+(row.children?60:0);
      const lilac='#e6bdff';
      rect(left,y0-16,241,33+25*labels.length);
      const extra=row.brood.length-labels.length;
      text(extra?'Shared seeds  ·  '+extra+' more':'Shared seeds',left+120,y0,lilac,15);
      for(const [i,{r,here,caption}] of labels.entries()){
        const line=y0+25*(i+1);
        const marker=(x,y)=>{
          ctx.beginPath();ctx.arc(x,y,11,0,2*Math.PI);
          ctx.fillStyle=ink;ctx.fill();
          ctx.strokeStyle=lilac;ctx.lineWidth=1.6;ctx.stroke();
          text(String(r.number),x,y,lilac,13);
        };
        marker(left+18,line);
        text(caption,left+92,line,here?'#f0f5ff':'#adc1d4',14);
        if(!here)continue;
        const [x,y]=pos(r);
        const distance=Math.hypot(x,y)*scale/view.z;
        const bearing=Math.round(Math.atan2(y,x)*4/Math.PI);
        const arrow='→↘↓↙←↖↑↗'[(bearing+8)%8];
        const visible=Math.abs(x)<w/(2*scale)-16 && Math.abs(y)<h/(2*scale)-16;
        if(visible && !(x<left+253&&y>y0-28&&y<y0+30+25*labels.length)){
          const dy=y>0?-1:1;
          ctx.beginPath();ctx.moveTo(x,y+dy*4);ctx.lineTo(x,y+dy*13);
          ctx.lineWidth=3;ctx.strokeStyle=ink;ctx.stroke();
          ctx.lineWidth=1.5;ctx.strokeStyle=lilac;ctx.stroke();
          marker(x,y+dy*23);
        }
        text(arrow+' '+Math.round(distance)+' u',left+198,line,'#bdcde2',13);
      }
    }
    if(row.idle && !teeth && !row.mouth && !wash?.series){
      const right=w/(2*scale)-146;
      const {source,activity,reason,label}=row.idle;
      rect(right-132,top-16,264,78);
      text(source+' · '+washPercent(activity)+' active',right,top,'#eef5fe',15);
      text(label,right,top+22,'#cbdcec',14);
      text(reason,right,top+44,activity?'#97ddfb':'#ffbd90',14);
    }
    if(pulse){
      const site=(id,i)=>'#'+id+' '+tissueName(world.living.get(id).massPoints[i])+' '+(i+1);
      const label=(r,title,y,color)=>{
        const legend=site(r.a,r.i)+'   →   '+site(r.b,r.j);
        const age=world.tick-r.tick;
        text(title,-209,y,color,16);
        text(legend,27,y,'#ecf7ff',15);
        text(age?'−'+age+'t':'Now',239,y,age?'#98aec6':color,14);
      };
      rect(-292,mid-22-offset,584,44+2*offset,13);
      if(sting) label(sting,'Venom in',mid-offset,STING_COLOR);
      if(wash) {
        if(wash.series && !showFlow && !row.mouth){
          const {start,before,after,paid}=wash.series;
          const count=wash.tick-start+1;
          const right=w/(2*scale)-146;
          const name=tissueName(world.living.get(wash.b).massPoints[wash.j])??'Cell';
          rect(right-132,top-16,264,94);
          text(name+' '+(wash.j+1)+' activity · Last wash',right,top,'#eef5fe',15);
          const bar=(y,value,tint,caption)=>{
            text(caption,right-94,y,'#c1d4eb',13);
            ctx.fillStyle='#223950';ctx.fillRect(right-60,y-3,112,6);
            ctx.fillStyle=tint;ctx.fillRect(right-60,y-3,112*value,6);
            text(washPercent(value),right+86,y,tint,13);
          };
          bar(top+21,before,'#b6cce0','Before');
          bar(top+40,after,WASH_COLOR,'After');
          const cost=paid<.001?'<0.001':paid.toFixed(3);
          const bill='#'+wash.a+' paid '+cost+' energy'+(count>1?' in '+count+' washes':'');
          ctx.fillStyle='#d7e3ef';
          ctx.font='600 13px system-ui';
          ctx.fillText(bill,right,top+61,248);
        }
        const material=washedMaterials(wash)[0];
        label(wash,wash.lift===wash.tick?'Block lifted':material?
          material[0].toUpperCase()+material.slice(1)+' out':'Surface wash',mid+offset,WASH_COLOR);
      }
    }
    if(total>0) {
      rect(-292,bottom-35,584,74,15);
      const units=v=>v>0 && v<.01?'<0.01':v.toFixed(2);
      const active=row.out>0 && row.back>0?'Both sending':row.out>0?'#'+a+' sending':
        row.back>0?'#'+b+' sending':'No flow';
      if(row.transfer){
        const {names,forward}=row.transfer;
        text(names[0]+(forward?'   →   ':'   ←   ')+names[1]+'     ·     Energy since first frame',
          0,bottom-15,forward?gold:mint,14);
      }else text(active+' now     ·     Energy through grips since first frame',0,bottom-15,'#e5edf8',14);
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
