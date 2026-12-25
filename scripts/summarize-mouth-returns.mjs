// Read the JSON lines produced by audit-mouth-returns.mjs. The unit of
// replication is a world. Report both the median world and the pooled
// cell-tick result to make dependence on a single large colony visible.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const identity = ['seed','scale','habitat','rules','trial'];
const sums = ['mouthTicks','leafTicks','mouth','light','overflow','scraps','bites','strip','linkFood'];
const pursuit = ['courses','catches','descendantCatches'];
const groups = {
  children:['mouthFirst','leafFirst','neither','unknown'],
  majority:['mouth','leaf','other'], repeat:['mouth','leaf'], longest:['mouth','leaf'],
};
const values = (x, keys) => keys.map(k=>x?.[k]);
const sum = a => a.reduce((b,c)=>b+c,0);
const count = x => Number.isSafeInteger(x) && x>=0;
const has = (x,k) => Object.hasOwn(x,k);
const assert = (ok,what) => { if (!ok) throw Error(what); };

function aggregate(rows) {
  const result={};
  for (const key of sums) result[key]=sum(rows.map(r=>r[key]));
  if (has(rows[0],'courses')) for (const key of pursuit) result[key]=sum(rows.map(r=>r[key]));
  for (const [key,fields] of Object.entries(groups)) {
    if (!rows.every(r=>has(r,key))) continue;
    result[key]={};
    for (const name of fields) {
      const numbers=rows.map(r=>r[key][name]);
      result[key][name]=key==='longest' ? Math.max(...numbers) : sum(numbers);
    }
  }
  return result;
}

export function interval(rows,start,end) {
  assert(count(start) && count(end) && end>start,'Invalid window');
  const first=rows[0], last=rows.at(-1);
  assert(first?.start===start && last?.end===end,'Incomplete window');
  let next=start, births=start ? undefined : 0;
  for (const r of rows) {
    assert(identity.every(k=>r[k]===first[k]),'Mixed runs');
    assert(r.start===next && count(r.end) && r.end>next,'Gap or overlap');
    assert(values(r,sums).every(v=>Number.isFinite(v) && v>=0) &&
      [r.leafTicks,r.mouthTicks,r.bites,r.pop,r.births,r.physics,r.maxGen].every(count) &&
      r.overflow<=r.light+1e-6 && r.scraps<=r.mouth+1e-6,'Invalid receipts');
    for (const [key,fields] of Object.entries(groups)) {
      if (key!=='children' && !has(r,key) && !has(first,key)) continue;
      assert(has(first,key) && values(r[key],fields).every(count),'Incomplete '+key);
    }
    if (pursuit.some(k=>has(first,k)||has(r,k))) {
      // A long approach can start in one window and finish in the next.
      assert(has(first,'courses') && values(r,pursuit).every(count) &&
        r.descendantCatches<=r.catches && r.catches<=r.bites,'Invalid pursuit counts');
    }
    const children=sum(values(r.children,groups.children));
    if (births!==undefined) assert(r.births===births+children,'Missing births');
    if (r.majority) assert(sum(values(r.majority,groups.majority))===children,'Incomplete majority census');
    const living=values(r.living,['mouthFirst','leafFirst','neither']);
    assert(living.every(count) && sum(living)===r.pop,'Incomplete census');
    next=r.end;
    births=r.births;
  }
  const {seed,habitat,scale,rules,trial}=first;
  const {pop,living,births:total,maxGen,physics}=last;
  // A restored save cannot distinguish pre-save receipts by organ.
  // Preserve the cutoff even if an interval spans the restore point.
  const cutoff=last.observedFrom ? {observedFrom:last.observedFrom} : {};
  return {seed,habitat,scale,rules,trial,start,end,...cutoff,...aggregate(rows),pop,living,births:total,maxGen,physics};
}

function rates({mouthTicks,leafTicks,mouth,light,overflow}) {
  // Never silently drop a world where one organ disappeared.
  assert(mouthTicks && leafTicks && light>overflow,'Both organs and positive retained light required');
  const food=mouth/mouthTicks, solar=light/leafTicks;
  return {food,solar,ratio:food/solar,afterOverflow:food/((light-overflow)/leafTicks),
    foodShare:mouth/(mouth+light),mouthShare:mouthTicks/(mouthTicks+leafTicks)};
}

export function compare(rows,start,end) {
  const seeds=new Map();
  for (const r of rows) {
    assert(identity.slice(1).every(k=>r[k]===rows[0][k]),'Mixed configurations');
    if (!seeds.has(r.seed)) seeds.set(r.seed,[]);
    if (r.end>start && r.start<end) seeds.get(r.seed).push(r);
  }
  assert(seeds.size,'No trials');
  const runs=[...seeds.values()].map(a=>interval(a,start,end));
  const worlds=runs.map(r=>({...r,...rates(r)}));
  const sorted=worlds.map(w=>w.ratio).sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  const median=(sorted[mid]+sorted[sorted.length-1-mid])/2;
  const pooled=aggregate(runs);
  return {start,end,worlds,median,pooled:{...pooled,...rates(pooled)}};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [a,b,...files]=process.argv.slice(2);
  if (!files.length) throw Error('Usage: node scripts/summarize-mouth-returns.mjs START END RUN.jsonl [...]');
  const rows=files.flatMap(path=>readFileSync(path,'utf8').trim().split('\n').map(line=>JSON.parse(line)));
  console.log(JSON.stringify(compare(rows,Number(a),Number(b)),null,2));
}
