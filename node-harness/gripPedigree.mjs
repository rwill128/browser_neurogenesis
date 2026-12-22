// Run inside the independent Chrome world. Playwright serializes this
// function, so keep all its dependencies local. Observe solver contacts
// and completed steps without changing any contacts or random draws.
export async function observeGrips(w,{ticks,fields,parallel}) {
  if (![155,156,157,158,159,160,161,162].includes(w.rules) || !Number.isSafeInteger(ticks) || ticks<=0)
    throw Error('Expected R155–162 and a positive duration');
  const root=parallel?'./':'../sim-server/public/';
  const {validSource}=await import(root+'observatory/alleleSource.mjs');
  const {CLASP_FIELDS}=await import(root+'full-sim/js/classes/claspGenes.mjs');
  if (!Array.isArray(fields) || fields.length!==CLASP_FIELDS.length || !CLASP_FIELDS.every(k=>fields.includes(k)))
    throw Error('Expected all seven contact traits');
  if(w.rules>=162){
    const {RESPONSE_FIELDS}=await import(root+'full-sim/js/classes/membraneResponse.mjs');
    fields=[...fields,...RESPONSE_FIELDS];
  }
  if (parallel) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
  }
  const start=w.tick, roster=[], partners=new Map(), points=new WeakMap(), sites=[], sightings=new Map();
  const baseBirths=w.births,initial=w.population.length,experienced=new Set(),washes=new Map();
  let nextId=w.state.nextSoftBodyId;
  function register(b) {
    const child={id:b.id,parent:b.parentBodyId??null,donor:b.pollenParentId??null,
      born:b.observation.tick,generation:b.generation,root:b.lineageRootId,
      ancestors:b.observation.ancestors?.map(r=>r.id)??[]};
    if(b.observation.journey){
      child.released=b.observation.journey[0];
      child.fertilized=b.observation.journey[3];
    }
    if(experienced.has(child.parent) || experienced.has(child.donor))
      child.birthSites=b.massPoints.map(p=>site(b,p));
    roster.push(child);
  }
  // A pollen donor may supply the frame OR the imported sites. A shared
  // label by itself says nothing about which parent's surface was copied.
  const checked=new WeakMap();
  function supplier(body,origin) {
    if(!checked.has(body))checked.set(body,validSource(body,w.rules));
    if(!checked.get(body))return null;
    const {parentBodyId:parent,pollenParentId:donor,alleleSource:r}=body;
    let id=parent;
    if(r)id=r.loci.includes(origin)?(r.frame===parent?donor:parent):r.frame;
    const owner=Number(origin.split('/')[1]);
    return Number.isSafeInteger(id) && owner<=id && id<body.id ? id : null;
  }

  // The actual point can be renumbered. Its blueprint must be unique and
  // the phenotype must still express the inherited surface at that locus.
  function site(body,p) {
    let index=points.get(p);
    const role=p.nodeType===0 && p.thorn ? 'thorn' : p.nodeType;
    if (index!==undefined && sites[index].role===role && sites[index].origin===p.policyOrigin &&
        sites[index].grabber===!!p.canBeGrabber && fields.every((k,i)=>sites[index].genes[i]===p[k])) return index;
    const origin=p.policyOrigin, genes=fields.map(k=>p[k]);
    const matches=body.blueprintPoints.filter(q=>q.policyLocus===origin);
    const bp=matches[0];
    const valid=matches.length===1 && /^locus\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/.test(origin) &&
      body.massPoints.filter(q=>q.policyOrigin===origin).length===1 &&
      p.nodeType===bp.nodeType && (p.nodeType!==0 || p.thorn===bp.thorn) &&
      !!p.canBeGrabber===!!bp.canBeGrabber && fields.every(k=>Number.isFinite(p[k]) && p[k]===bp[k]);
    const source=valid?supplier(body,origin):null;
    index=sites.length;
    sites.push({body:body.id,origin,role,grabber:!!p.canBeGrabber,genes,valid,source,
      gripped:false,contactPartners:[],gripPartners:[]});
    points.set(p,index);
    return index;
  }
  for (const b of w.population) register(b);

  // CollisionPass calls consider on every resolved disk/disk hit before
  // adhesion, busy-site and separation checks. Include nonadhesive and
  // swept hits, exclude struts and exclude pairs already linked at load
  // from the fresh opportunity denominator. Restore the original method.
  const pass=w.state.claspPass, consider=pass.consider, own=Object.hasOwn(pass,'consider');
  const contacts=new Map();
  function encounter(i,j) {
    const a=Math.min(i,j), b=Math.max(i,j), key=a+'/'+b;
    let c=contacts.get(key);
    if(!c)contacts.set(key,c={a,b,ticks:0,hits:0,heldAtLoad:false,attached:false,started:false});
    return c;
  }
  for(const {a,b} of pass.links)encounter(a.id,b.id).heldAtLoad=true;
  function exposure(a,p,b,key){
    if(!points.has(p))return;
    const s=sites[site(a,p)], ids=s[key];
    if(!ids.includes(b.id))ids.push(b.id);
    if(key==='gripPartners')s.gripped=true;
  }
  function observeContact(a,p,b,q){
    if(a!==b){
      const c=encounter(a.id,b.id);
      c.hits++;
      if(c.last!==w.tick){c.last=w.tick;c.ticks++}
      exposure(a,p,b,'contactPartners');
      exposure(b,q,a,'contactPartners');
    }
    return consider.call(this,a,p,b,q);
  }
  // Begin a new group each tick to exclude a detached link, an earlier
  // cleaning bout, or energy received from a different animal. Count
  // simultaneous energy and cleaning once per directed pair per tick.
  const active=new Map();
  function touch(a,p,i,b,q,j,cleaned,received,reverse) {
    exposure(a,p,b,'gripPartners');
    const key=a.id+'/'+b.id;
    let row=partners.get(key);
    if(!row)partners.set(key,row={actor:a.id,partner:b.id,first:w.tick,last:-1,ticks:0,
      cleaned:0,received:0,bothTicks:0,sameSiteTicks:0,splitSiteTicks:0,bothEnergy:0,bothCleaning:0,bothCost:0});
    if(row.last!==w.tick){row.last=w.tick;row.ticks++}
    if(!(cleaned>0 || received>0))return;
    let now=active.get(row);
    if(!now)active.set(row,now={cleans:[],receipts:[]});
    if(cleaned>0){row.cleaned+=cleaned;now.cleans.push({a,p,i,b,q,j,cleaned,received,reverse})}
    if(received>0){row.received+=received;now.receipts.push({a,p,i,b,q,j,received})}
  }
  for(let t=0;t<ticks;t++){
    pass.consider=observeContact;
    try{w.step()}finally{if(own)pass.consider=consider;else delete pass.consider}
    if(parallel){
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
    }
    while(nextId<w.state.nextSoftBodyId) {
      const b=w.living.get(nextId++);
      if(!b || b.observation.tick!==w.tick)throw Error('Unobserved admission');
      register(b);
    }
    for(const {row:r,a,p,b,q} of w.state.claspPass.links) {
      const contact=encounter(a.id,b.id);
      contact.attached=true;
      if(r.age===1)contact.started=true;
      touch(a,p,r.i,b,q,r.j,r.scrubB,-r.flow,r.scrubA);
      touch(b,q,r.j,a,p,r.i,r.scrubA,r.flow,r.scrubB);
    }
    for(const [row,{cleans,receipts}] of active){
      if(!cleans.length)continue;
      experienced.add(row.actor);
      // Charge each directed wash once even if several other links
      // simultaneously supply the same animal with energy.
      for(const c of cleans){
        const cleaner=site(c.a,c.p),target=site(c.b,c.q);
        const key=cleaner+'/'+target;
        let wash=washes.get(key);
        if(!wash){
          exposure(c.a,c.p,c.b,'gripPartners');
          exposure(c.b,c.q,c.a,'gripPartners');
          washes.set(key,wash={actor:row.actor,partner:row.partner,cleaner,target,
            first:w.tick,firstSlots:[c.i+1,c.j+1],ticks:0,removed:0,cost:0,
            withReceiptTicks:0,sameSiteTicks:0,sameSiteEnergy:0,reciprocalTicks:0});
        }
        wash.last=w.tick;
        wash.ticks++;
        wash.removed+=c.cleaned;
        wash.cost+=2*c.cleaned*(c.q.radius*c.q.radius);
        if(receipts.length)wash.withReceiptTicks++;
        if(c.received>0){wash.sameSiteTicks++;wash.sameSiteEnergy+=c.received}
        if(c.reverse>0)wash.reciprocalTicks++;
      }
      if(!receipts.length)continue;
      row.firstBoth??=w.tick;
      row.lastBoth=w.tick;
      row.bothTicks++;
      let same=false,split=false;
      for(const c of cleans){
        row.bothCleaning+=c.cleaned;
        row.bothCost+=2*c.cleaned*(c.q.radius*c.q.radius);
        for(const e of receipts){
          if(c.p===e.p)same=true;else split=true;
          const cleaner=site(c.a,c.p),receiver=site(e.a,e.p),target=site(c.b,c.q),sender=site(e.b,e.q);
          for(const index of [cleaner,receiver,target,sender])sites[index].gripped=true;
          const key=[cleaner,receiver,target,sender].join('/');
          let record=sightings.get(key);
          if(!record)sightings.set(key,record={cleaner,receiver,target,sender,
            first:w.tick,firstSlots:[c.i+1,e.i+1,c.j+1,e.j+1],ticks:0});
          record.last=w.tick;
          record.ticks++;
        }
      }
      for(const e of receipts)row.bothEnergy+=e.received;
      if(same)row.sameSiteTicks++;
      if(split)row.splitSiteTicks++;
    }
    active.clear();
    if(!w.population.length)break;
  }
  for(const entry of roster)entry.alive=w.living.has(entry.id);
  if(roster.length!==initial+w.births-baseBirths)throw Error('Birth count mismatch');
  return {world:{seed:w.seed,scale:w.scale,habitat:w.habitat,rules:w.rules,start,end:w.tick,
    population:w.population.length,births:w.births-baseBirths},fields,roster,sites,
    contacts:[...contacts.values()],partners:[...partners.values()],sightings:[...sightings.values()],
    washes:[...washes.values()]};
}

