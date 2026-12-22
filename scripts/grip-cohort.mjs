// node scripts/grip-cohort.mjs [--check|--json|--networks|--families] FROM TO DIR [--open=FILE.ngz] [--receipt=FILE] [--chain=A,B,C] [DIR ...]
// Each DIR owns history.log, transfers-T.json.gz, and tick-T.ngz with
// adjacent tick-T.history.json. Overrides apply to the opening boundary only.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { readHistory, checkTransfers, digest } from '../node-harness/claspHistory.mjs';
import { nextDirection,overlap,summarize,reversals } from '../node-harness/gripOverlap.mjs';
import { gripFamilies } from '../node-harness/gripFamilies.mjs';
import { gripRepeat } from '../node-harness/gripRepeat.mjs';
import { BLOCK, indexGrips, gripCohort } from '../node-harness/gripCohort.mjs';

export function parseArgs(args) {
  const flags = args.filter(arg => ['--json','--check','--networks','--families'].includes(arg));
  assert(flags.length <= 1, 'Choose --check, --json, --networks or --families');
  const [a,b,...rest] = args.filter(arg => !flags.includes(arg));
  const from = Number(a), to = Number(b), dirs = [];
  assert([from,to].every(t => Number.isSafeInteger(t) && t > 0 && t%BLOCK===0) && from < to,
    'FROM and TO must be increasing positive multiples of '+BLOCK);
  for (const arg of rest) {
    if (arg.startsWith('--chain=')) {
      const dir = dirs.at(-1);
      assert(flags[0]==='--families' && dir && !dir.chain && /^--chain=\d+,\d+,\d+$/.test(arg),
        'Use --chain=A,B,C once per directory with --families');
      dir.chain = arg.slice(8).split(',').map(Number);
      assert(dir.chain.every(Number.isSafeInteger) && new Set(dir.chain).size===3,'Expected three distinct IDs');
      continue;
    }
    const opt = /^--(open|receipt)=(.+)$/.exec(arg);
    if (opt) {
      const dir = dirs.at(-1);
      assert(dir && !dir[opt[1]], 'Specify overrides once after the corresponding directory');
      dir[opt[1]] = opt[2];
    } else {
      assert(arg && !arg.startsWith('-'), 'Unexpected argument '+arg);
      dirs.push({dir:arg});
    }
  }
  assert(dirs.length,'Supply at least one continuation directory');
  return {from,to,dirs,mode:flags[0]};
}

// checkTransfers verifies amounts, endpoints and directions. A tick-based
// analysis must also respect the recorded count of distinct ticks per pair.
export function checkPaidTicks({pairs,washes},{flows,payments}) {
  const key = (a,b) => a < b ? a+'/'+b : b+'/'+a;
  const held = new Map(pairs.map(p => [key(p.a,p.b),new Set([p.first,p.last])]));
  const clean = new Map(washes.map(w => [w.payer+'/'+w.target,new Set()]));
  for (const [t,a,,b,,amount] of flows) {
    assert(Number.isFinite(amount),'Invalid signed transfer');
    held.get(key(a,b)).add(t);
  }
  for (const [t,a,,b] of payments) {
    held.get(key(a,b)).add(t);
    clean.get(a+'/'+b).add(t);
  }
  for (const p of pairs) assert(held.get(key(p.a,p.b)).size <= p.ticks,'More active ticks than held ticks');
  for (const w of washes) assert.equal(clean.get(w.payer+'/'+w.target).size,w.ticks,'Distinct wash ticks');
}

async function assemble({dir,open,receipt,chain},from,to,mode) {
  const log = join(dir,'history.log');
  const first = open ?? join(dir,'tick-'+from+'.ngz');
  const last = join(dir,'tick-'+to+'.ngz');
  assert(first.endsWith('.ngz'),'Expected --open=FILE.ngz');
  const start = await readHistory(log,first,receipt ?? first.replace(/\.ngz$/,'.history.json'));
  const end = await readHistory(log,last,last.replace(/\.ngz$/,'.history.json'));
  assert.equal(start.stamp.tick,from,'Wrong opening tick');
  assert.equal(end.stamp.tick,to,'Wrong ending tick');
  assert(end.raw.subarray(0,start.raw.length).equals(start.raw),'History prefix changed');
  const book = indexGrips(end.blocks,from);
  const directions = mode==='--networks' ? nextDirection(book.people) : null;
  const meter = directions || mode==='--families' ? overlap(from,directions) : null;
  const traces = [], series = [];
  let witnessed = 0;
  for (const block of end.blocks.slice(from/BLOCK)) {
    const bytes = gunzipSync(await readFile(join(dir,'transfers-'+block.tick+'.json.gz')));
    const checksum = await digest([bytes]);
    if (Object.hasOwn(block,'transferDigest')) {
      assert.deepEqual(checksum,block.transferDigest,'Transfer digest mismatch at tick '+block.tick);
      witnessed++;
    }
    const trace = JSON.parse(bytes);
    checkTransfers(block,trace);
    checkPaidTicks(block,trace);
    book.observe(trace);
    if (meter) {
      const {senders,fork:{actors:f},chain:{actors:c}}=meter.stats;
      meter.observe(trace);
      if (directions) series.push({end:block.tick,senders:meter.stats.senders-senders,
        forks:meter.stats.fork.actors-f,chains:meter.stats.chain.actors-c});
    }
    traces.push({to:block.tick,flows:trace.flows.length,payments:trace.payments.length,...checksum});
  }
  const seed = end.stamp.seed;
  if (mode==='--check') return 'Seed '+seed+' · verified both saves and history receipts, checked '+traces.length+
    ' transfer blocks. '+witnessed+' had recorded event digests.';
  if (meter) assert.equal(meter.end,to);
  if (mode==='--families') {
    return {seed,scale:end.stamp.scale,rules:end.stamp.rules,witnessed,blocks:traces.length,
      ...gripFamilies(book,meter.episodes,chain)};
  }
  const repeat=gripRepeat(book,end.blocks);
  if (meter) {
    return {seed,scale:end.stamp.scale,rules:end.stamp.rules,witnessed,blocks:traces.length,
      series,directions:directions.totals,reversals:reversals(meter.episodes,book.people),...summarize(meter,repeat.episodes)};
  }
  return {seed,history:end.proof.history,receipt:true,witnessed,traces,...gripCohort(book),repeat};
}

