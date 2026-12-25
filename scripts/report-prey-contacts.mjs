// node scripts/appetite-survey.mjs --contacts 5400 1321 6101 221 > encounters.jsonl
// node scripts/report-prey-contacts.mjs encounters.jsonl
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function summarizeContacts(worlds) {
  const rows=[];
  for (const {seed,ticks,contacts,feeding} of worlds) {
    if (!Array.isArray(contacts) || contacts.length!==feeding.prey.trials ||
        contacts.filter(r=>r.paid===0).length!==feeding.prey.immediate ||
        contacts.filter(r=>r.paid>0).length!==feeding.prey.later)
      throw Error('Missing or inconsistent prey observations for seed '+seed);
    for (const r of contacts) rows.push({...r,seed,ticks});
  }
  // Delays are zero-based. A first-tick contact is a real contact.
  const count=f=>rows.filter(f).length;
  const unpaid=r=>r.cell!=null && r.paid==null;
  const missed=r=>r.contact!=null && r.fang==null;
  const directed=r=>r.toward && r.contact!==0;
  const extra=r=>r.tick+299<=r.ticks;
  const directedMeals=rows.filter(r=>directed(r) && r.paid!=null);
  return {
    windows:rows.length,animals:new Set(rows.map(r=>r.seed+'/'+r.id)).size,
    pairs:new Set(rows.map(r=>r.seed+'/'+r.id+'/'+r.prey)).size,
    outcome:{
      noContact:count(r=>r.contact==null),
      contactWithoutStrike:count(missed),
      structureOnly:count(r=>r.fang!=null && r.cell==null),
      cellWithoutMeal:count(unpaid),meal:count(r=>r.paid!=null),
    },
    contactWithoutStrike:{
      neverInReach:count(r=>missed(r) && r.near==null),
      inReachWithoutAxisOrPower:count(r=>missed(r) && r.near!=null && r.supported==null),
      missedAtFullExtension:count(r=>missed(r) && r.supported!=null && r.aimed==null),
      shortOfFullExtension:count(r=>missed(r) && r.aimed!=null && r.projected==null),
      projected:count(r=>missed(r) && r.projected!=null),
      withheld:count(r=>missed(r) && r.spared!=null),
    },
    unpaidCell:{
      breached:count(r=>unpaid(r) && r.breach!=null),
      fullAtEveryBreach:count(r=>unpaid(r) && r.cuts>0 && r.cuts===r.fullCuts),
      cutsWhileFull:rows.reduce((n,r)=>n+(unpaid(r) ? r.fullCuts??0 : 0),0),
      blocked:count(r=>unpaid(r) && r.blocked!=null),
      noWork:count(r=>unpaid(r) && r.work==null && r.lodged==null),
    },
    openingContact:count(r=>r.contact===0),mealsWithOpeningContact:count(r=>r.contact===0 && r.paid!=null),
    toward:count(r=>r.toward),
    towardWithoutOpeningContact:{
      windows:count(directed),contact:count(r=>directed(r) && r.contact!=null),
      cell:count(r=>directed(r) && r.cell!=null),meal:directedMeals.length,
      farthestMealStart:directedMeals.length ? Math.max(...directedMeals.map(r=>r.distance)) : null,
    },
    followup:{windows:count(extra),within60:count(r=>extra(r) && r.paid!=null),
      firstPaidAt60To299:count(r=>extra(r) && r.lateMeal!=null)},
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const worlds=readFileSync(process.argv[2]??0,'utf8').trim().split('\n').map(JSON.parse);
  for (const w of worlds) console.log(w.seed,summarizeContacts([w]).outcome);
  console.log(JSON.stringify(summarizeContacts(worlds),null,2));
}
