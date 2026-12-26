import { tissueColor } from './tissues.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { DIGESTER } from './gpuDigestion.mjs';
import { SWIVEL } from './gpuSwivel.mjs';

// Inspection only. The two embryos share one coordinate frame relative
// to their first cell so a new arm cannot rescale the rest of the body.
export function birthPlans(getScene,host) {
  const panel=document.createElement('details');
  panel.id='gpuBirthPlans';
  panel.open=matchMedia('(min-width: 1000px) and (min-height: 640px)').matches;
  panel.hidden=true;
  const title=document.createElement('summary');
  title.textContent='Body plans at birth';
  const row=document.createElement('div');
  panel.append(title,row);
  host.append(panel);
  const cards=['parent','child'].map(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=320;
    const caption=document.createElement('figcaption');
    const figure=document.createElement('figure');
    figure.append(canvas,caption);
    row.append(figure);
    return {canvas,caption};
  });

  function decode({core,original,layout}) {
    const cells=[],links=[];
    for(let i=0;i<core;i++){
      const k=4*i;
      cells.push({role:layout[k]-(i>=original?32:0),r:layout[k+1],x:layout[k+2],y:layout[k+3]});
    }
    for(let k=4*core;k<layout.length;k+=3)links.push([layout[k],layout[k+1]]);
    return {cells,links,original};
  }

  function ancestral(body) {
    // Pruning never removes the original cells. Subdivision may have
    // changed their connections, so use the actual starting edges.
    const original=body.original;
    // Saves before version 6 started with the unmodified CPU tissues.
    // A later restore can change the founding population in this viewer.
    const scene=getScene();
    const b=(scene.swivelFounders===false ? scene.world.population : scene.bodies)[body.founder];
    const index=new Map(b.massPoints.map((p,i)=>[p,i]));
    const links=b.springs.map(e=>[index.get(e.p1),index.get(e.p2)])
      .filter(([a,b])=>a<original && b<original);
    const cells=decode(body).cells.slice(0,original);
    for(const [i,cell] of cells.entries()){
      const p=b.massPoints[i];
      cell.role=p.nodeType===0 && p.thorn ? -1 : p.nodeType;
    }
    return {cells,links,original};
  }

  function show(body,relative) {
    const [a,b]=relative && relative.parent===body.id ? [body,relative] : [relative,body];
    const plans=[a ? decode(a) : ancestral(b),decode(b)];
    const points=plans.flatMap(p=>p.cells);
    const loX=Math.min(...points.map(p=>p.x-p.r)), hiX=Math.max(...points.map(p=>p.x+p.r));
    const loY=Math.min(...points.map(p=>p.y-p.r)), hiY=Math.max(...points.map(p=>p.y+p.r));
    const scale=290/Math.max(hiX-loX,hiY-loY,1);
    for(const [side,{cells,links,original}] of plans.entries()){
      const {canvas,caption}=cards[side];
      const label=side===0 ? a ? 'Parent #'+a.id : 'Starting plan' : (a ? 'Child #' : '#')+b.id;
      caption.textContent=label+' · '+cells.length;
      caption.classList.toggle('current',(side ? b : a)===body);
      canvas.setAttribute('aria-label',label+' with '+cells.length+' cells at birth');
      const ctx=canvas.getContext('2d');
      ctx.resetTransform();ctx.clearRect(0,0,320,320);
      ctx.translate(160,160);ctx.scale(scale,scale);ctx.translate(-(hiX+loX)/2,-(hiY+loY)/2);
      for(const [i,j] of links){
        const blue=cells[i].role===BLUE_ARMOR || cells[j].role===BLUE_ARMOR;
        const violet=cells[i].role===VIOLET_POISON || cells[j].role===VIOLET_POISON;
        ctx.strokeStyle=violet ? '#c064ff' : blue ? '#409dff' : i>=original || j>=original ? '#ffca52' : '#78a0b8';
        ctx.lineWidth=(blue || violet ? 5 : 3.3)/scale;
        ctx.beginPath();ctx.moveTo(cells[i].x,cells[i].y);ctx.lineTo(cells[j].x,cells[j].y);ctx.stroke();
      }
      for(const [i,{x,y,r,role}] of cells.entries()){
        const color=role===SWIVEL?'#ffc366':role===DIGESTER?'#ffb238':role===VIOLET_POISON?'#c064ff':role===BLUE_ARMOR?'#409dff':role===-1?'#ffefcb':tissueColor(role);
        ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
        ctx.fillStyle='#142437';ctx.fill();
        ctx.lineWidth=(i>=original?3.2:1.5)/scale;
        ctx.strokeStyle=i>=original?'#ffca52':'#7c9eaf';ctx.stroke();
        ctx.beginPath();
        if(role===SWIVEL){
          ctx.arc(x,y,.57*r,0,Math.PI*2);ctx.lineWidth=.22*r;ctx.strokeStyle=color;ctx.stroke();
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+.42*r,y-.42*r);ctx.stroke();
          ctx.beginPath();ctx.arc(x,y,.2*r,0,Math.PI*2);
        }else if(role===-1){
          ctx.moveTo(x,y-r*.77);ctx.lineTo(x+r*.51,y);ctx.lineTo(x,y+r*.77);ctx.lineTo(x-r*.51,y);ctx.closePath();
        }else if(role===DIGESTER){
          ctx.moveTo(x+.44*r,y-.71*r);
          ctx.bezierCurveTo(x-.8*r,y-1.02*r,x-1.07*r,y+.64*r,x+.08*r,y+.73*r);
          ctx.bezierCurveTo(x+.94*r,y+.68*r,x+.16*r,y+.06*r,x+.68*r,y-.42*r);
          ctx.closePath();
        }else if(role===BLUE_ARMOR){
          for(let k=0;k<6;k++){
            const angle=k*Math.PI/3;
            ctx.lineTo(x+r*.78*Math.sin(angle),y+r*.78*Math.cos(angle));
          }
          ctx.closePath();
        }else if(role===VIOLET_POISON){
          ctx.moveTo(x,y-r*.83);
          const angle=Math.asin(.6);
          ctx.arc(x,y+r*.17,r*.6,-angle,Math.PI+angle);
          ctx.closePath();
        }else ctx.arc(x,y,r*.62,0,2*Math.PI);
        if(role===1){ctx.strokeStyle=color;ctx.lineWidth=r*.34;ctx.stroke();}
        else{ctx.fillStyle=color;ctx.fill();}
      }
    }
    panel.hidden=false;
  }
  return {show,hide(){panel.hidden=true;}};
}