function markdown(r) {
  const a = r.admissions.complete, c = r.coverage;
  const rows = [
    '## Seed '+r.seed+' · ticks '+(r.from+1)+'–'+r.to,
    '',
    'Checked '+r.traces.length+' transfer blocks against their totals. '+r.witnessed+
      ' also had event digests recorded at capture.',
    '',
    a.metEither+' of '+a.n+' new offspring gripped either parent within '+BLOCK+' ticks of birth. '+
      r.admissions.partial+' births lack that much follow-up.',
    c.fullParents+' first parent–offspring grips had a full '+BLOCK+' ticks of observation including contact. '+
      c.newParentPartial+' later first grips had less. '+c.priorParentPairs+' pairs had gripped before the window.',
    '',
    '| Parent | Action | Pairs | At first grip | Sent within 600 ticks | On ≥2 ticks | Across a gap | Child sent |',
    '|---|---|---:|---:|---:|---:|---:|---:|',
  ];
  const line = (...fields) => rows.push('| '+fields.join(' | ')+' |');
  const roles = ['energy','wash'];
  const groups = [['Bearer',r.parent],['Pollen donor',r.donor]];
  for (const [label,g] of groups) for (const k of roles) {
    const f = g.all.forward[k];
    line(label,k,g.all.n,f.open,f.any,f.repeat,f.renewed,g.all.reverse[k].any);
  }
  rows.push('','A gap requires evidence of at least one tick with no link between payments. '+
    'Multiple sites on a tick count once per direction and action.','',
    'Activity counts below compare family pairs with controls, counting only transfers or washes from older to younger. '+
    'The primary comparison uses the first held tick.','',
    '| Parent | Comparison | Pairs per group | Energy at grip | Wash at grip | Energy by end | Wash by end |',
    '|---|---|---:|---:|---:|---:|---:|');
  for (const [label,g] of groups) {
    for (const [key,name] of [['controls','Different adults'],['byRoot','One case per primary root'],
      ['sameAdult','Same adult'],['exposure','Similar exposure']]) {
      const m = g[key];
      const results = when => roles.map(k => m.family.forward[k][when]+' vs '+m.control.forward[k][when]);
      line(label,name,m.matched,...results('open'),...results('any'));
    }
  }
  rows.push('','First grips match on region pair, time block, birth times and inherited sizes. '+
    'The two control partners share no recorded ancestry within two generations. '+
    'Follow-up covers 600 ticks except for similar exposure. That comparison ends at the first block boundary '+
    'and conditions on subsequent contact duration and cleaning opportunity.','',
    '| Next grip for B | Action | B sent after earlier receipt | B sent without earlier receipt | Same-block receipts in latter | Paired families |',
    '|---|---|---:|---:|---:|---:|');
  const fraction = x => x.n ? x.sent+'/'+x.n : '—';
  for (const [name,h] of [['Own child',r.parentToChild],['Other partner',r.thirdParty]]) for (const k of roles) {
    const x = h[k];
    line(name,k,fraction(x.receivedEarlier),fraction(x.noPriorReceipt),
      x.exploratory.sameBlockEarlierReceipt.n,x.exploratory.siblings.pairedFamilies);
  }
  rows.push('','Each B contributes its first eligible grip per comparison after gripping a parent A in an earlier completed block. '+
    'Earlier receipt means A sent to B by the end of a prior block. '+
    'Paired families have siblings in both groups after excluding ambiguous same-block receipts. '+
    'Observed repetitions can reflect passive transfer, shared anatomy or opportunity. These counts alone cannot establish inheritance or benefit.');
  const t = r.repeat, births = t.jointAdmissions;
  rows.push('', '### Do their children meet and wash in the same direction?', '',
    t.parentsMet+' of '+t.offspringPairs+' pairs with no shared recorded ancestry had birth parents who gripped before either offspring was born. '+
    'We count the first '+BLOCK+' ticks starting at the offspring pair’s first grip. '+
    'Of the directions in which the parents previously washed, '+t.prior.paid+' of '+t.prior.directions+
    ' washed again. In the other directions '+t.noPrior.paid+' of '+t.noPrior.directions+' washed. '+
    'Both directions share the same encounter. One animal can meet several partners.', '',
    'Of all shared offspring admitted after first grip within those windows, '+births.before+
    ' were fertilized before the grip, '+births.sameTick+' on its tick, '+births.earlierPollen+
    ' later using pollen already released by the grip tick, and '+births.laterPollen+
    ' later using pollen released afterward. Dormant seeds are still unobserved here.');
  for (const chain of t.episodes) {
    rows.push('', chain.map(e=>'#'+e.payer+' → #'+e.target+' at tick '+e.wash).join(' then ')+'.');
  }
  return rows.join('\n');
}

export async function main(args) {
  const {from,to,dirs,mode} = parseArgs(args);
  const reports = [];
  for (const dir of dirs) reports.push(await assemble(dir,from,to,mode));
  if (mode==='--json'||mode==='--networks'||mode==='--families') return JSON.stringify(reports,null,2);
  return mode==='--check' ? reports.join('\n') : reports.map(markdown).join('\n\n');
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(await main(process.argv.slice(2)));
