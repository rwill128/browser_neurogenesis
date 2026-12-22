// Standalone, offline comparison. Every selectable row is a separate run.
// The threshold uses the particular tissue reached in that run.
import { layerWork } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { contactDiagram } from '../sim-server/public/observatory/contactDiagram.mjs';

// Unroll the whole rim in material order. Hold the seam fixed when the
// same cell is reached again, even if the number of touched sectors changes.
function coatingStrip(r, original) {
  if (!r.rim) return '';
  const {start,count,thickness}=r.rim, n=thickness.length;
  const anchor=original.rim && original.hit.victim===r.hit.victim && original.hit.target===r.hit.target
    ? original.rim : r.rim;
  if (r.rim.arcs) {
    // Keep the true material boundaries, with a fixed seam across rows.
    const a=r.rim.arcs, left=anchor.start+anchor.count/2-n/2;
    let spans='',mark='';
    for (let j=-1;j<=2;j++) {
      const position=u=>4+9*(u+j*n-left);
      for (let k=0;k<a.length;k+=2) {
        const x=Math.max(4,position(k?a[k-2]:0)), end=Math.min(292,position(a[k]));
        const h=48*Math.sqrt(a[k+1]);
        if (end>x && h) spans+='<rect x="'+x+'" y="'+(55-h)+'" width="'+(end-x)+'" height="'+h+'" fill="#9cc8ef"/>';
      }
      const x=Math.max(4,position(start)), end=Math.min(292,position(start+count));
      if (end>x) mark+='<rect x="'+x+'" y="5" width="'+(end-x)+'" height="50" fill="#ffce7938"/>'+
        '<rect x="'+x+'" y="58" width="'+(end-x)+'" height="3" fill="#ffce79"/>';
    }
    return '<figure class="rim-strip"><svg viewBox="0 0 296 65" role="img" aria-label="Coating before contact">'+
      spans+mark+'</svg><figcaption>Rim before contact, unrolled. Gold shows the actual contact arc. Height uses a square root scale.</figcaption></figure>';
  }
  const first=(anchor.start+Math.floor(anchor.count/2)+n/2)%n;
  let bars='';
  for (let j=0;j<n;j++) {
    const i=(first+j)%n, t=thickness[i], touched=(i-start+n)%n<count;
    const x=4+9*j, h=48*Math.sqrt(t);
    bars+='<g><title>Section '+(i+1)+' · '+(100*t).toPrecision(3)+'% coating'+(touched?' · contacted':'')+'</title>'+
      '<rect x="'+x+'" y="5" width="8" height="50" fill="'+(touched?'#4a3924':'#17283c')+'"/>'+
      '<rect x="'+x+'" y="'+(55-h)+'" width="8" height="'+h+'" fill="'+(touched?'#ffce79':'#9cc8ef')+'"/>'+
      (touched?'<rect x="'+x+'" y="58" width="8" height="3" fill="#ffce79"/>':'')+'</g>';
  }
  return '<figure class="rim-strip"><svg viewBox="0 0 296 65" role="img" aria-label="Before contact, '+
    count+' of '+n+' rim sections under the fang">'+bars+'</svg>'+
    '<figcaption>Rim before contact, unrolled. The gold line marks the sections under the fang, including bare ones. Bar height uses a square root scale to show thin coating.</figcaption></figure>';
}

// A local calculation, separate from the replay rows. Interpolate between
// the simulator's two endpoint costs. The work per layer is affine in
// hardness. Keep the observed material price exact at the original setting.
function hardnessTest(r, i) {
  const h=r.hit;
  if (!(h?.before>0 && h.work>0) || h.sharpness === 0) return '';
  const cost=x=>layerWork(r.diameter,x,h.sharpness);
  return `<fieldset data-before="${h.before}" data-closing="${h.closingWork}" data-work="${h.work}"
    data-low="${cost(0)}" data-high="${cost(1)}" data-price="${cost(h.hardness)}">
    <legend>Change hardness at this contact</legend>
    <label for="h${i}">Hardness <output for="h${i}"></output></label>
    <input id="h${i}" type="range" min="0" max="1" step="any" value="${h.hardness}">
    <span>Coating left after closing alone <output for="h${i}"></output></span>
    <span>With friction included <output for="h${i}"></output></span>
    <input type="button" value="Restore measured hardness">
    <p>Only this calculation changes. Starting thickness, contact and motion stay fixed.</p>
  </fieldset>`;
}

