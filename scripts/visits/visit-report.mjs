// Read complete result files only. No browser, live state or advancement.
import {readFileSync,existsSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {compare} from './compare-visits.mjs';

const modes=['ordinary','burst','spaced','return'];
const sum=(a,f)=>a.reduce((n,x)=>n+Number(f(x)),0);
const keep=b=>b.lost===null&&b.mature!==null;
const later=c=>['direct','seed','pollen'].includes(c.role);
const first=xs=>xs.filter(x=>x!=null).sort((a,b)=>a-b)[0]??null;
const sites=x=>x.early.id+' / '+x.last.id;
function checkRun(r){
  const ids=new Set();
  for(const x of r.rows){
    assert(!ids.has(x.opening.id));ids.add(x.opening.id);
    assert(x.opening.startTick===r.from&&x.total.through===(x.death??r.to));
    assert(x.death===null?x.final:!x.final);
    assert(x.total.paid>=x.early.paid+x.last.paid);
    assert(x.total.spent>=x.early.cost+x.last.cost-1e-8);
    assert(x.actionCount===x.early.calls+x.last.calls&&x.total.calls>=x.actionCount);
    assert.equal(x.retries+(x.opening.group==='passed'?0:Number(x.early.calls>0)),x.early.calls);
    for(const q of [x.early,x.last]){
      assert.equal(q.calls,q.low+q.draws);
      assert.equal(q.draws,q.chance+q.events.length);
      assert.equal(q.events.length,q.price+q.placement+q.cap+q.paid);
      const paid=q.events.filter(e=>e.code==='paid');
      assert.equal(q.paid,paid.length);
      assert(Math.abs(q.cost-sum(paid,e=>e.spent))<1e-8);
      for(const b of q.buds)assert(paid.some(e=>e.tick===b.paidAt)&&b.tick>=b.paidAt&&(b.lost!==null||x.final));
    }
    for(const c of x.children){
      const role=c.donor==null?'direct':c.parent===x.opening.id?'seed':'pollen';
      assert(x.opening.id===c.parent||x.opening.id===c.donor);
      const turn=role==='direct'?c.tick:role==='seed'?c.fertilized:c.release;
      assert.equal(c.role,turn==null?'unknown':turn>r.from?role:'earlier');
    }
  }
  assert.equal(ids.size,r.summary.n);
  for(const c of r.dormant)assert(ids.has(c.parent)||ids.has(c.donor));
  return ids;
}
function audit(r,a){
  const ids=checkRun(r),all=r.rows.flatMap(x=>x.children),linked=all.filter(later);
  const children=[...new Map(linked.map(c=>[c.id,c])).values()];
  const embryos=r.dormant.filter(m=>(ids.has(m.parent)&&m.fertilized>r.from)||(ids.has(m.donor)&&m.release>r.from));
  const capDone=x=>x.retries===r.cap&&!x.repeatPaid;
  return {deaths:a.n-a.alive,survivors:a.alive,roles:linked.length,unique:children.length,
    aliveYoung:sum(children,c=>c.alive),reproduced:sum(children,c=>!!c.offspring.length),
    censoredYoung:sum(children,c=>c.alive&&!c.offspring.length),prior:sum(all,c=>c.role==='earlier'),
    unknown:sum(all,c=>c.role==='unknown'),waiting:embryos.length,priorSeeds:r.dormant.length-embryos.length,
    noChange:a.n-a.changed,noRetry:a.returned-a.retried,exhausted:sum(r.rows,capDone),
    retryUnpaid:a.retried-a.paidAgain,unassigned:a.spent-a.early.cost-a.last.cost,
    firstRedirect:first(r.rows.map(x=>x.firstChange)),firstRetry:first(r.rows.map(x=>x.firstRetry)),
    firstEarlierPayment:first(r.rows.map(x=>x.early.events.find(e=>e.repeat&&e.code==='paid')?.tick))};
}
// Compare observable timestamps only. Failed draws are not logged singly.
// Descendant IDs need not identify the same individual after divergence.
function stream(x,kind){
  if(kind==='admission')return x.children.filter(later).map(c=>[c.tick,c.role]).sort(order);
  return ['early','last'].flatMap(s=>x[s].events.filter(e=>kind==='proposal'||e.code==='paid')
    .map(e=>[e.tick,s,e.code])).sort(order);
}
const order=(a,b)=>a[0]-b[0]||a[1].localeCompare(b[1]);
function earliest(a,b,kind){
  const u=stream(a,kind),v=stream(b,kind);
  let i=0;
  while(i<u.length&&i<v.length&&u[i].join()===v[i].join())i++;
  if(i===u.length&&i===v.length)return null;
  return {tick:Math.min(u[i]?.[0]??Infinity,v[i]?.[0]??Infinity),id:a.opening.id,
    left:u[i]??null,right:v[i]??null};
}
function purchase(x,k,tick){
  const q=x[k],event=q.events.find(e=>e.tick===tick);
  const cells=q.buds.filter(b=>b.paidAt===tick).map(b=>({role:b.role,mature:b.mature,lost:b.lost,
    origin:b.origin,light:b.light,...Object.fromEntries(['plankton','remains','seeds','prey','pushTicks','sawTicks','grippedTicks']
      .map(k=>[k,b.work?.[k]??0]))}));
  return {...event,site:q.id,cells};
}
function switchAt(a,b){
  const d=earliest(a,b,'proposal');
  if(!d?.left||!d.right||d.left[0]!==d.right[0]||d.left[1]===d.right[1]||
      d.left[2]!=='paid'||d.right[2]!=='paid')return;
  const left=purchase(a,d.left[1],d.tick),right=purchase(b,d.right[1],d.tick);
  if(left.u===right.u&&left.age===right.age&&left.ratio===right.ratio)
    return {id:d.id,tick:d.tick,left,right};
}
function contrast(a,b){
  const pairs=a.rows.map((x,i)=>[x,b.rows[i]]);
  const out={left:a.mode,right:b.mode};
  for(const [key,read] of Object.entries({early:x=>x.early.paid,last:x=>x.last.paid,paid:x=>x.total.paid,
    retained:x=>sum([...x.early.buds,...x.last.buds],keep),liveCells:x=>x.final?.n??0,
    alive:x=>!!x.final,parents:x=>x.children.some(later),reproducing:x=>x.children.some(c=>later(c)&&c.offspring.length)})){
    const d=pairs.map(([x,y])=>read(y)-read(x));
    out[key]={gain:sum(d,z=>Math.max(z,0)),loss:sum(d,z=>Math.max(-z,0)),
      more:sum(d,z=>z>0),fewer:sum(d,z=>z<0),same:sum(d,z=>z===0)};
  }
  out.swap=sum(pairs,([x,y])=>y.early.paid>x.early.paid&&y.last.paid<x.last.paid);
  out.equalDraw=pairs.map(([x,y])=>switchAt(x,y)).filter(Boolean).sort((x,y)=>x.tick-y.tick||x.id-y.id);
  for(const kind of ['proposal','payment','admission']){
    const d=pairs.map(([x,y])=>earliest(x,y,kind)).filter(Boolean).sort((x,y)=>x.tick-y.tick||x.id-y.id);
    out[kind]={members:d.length,first:d[0]??null};
  }
  return out;
}
function detail(x){
  const buds=x.early.buds,work=buds.filter(b=>b.light>0||b.work?.intake>0||b.work?.pushTicks||b.work?.sawTicks||b.work?.grippedTicks);
  return {alive:!!x.final,n:x.final?.n??0,death:x.death,changed:x.firstChange,retry:x.firstRetry,
    bought:x.early.firstBuy,early:x.early.paid,last:x.last.paid,retained:sum(buds,keep),
    roles:buds.filter(keep).map(b=>b.role),active:work.map(b=>b.role),lastRetained:sum(x.last.buds,keep),
    children:sum(x.children,later),reproducing:sum(x.children,c=>later(c)&&!!c.offspring.length)};
}
function byPair(runs,key){
  return Object.fromEntries(runs.map(r=>{
    const xs=r.rows.filter(x=>sites(x)===key);
    return [r.mode,{n:xs.length,alive:sum(xs,x=>!!x.final),parents:sum(xs,x=>x.children.some(later)),
      reproducing:sum(xs,x=>x.children.some(c=>later(c)&&!!c.offspring.length)),
      early:sum(xs,x=>x.early.paid),last:sum(xs,x=>x.last.paid),
      retained:sum(xs,x=>sum([...x.early.buds,...x.last.buds],keep))}];
  }));
}
export function report(runs){
  const core=compare(runs),ref=runs.find(r=>r.mode==='ordinary');
  const pending=modes.filter(k=>!(k in core.arms));
  for(const r of runs)core.arms[r.mode].audit=audit(r,core.arms[r.mode].all);
  const contrasts=runs.filter(x=>x!==ref).map(r=>contrast(ref,r));
  const arm=k=>runs.find(x=>x.mode===k);
  if(arm('burst')&&arm('spaced'))contrasts.push(contrast(arm('burst'),arm('spaced')));
  const members=ref.rows.map((r,i)=>({id:r.opening.id,group:r.opening.group,pair:sites(r),opening:r.opening.shape.n,
    byMode:Object.fromEntries(runs.map(x=>[x.mode,detail(x.rows[i])]))}));
  const groups={};
  for(const row of members)(groups[row.pair]??=[]).push(row.id);
  const ranked=members.filter(x=>x.group==='passed'&&Object.values(x.byMode).some(d=>d.early))
    .map(x=>{
      const values=Object.values(x.byMode).filter(d=>d.early);
      const key=d=>[Number(d.alive&&x.byMode.ordinary.alive),d.retained,d.active.length,Math.abs(d.last-x.byMode.ordinary.last)];
      const best=values.map(key).sort(rank)[0];
      return {id:x.id,best};
    }).sort((a,b)=>rank(a.best,b.best)||a.id-b.id);
  const perPair=Object.fromEntries(Object.keys(groups).map(key=>[key,byPair(runs,key)]));
  return {...core,rules:ref.rules,scale:ref.scale,pending,contrasts,members,groups,perPair,picks:ranked.slice(0,4).map(x=>x.id)};
}
function rank(u,v){for(let i=0;i<u.length;i++)if(v[i]!==u[i])return v[i]-u[i];return 0}
function readRun(dir){
  const runs=[];
  for(const key of modes){
    const p=dir+'/'+key+'.json';if(!existsSync(p))continue;
    try{const r=JSON.parse(readFileSync(p));assert.equal(r.mode,key);runs.push(r)}
    catch(e){if(e instanceof SyntaxError&&Date.now()-statSync(p).mtimeMs<10000)continue;throw e}
  }
  return runs.some(r=>r.mode==='ordinary')?report(runs):{dir,pending:modes};
}
const table=(titles,rows)=>[titles,titles.map(()=>'---'),...rows].map(a=>'| '+a.join(' | ')+' |').join('\n');
const money=v=>v.toFixed(1);
const event=d=>d.first?d.first.tick+' #'+d.first.id:'—';
function format(r){
  if(!r.arms)return '# '+r.dir+'\n\nWaiting for verified ordinary replay.';
  const list=Object.entries(r.arms),ref=r.arms.ordinary;
  const top=Object.entries(r.groups).sort((a,b)=>b[1].length-a[1].length)[0];
  const text=['# '+r.seed+' · R'+r.rules+' · ticks '+r.from+'–'+r.to,
    'Verified ordinary endpoint. '+ref.all.n+' enrolled, '+ref.passed.n+' already past the earlier site. '+
    (top?top[1].length+' members share '+top[0]+'. ':'')+(r.pending.length?'Pending '+r.pending.join(', ')+'.':'All four arms complete.'),
    table(['Arm','Redirect','Retry','Early calls / rolls','Early paid / builders','Last calls / rolls','Last paid / builders','Growth cost','Mature kept E / L','Live / cells'],
      list.map(([k,{all:a}])=>[k,a.returned,a.retried,a.early.calls+' / '+a.early.draws,a.early.paid+' / '+a.early.built,
        a.last.calls+' / '+a.last.draws,a.last.paid+' / '+a.last.built,money(a.spent),a.early.retained+' / '+a.last.retained,a.alive+' / '+a.liveCells])),
    table(['Arm','First redirect','First retry','First retry buy','Retry without buy','Stopped at cap','With early roll','With last roll'],
      list.map(([k,{all:a,audit:d}])=>[k,d.firstRedirect??'—',d.firstRetry??'—',d.firstEarlierPayment??'—',d.retryUnpaid,
        ['burst','spaced'].includes(k)?d.exhausted:'—',a.early.rolled,a.last.rolled])),
    table(['Arm','Parent roles D/S/P','Parents','With reproducing child','Distinct children','Reproduced','Alive, no young yet','Pending seeds','Earlier roles'],
      list.map(([k,{all:a,audit:d}])=>[k,[a.direct,a.seed,a.pollen].join('/'),a.parents,a.reproducingChild,d.unique,d.reproduced,d.censoredYoung,d.waiting,d.prior]))];
  if(r.contrasts.length)text.push(table(['To vs from','Net buys early / last','Last buys gained / lost','Members swapping','More / fewer total buys','First proposal Δ','First buy Δ','First admission Δ'],
    r.contrasts.map(c=>[c.right+' vs '+c.left,(c.early.gain-c.early.loss)+' / '+(c.last.gain-c.last.loss),
      c.last.gain+' / '+c.last.loss,c.swap,c.paid.more+' / '+c.paid.fewer,event(c.proposal),event(c.payment),event(c.admission)])));
  if(top&&r.contrasts.length)text.push('Sensitivity check excluding the most common opening pair of site names. This groups by address alone.',
    table(['Arm','N','Paid E / L','Mature kept','Alive','Parents with reproducing child'],list.map(([k,{all:a}])=>{
      const m=r.perPair[top[0]][k];
      return [k,a.n-m.n,(a.early.paid-m.early)+' / '+(a.last.paid-m.last),a.early.retained+a.last.retained-m.retained,a.alive-m.alive,a.reproducingChild-m.reproducing];
    })));
  const switches=r.contrasts.flatMap(c=>c.equalDraw.map(d=>({...d,comparison:c.left+' → '+c.right})));
  if(switches.length){
    const desc=q=>q.cells.map(b=>b.role).join(', ')+' ('+money(q.spent)+')';
    text.push('First recorded proposal difference per animal when both arms paid on the same tick, at equal age, energy fraction and random draw. Costs are in parentheses.',
      table(['Comparison','ID','Tick','Draw','Left tissue','Right tissue'],switches.slice(0,8).map(d=>[
        d.comparison,d.id,d.tick,d.left.u.toPrecision(6),desc(d.left),desc(d.right)])));
  }
  if(r.picks.length)text.push('Follow-up examples favor survival in both arms, then retained early tissue, observed activity and a difference in terminal purchases.',
    table(['Animal','Arm','First retry','Early buy','Paid E / L','Mature early roles','Active early roles','Final size','Children'],
      r.picks.flatMap(id=>Object.entries(r.members.find(x=>x.id===id).byMode).map(([k,d])=>[id,k,d.retry??'—',d.bought??'—',
        d.early+' / '+d.last,d.roles.join(', ')||'—',d.active.join(', ')||'—',d.n||'died '+d.death,d.children]))));
  return text.join('\n\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2),dirs=args.filter(x=>x!=='--json');
  if(!dirs.length)throw Error('[--json] DIR [DIR ...]');
  const reports=dirs.map(readRun);
  console.log(args.includes('--json')?JSON.stringify(reports,null,2):reports.map(format).join('\n\n')+
    '\n\nEach arm keeps the same opening residents. First differences compare recorded ticks, sites and outcomes of passed rolls or payments, and role and tick for post-fork admissions. Failed draws are available only in aggregate. A swap means the same resident bought more early and less terminal tissue by purchase count. One payment can produce multiple cells. Cost includes supports. D/S/P counts direct, seed and pollen contributions since the fork. A child may link to two parents. Seeds and young remain censored at the endpoint. Active roles include light, intake, sight, impulses and reef grip even on cells later lost. Shared ancestry and interactions limit attribution.\n');
}
