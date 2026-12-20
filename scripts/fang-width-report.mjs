// Standalone, offline comparison. Every selectable row is a separate run.
// The threshold uses the particular tissue reached in that run.
import { contactDiagram } from '../sim-server/public/observatory/contactDiagram.mjs';

export function widthReport({seed,scale,rules,rows}) {
  const original=rows[0], {id,cell,tick}=original;
  const sorted=rows.slice().sort((a,b)=>a.gene-b.gene);
  const max=Math.max(1e-12,...rows.map(r=>r.hit?Math.max(r.hit.clear,r.hit.work):0));
  const width=n=>100*n/max+'%';
  const fmt=n=>n===0?'0':String(+n.toPrecision(4));
  const pc=n=>fmt(100*n)+'%';
  const work=(label,n)=>'<div>'+label+'<b>'+fmt(n)+'</b></div>';
  const picks=sorted.map((r,i)=>{
    const h=r.hit;
    const name=r===original?'Original':fmt(r.gene);
    const meter=h?'<i style="width:'+width(h.closingWork)+'"></i><i style="width:'+width(h.work-h.closingWork)+
      '"></i><em style="left:'+width(h.clear)+'"></em>':'';
    const result=h?.paid?'+'+fmt(h.paid):!h?'Miss':!h.work?'No load':'0';
    return '<button aria-pressed="'+(r===original)+'" aria-controls="details" data-index="'+i+'"><span>'+name+
      '</span><span>'+fmt(r.diameter)+'</span><span class="meter">'+meter+'</span><strong>'+result+'</strong></button>';
  });
  const details=sorted.map(r=>{
    const h=r.hit;
    const title=(r===original?'Original · ':'')+'Gene '+fmt(r.gene);
    const drawing=h?.pose?contactDiagram({...h,load:{friction:h.friction}},rules):'';
    const hit=h?'<p>Target #'+h.victim+' · cell '+h.target+'</p>'+drawing+
      work('Motion energy lost',h.work)+work('Work to clear coating',h.clear)+
      '<div>Coating<b>'+pc(h.before)+' → '+pc(h.after)+'</b></div>'+work('Energy taken',h.paid):
      '<p>No exposed cell reached in this replay.</p>';
    return '<section'+(r===original?'':' hidden')+'><h2>'+title+'</h2>'+hit+'</section>';
  });
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fang ${cell} on #${id} · a single bite</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#07111e;color:#e6f1ff;font:15px/1.45 system-ui,sans-serif}main{max-width:1130px;margin:auto;padding:36px 28px}
header,small,.columns,button,b{font:13px/1.4 ui-monospace,monospace;font-variant-numeric:tabular-nums}header,strong{color:#76efd0}
h1{font-size:clamp(26px,3.4vw,42px);letter-spacing:-.045em;line-height:1.1;margin:10px 0 15px}
p,figcaption,footer{color:#adc2d8;margin:8px 0 14px}article,aside{background:#0d1c2e;border:1px solid #263e54;border-radius:14px;padding:18px}
.layout{display:grid;grid-template-columns:1.65fr 1fr;gap:18px;align-items:start;margin-top:23px}
.columns,button{display:grid;align-items:center;grid-template-columns:5.7em 5.2em 1fr 5.7em;gap:8px;text-align:left;padding:6px 9px;width:100%}
.columns,figcaption,footer{font-size:12px}.columns{color:#adc2d8}.columns :last-child,strong{text-align:right}
button{border:1px solid transparent;background:transparent;color:inherit;border-radius:5px;cursor:pointer}button:hover{background:#132a42}button:focus-visible{outline:2px solid #fff}
[aria-pressed=true]{background:#17324a;border-color:#6091af}.meter{position:relative;display:flex;width:100%;height:8px;background:#22364b;border-radius:2px}
i{display:block;background:#ffd18a}i+i{background:#65e2cc}em{position:absolute;top:-4px;height:16px;border-left:2px solid #fff}
h2{margin:0;font-size:21px}figure{margin:0 0 15px}svg{width:100%;display:block;font:bold 10px system-ui;background:#081525;border-radius:9px}
section div{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin:9px 0;font-size:14px}section div:last-child{border-top:1px solid #31455a;padding-top:12px;color:#76efd0}
footer{margin-top:16px;max-width:95ch}small{color:#b2c8dc;display:block;margin:12px 8px 0}
@media(max-width:780px){main{padding:18px 10px}.layout{grid-template-columns:1fr;gap:10px}article,aside{padding:10px}button,.columns{font-size:11px;padding:7px 4px;grid-template-columns:5.4em 4.3em 1fr 5em;gap:4px}}
</style><main>
<header>NEUROGENESIS　 /　SEED ${seed}　 /　${scale}×　 /　RULES ${rules}　 /　TICK ${tick}</header>
<h1>One bite at different fang widths</h1>
<p>Select a replay of fang ${cell} on #${id}. Each begins with the same moving bodies. Only this fang’s gene changes during contact.</p>
<div class="layout"><article>
<div class="columns"><span>Gene</span><span>Width</span><span>Motion energy lost</span><span>Intake</span></div>
${picks.join('')}
<small><span style="color:#ffd18a">■ Closing</span>　 <span style="color:#65e2cc">■ Friction</span>　 <span style="color:white">│ Work to clear coating</span></small>
</article><aside id="details" aria-live="polite">${details.join('')}</aside></div>
<footer>The bar must pass the white mark for a bite to draw energy. The gene changes both tip diameter and feeding strength. A wider tip can reach a different cell. Each replay recalculates contact, slip and coating loss. The target’s reserve supplies the meal.</footer>
</main><script>
const buttons=document.querySelectorAll('button'), panels=document.querySelectorAll('section');
buttons.forEach((b,i)=>b.addEventListener('click',()=>{
  buttons.forEach((p,j)=>p.setAttribute('aria-pressed',String(i===j)));
  panels.forEach((p,j)=>p.hidden=i!==j);
}));
</script></html>`;
}