// Values in this table come from two whole-world runs at the original
// width. A missing sensory sample must never look like a zero reading.
function sameBite(row, pair, rules) {
  if (!pair) return '';
  const { attacker, prey, fang, target, at, original, frictionless }=pair;
  const h=row.hit;
  if (attacker!==row.id || prey!==h?.victim || fang!==row.cell || target!==h.target ||
      at!==row.tick || original.paid!==h.paid || original.work!==h.work ||
      pair.contact.width!==row.diameter || pair.contact.before!==h.before)
    throw new Error('The friction comparison belongs to a different contact');
  const diagram=contactDiagram({...h,load:{friction:h.friction,width:row.diameter}},rules);
  const show=x=>Number.isFinite(x)?String(+x.toPrecision(4)):'—';
  const percent=x=>show(100*x)+'%';
  const line=(name,read,fmt=show)=>'<tr><th scope="row">'+name+'</th><td>'+fmt(read(original))+
    '</td><td>'+fmt(read(frictionless))+'</td></tr>';
  const group=t=>'<tr><th colspan="3" scope="rowgroup">'+t+'</th></tr>';
  const samples=(key,id,cell)=>'<tbody>'+group('#'+id+' · cell '+cell+' · inputs at tick '+(at+1))+
    line('Touch',r=>r.next[key]?.contact)+line('Pressure',r=>r.next[key]?.pressure)+
    line('Energy change',r=>r.next[key]?.energyChange)+
    (key==='attacker'?line('Intake signal',r=>r.next[key]?.uptake):'')+'</tbody>';
  return `<h1>What did the two animals feel?</h1>
    <div class="trial"><article><h2>#${attacker} bit #${prey}</h2>
    <p>Both runs began with the same movements and coating. We switched off friction at this contact in the second run. The inward push remained.</p>
    ${diagram}
    <p>The fang’s joints aim a rounded tip, ${show(row.diameter)} units across. The tip must push inward for friction to add wear. The fang can take energy only after clearing the coating under the copper arc. It cannot cut into the cell.</p>
    <p>Neither brain receives a width, a friction measurement or an attack type. Other contacts and energy changes can affect the same readings.</p></article>
    <article><table aria-label="Contact and selected inputs at the original width">
    <thead><tr><th scope="col">Original width</th><th scope="col">Ordinary</th><th scope="col">No friction</th></tr></thead>
    <tbody>${group('Contact at tick '+at)}
    ${line('Inward work',()=>pair.contact.normalWork)}
    ${line('Friction work',r=>r.frictionWork)}
    ${line('Work to clear',()=>pair.contact.cost)}
    ${line('Coating left',r=>r.remaining,percent)}
    ${line('Energy taken',r=>r.paid)}</tbody>
    ${samples('attacker',attacker,fang)}${samples('prey',prey,target)}</table>
    <small>Brain inputs use a normalized scale. A dash means no reading was available. Food energy comes from the target’s reserves.</small></article></div>`;
}

