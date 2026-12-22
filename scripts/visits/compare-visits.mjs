import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {validate} from './replay-visits.mjs';

const n=(xs,f)=>xs.reduce((v,x)=>v+Number(f(x)),0);
const later=c=>['direct','seed','pollen'].includes(c.role);
function totals(rows){
  const r={n:rows.length,alive:n(rows,x=>!!x.final),changed:n(rows,x=>x.firstChange!==null),
    returned:n(rows,x=>x.returns>0),retried:n(rows,x=>x.retries>0),
    paidAgain:n(rows,x=>x.repeatPaid>0),allGrowth:n(rows,x=>x.total.paid),
    liveCells:n(rows,x=>x.final?.n??0),tips:n(rows,x=>x.final?.tips??0),
    junctions:n(rows,x=>x.final?.junctions??0),spent:n(rows,x=>x.total.spent),
    ticksAlive:n(rows,x=>x.total.through-x.opening.startTick),
    offspring:n(rows,x=>n(x.children,later)),pollen:n(rows,x=>n(x.children,c=>c.role==='pollen')),
    seed:n(rows,x=>n(x.children,c=>c.role==='seed')),direct:n(rows,x=>n(x.children,c=>c.role==='direct')),
    parents:n(rows,x=>x.children.some(later)),
    reproducingChild:n(rows,x=>x.children.some(c=>later(c)&&c.offspring.length>0))};
  for(const k of ['early','last']){
    const sites=rows.map(x=>x[k]),buds=sites.flatMap(q=>q.buds);
    r[k]={executed:n(sites,q=>q.calls>0),rolled:n(sites,q=>q.draws>0),built:n(sites,q=>q.paid>0),
      emerged:buds.length,mature:n(buds,b=>b.mature!==null),retained:n(buds,b=>b.mature!==null&&b.lost===null),
      light:n(buds,b=>b.light),feeding:n(buds,b=>b.work?.intake??0),pushing:n(buds,b=>b.work?.pushTicks??0),
      seeing:n(buds,b=>b.work?.sawTicks??0),reef:n(buds,b=>b.work?.grippedTicks??0)};
    for(const prop of ['calls','low','draws','hazard','chance','price','cap','placement','paid','cost'])
      r[k][prop]=n(sites,q=>q[prop]);
  }
  return r;
}
export function compare(runs){
  const ref=runs.find(r=>r.mode==='ordinary');
  if(!ref||new Set(runs.map(r=>r.mode)).size!==runs.length)throw Error('Need one ordinary and unique arm names');
  const report={seed:ref.seed,from:ref.from,to:ref.to,cap:ref.cap,source:ref.source,roster:ref.roster,arms:{}};
  for(const r of runs){
    validate(ref,r);
    const arm={ticksPerSecond:r.ticksPerSecond};
    for(const group of ['all','before','passed']){
      const selected=r.rows.filter(x=>group==='all'||x.opening.group===group);
      arm[group]=totals(selected);
    }
    report.arms[r.mode]=arm;
  }
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const runs=await Promise.all(process.argv.slice(2).map(async file=>JSON.parse(await readFile(file,'utf8'))));
  console.log(JSON.stringify(compare(runs),null,2));
}