// Only a short seed-side ancestry list and the two direct parents are
// observed. Different roots or no observed overlap cannot exclude kinship.
function relationship(a,b) {
  const parent=x=>[x.parent,x.donor].filter(id=>id!=null);
  const left=parent(a),right=parent(b);
  if(left.includes(b.id) || right.includes(a.id))return 'parentChild';
  if(left.some(id=>right.includes(id)))return 'sharedParent';
  const observed=new Set([a.id,...left,...a.ancestors]);
  if([b.id,...right,...b.ancestors].some(id=>observed.has(id)))return 'otherRecordedKin';
  return a.root!=null && a.root===b.root?'rootOnly':'noObservedOverlap';
}

function contactCensus(contacts,admitted,simultaneous) {
  const key=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b);
  const services=new Map();
  for(const pair of simultaneous){
    const id=key(pair.actor,pair.partner);
    if(!services.has(id))services.set(id,[]);
    services.get(id).push(pair);
  }
  const bins=new Map();
  for(const c of contacts){
    if(c.started && !c.ticks)throw Error('Missing disk hit before attachment');
    const relation=relationship(admitted.get(c.a),admitted.get(c.b));
    const pairs=services.get(key(c.a,c.b))??[];
    for(const p of pairs) {
      p.relation=relation;
      p.heldAtLoad=c.heldAtLoad;
      p.diskTicks=c.ticks;
    }
    for(const group of ['all',relation]){
      let bin=bins.get(group);
      if(!bin)bins.set(group,bin={individuals:new Set(),diskPairs:0,diskPairTicks:0,
        heldAtLoad:0,eligiblePairs:0,eligibleAttached:0,eligibleSimultaneous:0});
      if(c.heldAtLoad)bin.heldAtLoad++;
      if(!c.ticks)continue;
      bin.diskPairs++;
      bin.diskPairTicks+=c.ticks;
      bin.individuals.add(c.a);bin.individuals.add(c.b);
      if(c.heldAtLoad)continue;
      bin.eligiblePairs++;
      if(c.started)bin.eligibleAttached++;
      if(c.started && pairs.length)bin.eligibleSimultaneous++;
    }
  }
  return Object.fromEntries([...bins].map(([k,bin])=>[k,{...bin,individuals:bin.individuals.size}]));
}