export function widthReport({seed,scale,rules,rows,friction}) {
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
    const meter=h && h.clear!==null?'<i style="width:'+width(h.closingWork)+'"></i><i style="width:'+width(h.work-h.closingWork)+
      '"></i><em style="left:'+width(h.clear)+'"></em>':'';
    const result=h?.paid?'+'+fmt(h.paid):!h?'Miss':!h.work?'No load':'0';
    return '<button aria-pressed="'+(r===original)+'" aria-controls="details" data-index="'+i+'"><span>'+name+
      '</span><span>'+fmt(r.diameter)+(r.core?' <sup>core</sup>':'')+'</span><span class="meter">'+meter+'</span><strong>'+result+'</strong></button>';
  });
  const details=sorted.map((r,i)=>{
    const h=r.hit;
    const title=(r===original?'Original · ':'')+'Gene '+fmt(r.gene);
    const drawing=h?.pose?contactDiagram({...h,load:{friction:h.friction,width:r.diameter}},rules):'';
    const target=h?'<p>Target #'+h.victim+' · cell '+h.target+(r.core?' · Core contact':'')+'</p>':'';
    const hit=h?.sharpness===0 ? target+drawing+'<p>The fang had no cutting edge at impact. It could neither remove coating nor feed.</p>' :
      h?.clear===null ? target+'<p>No closing load. No patch was sampled and no energy changed hands.</p>' :
      h?target+drawing+
      (r.core?'<p>The tip is retracted. The cell’s own diameter sets the contact width. Only closing motion can cause wear here.</p>':'')+
      '<div>Measured hardness<b>'+pc(h.hardness)+'</b></div>'+
      (h.sectors ? (r.rim?.arcs ? '<div>Contact arc<b>'+fmt(h.sectors*360/32)+'°</b></div>' :
        '<div>Rim sections touched<b>'+h.sectors+'</b></div>')+coatingStrip(r,original)+
        '<div>Opposite side before contact<b>'+pc(h.opposite)+'</b></div>' : '')+
      (h.pose && !r.core && Number.isFinite(h.normal)
        ? '<div>Angle from head-on<b>'+(Math.acos(h.normal)*180/Math.PI).toFixed(1)+'°</b></div>':'')+
      (h.pose?work('Sideways speed (units/tick)',Math.abs(h.slip)):'')+
      work('Motion energy lost',h.work)+work('Work to clear coating',h.clear)+
      '<div>Coating<b>'+pc(h.before)+' → '+pc(h.after)+'</b></div>'+work('Energy taken',h.paid)+hardnessTest(r,i):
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
sup{color:#ffda95;font-size:9px}h2{margin:0;font-size:21px}figure{margin:0 0 15px}svg{width:100%;display:block;font:bold 10px system-ui;background:#081525;border-radius:9px}
section div{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin:9px 0;font-size:14px}section div:last-of-type{border-top:1px solid #31455a;padding-top:12px;color:#76efd0}
footer{margin-top:16px;max-width:95ch}small{color:#b2c8dc;display:block;margin:12px 8px 0}
fieldset{margin:20px 0 0;padding:12px 13px 10px;border:1px solid #324e62;border-radius:10px;min-width:0;background:#0a1624;font-size:13px}
legend{color:#ffda95;font-weight:600;padding:0 6px}
fieldset span,fieldset label{display:flex;justify-content:space-between;gap:5px;margin:3px 0}
fieldset output{font:600 13px/1.45 ui-monospace,monospace;color:#a8f2df}
fieldset input[type=range]{accent-color:#76efd0;display:block;width:100%;margin:7px 0 13px}
fieldset input[type=button]{cursor:pointer;color:#c3dcf7;background:#12283b;border:1px solid #355069;padding:6px 9px;border-radius:6px;margin-top:9px}
fieldset p{font-size:12px;margin:9px 0 0}
.trial{display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:18px;margin:24px 0 40px}
.trial article{padding:20px}.trial article p:last-child{margin-bottom:0}
.trial figure{margin:16px 0}.trial figcaption{font-size:13px}
table{width:100%;border-collapse:collapse;text-align:left;font-size:14px}
th,td{font-weight:400;padding:4px 6px}th[scope=rowgroup]{padding:14px 6px 6px;font-weight:600;border-bottom:1px solid #2a4156;color:#b3d8fa}
td,thead th+th{text-align:right;font:13px/1.4 ui-monospace,monospace}td:first-of-type,thead th:nth-child(2){color:#76efd0}
.trial+h2{font-size:26px;letter-spacing:-.03em}
@media(max-width:780px){.trial{grid-template-columns:1fr;gap:10px}.trial article{padding:12px}table{font-size:13px}td,thead th+th{font-size:12px}td,th{padding:5px 2px}}
@media(max-width:780px){main{padding:18px 10px}.layout{grid-template-columns:1fr;gap:10px}article,aside{padding:10px}button,.columns{font-size:11px;padding:7px 4px;grid-template-columns:5em 5.4em 1fr 4.6em;gap:4px}}
</style><main>
<header>NEUROGENESIS　 /　SEED ${seed}　 /　${scale}×　 /　RULES ${rules}　 /　TICK ${tick}</header>
${friction?sameBite(original,friction,rules)+'<h2>Change the fang’s width</h2>':'<h1>One bite at different fang widths</h1>'}
<p>Select a replay of fang ${cell} on #${id}. Each begins with the same moving bodies. Only this fang’s gene changes during contact. It affects both tip width and feeding strength. Friction is enabled throughout this series.</p>
<div class="layout"><article>
<div class="columns"><span>Gene</span><span>Width</span><span>Motion energy lost</span><span>Intake</span></div>
${picks.join('')}
<small><span style="color:#ffd18a">■ Closing</span>　 <span style="color:#65e2cc">■ Friction</span>　 <span style="color:white">│ Work to clear coating</span></small>
</article><aside id="details" aria-live="polite">${details.join('')}</aside></div>
<footer>The bar must pass the white mark for a bite to draw energy. A narrower tip needs less work to clear equally thick coating of the same hardness. Core marks the full diameter of the fang cell. Changing width can change which cell is reached. Each replay recalculates contact, slip and coating loss. The target’s reserve supplies the meal.
${rows.some(r=>r.rim && !r.rim.arcs)?'<p>The simulation rounds contact width to whole sections of a 32-part rim and averages their coating. A small width change can bring a thick or bare section into the average all at once. Neither brain gets the diagram, a width reading or a wound type.</p>':''}</footer>
</main><script>
for(const box of document.querySelectorAll('fieldset')) {
  const slider=box.querySelector('input[type=range]');
  const [setting,normal,both]=box.querySelectorAll('output');
  const {before,closing,work,low,high,price}=box.dataset;
  // Range controls can normalize the input decimal. Use their initial
  // value to restore the exact measured material price at this position.
  const measured=slider.valueAsNumber;
  const percent=n=>n>0 && n<.00005 ? '<0.01%' : (100*n).toFixed(2)+'%';
  function update() {
    const value=slider.valueAsNumber;
    const cost=value===measured ? +price : +low+(high-low)*value;
    const left=w=>percent(Math.max(0,before*cost-w)/cost);
    setting.textContent=percent(value);
    normal.textContent=left(closing);
    both.textContent=left(work);
    slider.setAttribute('aria-valuetext',setting.textContent);
  }
  slider.addEventListener('input',update);
  box.querySelector('input[type=button]').addEventListener('click',()=>{
    slider.value=slider.defaultValue;
    update();
  });
  update();
}
const buttons=document.querySelectorAll('button'), panels=document.querySelectorAll('section');
buttons.forEach((b,i)=>b.addEventListener('click',()=>{
  buttons.forEach((p,j)=>p.setAttribute('aria-pressed',String(i===j)));
  panels.forEach((p,j)=>p.hidden=i!==j);
}));
</script></html>`;
}