// A cleaning-only chain follows one site. The historical simultaneous
// assay requires both the cleaner and the energy-receiving site, in order.
// Each step needs the working role, supplied locus and all seven traits.
function lineageReport(data,sightings,positions,children,touches,diskHits,admitted){
  const {sites}=data,workers=new Map();
  const washing=positions.length===1;
  const indices=row=>positions.map(k=>row[k]);
  for(const pair of sightings){
    const id=sites[pair.cleaner].body;
    if(!workers.has(id))workers.set(id,[]);
    workers.get(id).push(pair);
  }

  const sameRole=(c,p)=>c.role===p.role;
  const sameOrigin=(c,p)=>sameRole(c,p) && c.valid && p.valid && c.origin===p.origin && c.source===p.body;
  const sameGenes=(c,p)=>sameOrigin(c,p) && c.grabber===p.grabber && c.genes.every((v,i)=>v===p.genes[i]);
  const receipts=[],chains=new Map();
  const ids=[...workers.keys()].sort((a,b)=>a-b);
  // Parent IDs precede child IDs. A chain must keep the SAME working
  // combination in the middle generation. Each member must have used it
  // before the next member's admission to the population.
  for(const id of ids){
    const b=admitted.get(id), here=workers.get(id);
    for(const row of here)chains.set(row,[id]);
    for(const parent of [b.parent,b.donor]){
      const there=workers.get(parent)?.filter(x=>x.first<b.born);
      if(!there?.length)continue;
      let best=-1,example;
      for(const c of here)for(const p of there){
        const pairMatch=fn=>positions.every(k=>fn(sites[c[k]],sites[p[k]]));
        const grade=pairMatch(sameGenes)?3:pairMatch(sameOrigin)?2:pairMatch(sameRole)?1:0;
        if(grade===3 && chains.get(c).length<=chains.get(p).length)chains.set(c,[...chains.get(p),id]);
        if(grade<=best)continue;
        best=grade;
        example={parentSites:indices(p),childSites:indices(c),
          parentPartner:sites[p.target].body,childPartner:sites[c.target].body,
          parentService:p.first,childService:c.first,
          ...(washing && {parentTarget:p.target,childTarget:c.target})};
      }
      receipts.push({parent,child:id,route:b.donor==null?'direct':b.donor===parent?'pollen':'seed',
        agreement:['behavior','roles','loci','genes'][best],...example});
    }
  }
  // Separate transmission at admission from what the young actually do.
  // Grip opportunity does not imply cleaning or simultaneous receipt.
  // The earliest CP372 recordings predate birth-site snapshots. Keep
  // their observed services, without asserting zero transmissions.
  const tracksBirthSites=!!data.contacts || data.roster.some(b=>b.birthSites) || sites.some(s=>'gripped' in s);
  const inheritance=tracksBirthSites?[]:undefined;
  const actors=ids.map(id=>{
    const b=admitted.get(id), observations=workers.get(id);
    const first=Math.min(...observations.map(p=>p.first));
    const bornAfter=(children.get(id)??[]).filter(c=>c.born>first);
    if(tracksBirthSites)for(const child of bornAfter){
      const record={parent:id,child:child.id,admitted:child.born,alive:child.alive,
        reproduced:children.has(child.id),gripped:touches.has(child.id),diskHit:diskHits.has(child.id),
        ...(washing && {fertilized:child.fertilized??null,released:child.released??null,
          route:child.donor==null?'direct':child.donor===id?'pollen':'seed'}),
        arrangements:[]};
      for(const p of observations)if(p.first<child.born){
        const parentSites=indices(p);
        if(record.arrangements.some(r=>r.parentSites.every((site,i)=>site===parentSites[i])))continue;
        const childSites=parentSites.map(i=>child.birthSites.find(j=>sameOrigin(sites[j],sites[i])));
        if(childSites.includes(undefined))continue;
        const exact=childSites.every((j,k)=>sameGenes(sites[j],sites[parentSites[k]]));
        const used=childSites.every(j=>sites[j].gripped);
        if(washing){
          const [j]=childSites;
          const cleans=(workers.get(child.id)??[]).filter(w=>w.cleaner===j);
          record.arrangements.push({parentSites,childSites,exact,sitesGripped:used,
            exposed:!!sites[j].contactPartners.length,partners:[...new Set(cleans.map(w=>w.partner))],
            targets:cleans.map(w=>w.target),parentService:p.first,
            firstWash:cleans.length?Math.min(...cleans.map(w=>w.first)):null});
          continue;
        }
        // Each inherited site must itself have touched a disk. Requiring
        // a common partner is stricter, but still permits different ticks.
        const [cleaner,receiver]=childSites.map(i=>sites[i]);
        const exposed=!!(cleaner.contactPartners?.length && receiver.contactPartners?.length);
        const shared=exposed && cleaner.contactPartners.some(id=>receiver.contactPartners.includes(id));
        const coGripped=used && cleaner.gripPartners?.some(id=>receiver.gripPartners.includes(id));
        record.arrangements.push({parentSites,childSites,exact,sitesGripped:used,exposed,shared,coGripped});
      }
      inheritance.push(record);
    }
    const active=bornAfter.filter(c=>workers.has(c.id));
    return {...b,first,partners:new Set(observations.map(p=>sites[p.target].body)).size,
      kids:bornAfter.map(c=>c.id),kidsWithGrips:bornAfter.filter(c=>touches.has(c.id)).map(c=>c.id),
      kidsRepeating:active.map(c=>c.id),kidsWithKids:bornAfter.filter(c=>children.has(c.id)).map(c=>c.id)};
  });
  const count=key=>new Set(actors.flatMap(x=>x[key])).size;
  const countChildren=predicate=>new Set(inheritance.filter(predicate).map(r=>r.child)).size;
  const inherited=predicate=>countChildren(r=>r.arrangements.some(a=>a.exact && predicate(a,r)));
  const longest=[...chains.values()].reduce((a,b)=>a.length>=b.length?a:b,[]);
  const summary={
    workers:actors.length,
    subsequentChildren:count('kids'),childrenGripped:count('kidsWithGrips'),
    childrenReproduced:count('kidsWithKids'),childrenRepeating:count('kidsRepeating'),
    ...(tracksBirthSites && {
      childrenBornMatchingLoci:countChildren(r=>r.arrangements.length),
      childrenBornMatchingGenes:inherited(()=>true),
      inheritedAndGripped:inherited(a=>a.sitesGripped),
      inheritedAndReproduced:inherited((a,r)=>r.reproduced),
    }),
    ...(data.contacts && {
      childrenWithDiskHits:countChildren(r=>r.diskHit),
      childrenAliveAtEnd:countChildren(r=>r.alive),
      inheritedAndExposed:inherited(a=>a.exposed),
      ...(washing?{inheritedAndWashed:inherited(a=>a.firstWash!==null)}:{
        inheritedAndSameContact:inherited(a=>a.shared),
        inheritedAndSameGrip:inherited(a=>a.coGripped),
      }),
    }),
    childrenMatchingLoci:new Set(receipts.filter(r=>['loci','genes'].includes(r.agreement)).map(r=>r.child)).size,
    childrenMatchingGenes:new Set(receipts.filter(r=>r.agreement==='genes').map(r=>r.child)).size,
    longest,
  };
  return {summary,actors,inheritance,receipts};
}

// A seed can sprout long after conception. Pollen can also carry a recipe
// already released before the donor used its surface. Compare the timing
// at this exact inherited site. A different, earlier wash cannot qualify it.
function laterBirths({actors,inheritance},atRelease){
  const first=new Map(actors.map(x=>[x.id,x.first]));
  const children=new Set(),exact=new Set(),touched=new Set(),gripped=new Set(),
    washed=new Set(),reproduced=new Set();
  for(const r of inheritance){
    const t=r.route==='direct'?r.admitted:atRelease && r.route==='pollen'?r.released:r.fertilized;
    if(!Number.isSafeInteger(t) || !(t>first.get(r.parent)))continue;
    children.add(r.child);
    for(const a of r.arrangements){
      if(!a.exact || t<=a.parentService)continue;
      exact.add(r.child);
      if(a.exposed)touched.add(r.child);
      if(a.sitesGripped)gripped.add(r.child);
      if(a.firstWash===null)continue;
      washed.add(r.child);
      if(r.reproduced)reproduced.add(r.child);
    }
  }
  return {children:children.size,exact:exact.size,touched:touched.size,gripped:gripped.size,
    washed:washed.size,washedAndReproduced:reproduced.size};
}

export function gripPedigree(data){
  const {world,fields,roster,sites,partners,sightings,washes}=data;
  const admitted=new Map(roster.map(r=>[r.id,r]));
  const children=new Map(),touches=new Set(),diskHits=new Set();
  for(const b of roster)if(b.born>world.start){
    for(const id of [b.parent,b.donor])if(admitted.has(id)){
      if(!children.has(id))children.set(id,[]);
      children.get(id).push(b);
    }
  }
  for(const p of partners)touches.add(p.actor);
  for(const c of data.contacts??[])if(c.ticks){diskHits.add(c.a);diskHits.add(c.b)}
  const simultaneous=partners.filter(p=>p.bothTicks>0).map(p=>({...p}));
  const opportunities=data.contacts && contactCensus(data.contacts,admitted,simultaneous);
  const trace=(rows,keys)=>lineageReport(data,rows,keys,children,touches,diskHits,admitted);
  const {summary:lineage,actors,inheritance,receipts}=trace(sightings,['cleaner','receiver']);
  const summary={
    attachedPairs:partners.length/2,attachedIndividuals:touches.size,
    directedCleaning:partners.filter(p=>p.cleaned>0).length,
    directedReceiving:partners.filter(p=>p.received>0).length,
    anyTime:partners.filter(p=>p.cleaned>0 && p.received>0).length,
    simultaneous:simultaneous.length,sameSite:simultaneous.filter(p=>p.sameSiteTicks>0).length,
    splitSite:simultaneous.filter(p=>p.splitSiteTicks>0).length,...lineage,
  };
  // Older raw files retained no physical cleaning-only records. Their
  // absence must not be rendered as a measured zero.
  const result={world,summary,opportunities,actors,inheritance,receipts,simultaneous,fields,sites,sightings};
  if(washes){
    const cleaning=trace(washes,['cleaner']);
    if(cleaning.inheritance){
      cleaning.conceivedAfterWash=laterBirths(cleaning,false);
      if(roster.every(b=>b.donor==null || b.born<=world.start || Number.isSafeInteger(b.released)))
        cleaning.recipeAfterWash=laterBirths(cleaning,true);
    }
    const held=new Set((data.contacts??[]).filter(c=>c.heldAtLoad).map(c=>c.a+'/'+c.b));
    cleaning.sightings=washes.map(w=>({...w,
      heldAtLoad:held.has(Math.min(w.actor,w.partner)+'/'+Math.max(w.actor,w.partner)),
      relation:relationship(admitted.get(w.actor),admitted.get(w.partner))}));
    Object.assign(cleaning.summary,{
      sites:new Set(washes.map(w=>w.cleaner)).size,sitePairs:washes.length,
      strokes:washes.reduce((s,w)=>s+w.ticks,0),
      withoutReceipt:washes.reduce((s,w)=>s+w.ticks-w.withReceiptTicks,0),
      reciprocalStrokes:washes.reduce((s,w)=>s+w.reciprocalTicks,0),
    });
    result.cleaning=cleaning;
  }
  return result;
}
