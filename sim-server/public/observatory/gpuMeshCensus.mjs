// Can be injected as a single function into a browser benchmark. Use a
// fresh census per run and always sample the opening cohort before stepping.
// Counts describe sampled lives only. Two plans are the same here if their
// undirected hatch connections match after any permutation of cell labels.
// Lengths, tissue type, pose, repeated parallel springs and growth after
// birth do not count as innovations in connectivity.
export function meshCensus() {
  const bodies=new Map(), opening=new Set(), history=graphIndex();
  let latest=null, samples=0;
  const order=(a,b)=>a-b;

  // Refine both graphs with one shared palette. Colors only prune the
  // search. Regular meshes with the same local neighborhoods can still
  // differ, so success requires checking a complete bijection of the edges.
  function equivalent(a,b,ca,cb) {
    let left,right;
    for (;;) {
      const palette=new Map();
      function refine(graph,colors) {
        return graph.map((row,i)=>{
          const tag=colors[i]+':'+row.map(v=>colors[v]).sort(order).join(',');
          if(!palette.has(tag))palette.set(tag,palette.size);
          return palette.get(tag);
        });
      }
      const before=new Set(ca).size;
      ca=refine(a,ca);cb=refine(b,cb);
      const groups=colors=>{
        const sets=Array.from({length:palette.size},()=>[]);
        colors.forEach((c,i)=>sets[c].push(i));
        return sets;
      };
      left=groups(ca);right=groups(cb);
      if(left.some((row,i)=>row.length!==right[i].length))return false;
      if(before===palette.size)break;
    }
    const mapping=[];
    let cls=-1;
    for(const [c,group] of left.entries()) {
      for(let j=0;j<group.length;j++)mapping[group[j]]=right[c][j];
      if(group.length>1 && (cls<0 || group.length<left[cls].length))cls=c;
    }
    if(a.every((row,i)=>row.every(v=>b[mapping[i]].includes(mapping[v]))))return true;
    if(cls===-1)return false;
    // Individualize a vertex in the smallest ambiguous class, trying
    // each possible image. Vertices with identical neighbors are twins.
    ca[left[cls][0]]=left.length;
    const twins=new Set();
    for(const v of right[cls]) {
      const key=b[v].join(',');
      if(twins.has(key))continue;
      twins.add(key);
      const colors=cb.slice();
      colors[v]=left.length;
      if(equivalent(a,b,ca,colors))return true;
    }
    return false;
  }

  // Optional read-only baseline. New graphs and label aliases belong to
  // this index alone. A pause can discard it without touching the baseline.
  function graphIndex(baseline) {
    const shapes=new Map(), labeled=new Map();
    let count=baseline?.count??0;
    function classify(n,pairs) {
      const key=n+'|'+pairs.join(',');
      const known=labeled.get(key)??baseline?.labeled.get(key);
      if(known)return known;
      const graph=Array.from({length:n},()=>[]);
      for(const e of pairs){
        const a=e>>6,b=e&63;
        graph[a].push(b);graph[b].push(a);
      }
      const degree=graph.map(row=>row.length);
      const bucket=graph.map((row,i)=>degree[i]+':'+row.map(v=>degree[v]).sort(order).join(',')).sort().join(';');
      const same=c=>equivalent(graph,c.graph,degree,c.degree);
      let match=baseline?.shapes.get(bucket)?.find(same)??shapes.get(bucket)?.find(same);
      if(!match){
        match={shape:++count,graph,degree};
        if(!shapes.has(bucket))shapes.set(bucket,[]);
        shapes.get(bucket).push(match);
      }
      const result={shape:match.shape,pairs};
      labeled.set(key,result);
      return result;
    }
    return {classify,shapes,labeled,get count(){return count;}};
  }

  // Six bits are enough for each local index in a 64-lane body.
  function connections(id,start,n,first,end,edgeAt) {
    const links=new Set();
    for(let k=first;k<end;k++){
      const [u,v]=edgeAt(k);
      const a=u-start,b=v-start;
      if(a===b)continue;
      if(!Number.isInteger(a)||!Number.isInteger(b)||Math.min(a,b)<0||Math.max(a,b)>=n)
        throw Error('Invalid spring for '+id);
      links.add((Math.min(a,b)<<6)|Math.max(a,b));
    }
    return [...links].sort(order);
  }

  function classifyPrefix(index,sorted,count) {
    return index.classify(count,sorted.filter(e=>(e&63)<count));
  }

  function visitLiving({records,live,edges},visit) {
    const words=new Uint32Array(records.buffer,records.byteOffset,records.length);
    const edgeAt=k=>[edges[4*k],edges[4*k+1]];
    const alive=new Set();
    for(let row=0;row<words.length;row+=32) {
      const start=words[row],n=words[row+1];
      if(!n)continue;
      if(4*(start+n)>live.length)throw Error('Cell range outside the arena');
      // The body can survive a missing first cell. Compare its intact
      // inherited mesh so a bite cannot count as a new body plan.
      let i=start;
      while(i<start+n && !(live[4*i+2]>0))i++;
      if(i===start+n)continue;
      const id=words[row+4],core=words[row+12],original=words[row+15];
      if(alive.has(id))throw Error('Duplicate living id '+id);
      alive.add(id);
      if(!original || original>core || core>n || n>64)throw Error('Invalid hatch size for '+id);
      const first=words[row+2], end=first+words[row+3];
      if(end*4>edges.length)throw Error('Spring range outside the arena');
      visit(id,core,()=>connections(id,start,n,first,end,edgeAt),words,row);
    }
    return alive.size;
  }

  // The scene retains the pre-simulation meshes, including scheduled
  // growth groups. This operation needs neither a GPU read nor a live
  // census. Only the fixed opening catalog survives a lookup.
  function compareOpening({bodies,links}) {
    const baseline=graphIndex();
    let start=0,first=0;
    const edgeAt=k=>[links[k].a,links[k].b];
    for(const b of bodies) {
      const n=b.massPoints.length, core=b.core??n;
      if(core<1||core>n||n>64)throw Error('Invalid hatch size for '+b.id);
      const end=first+b.springs.length;
      const sorted=connections(b.id,start,n,first,end,edgeAt);
      classifyPrefix(baseline,sorted,core);
      let size=core;
      for(const stage of b.stages??[]) {
        if(stage.first!==size||!Number.isInteger(stage.end)||stage.end<=size||stage.end>n)
          throw Error('Invalid opening stage for '+b.id);
        size=stage.end;
        classifyPrefix(baseline,sorted,size);
      }
      if(size!==n)throw Error('Missing opening stage for '+b.id);
      start+=n;first=end;
    }
    if(first!==links.length)throw Error('Unexpected opening springs');
    return lookup(baseline);
  }

  function lookup(baseline) {
    return snapshot=>{
      const current=graphIndex(baseline), novel=new Map();
      visitLiving(snapshot,(id,core,read)=>{
        const {shape}=classifyPrefix(current,read(),core);
        if(shape>baseline.count)novel.set(id,shape);
      });
      return novel;
    };
  }

  function sample(snapshot,tick) {
    if(!Number.isSafeInteger(tick)||tick<0||(latest && tick<=latest.tick))
      throw Error('Sample each world in increasing tick order');
    const {plan,pattern}=snapshot;
    const novelIds=[],distinct=new Set();
    const population=visitLiving(snapshot,(id,core,read,words,row)=>{
      let body=bodies.get(id);
      if(!body) {
        const start=words[row],n=words[row+1],original=words[row+15];
        const sorted=read();
        const prefix=count=>classifyPrefix(history,sorted,count);
        const hatch=prefix(core);
        if(!latest){
          opening.add(hatch.shape);
          // A whorl or pair of buds appears as one purchase. Only stage
          // boundaries are real plans; a partial prefix never existed.
          let size=core;
          while(size<n) {
            const next=plan?.[12*(words[row+11]+size)+10];
            if(!Number.isInteger(next)||next<=size||next>n)throw Error('Invalid opening stage for '+id);
            size=next;
            opening.add(prefix(size).shape);
          }
        }
        const parent=words[row+5];
        // A copied shaft and tip can appear together. Require an edge
        // between different birth edits to count a second attachment.
        const groups=pattern && core>original ?
          Array.from({length:core-original},(_,i)=>pattern[4*(start+original+i)+3]):null;
        if(groups?.some((g,i)=>!Number.isInteger(g)||g<original||g>original+i))
          throw Error('Invalid branch group for '+id);
        body={id,parent:parent===0xffffffff?null:parent,generation:words[row+6],
          bornTick:words[row+8],firstTick:tick,original,core,groups,...hatch};
        bodies.set(id,body);
      }
      body.lastTick=tick;
      if(!opening.has(body.shape)){
        novelIds.push(id);
        distinct.add(body.shape);
      }
    });
    samples++;
    latest={tick,population,novelLiving:novelIds.length,novelShapes:distinct.size,
      novelIds:novelIds.sort(order)};
    return latest;
  }

  function report(){
    const novel=new Set(), parents=new Set(), examples=new Map(), depths=new Map();
    const result={samples,openingShapes:opening.size,observed:bodies.size,novelIndividuals:0,novelShapes:0,
      firstNovelTick:null,earliestNovelBirth:null,latest,parentComparisons:0,changed:0,
      transmitted:0,transmittingParents:0,maxTransmissionDepth:0,novelToNovel:0,recursive:0,
      extendedParentBranch:0,withinGroupLinks:0,unresolvedGroups:0,examples:[]};
    // Resolve parent ids across all samples, even if an earlier body slot
    // now belongs to someone else. Never infer a missing parent's mesh.
    for(const b of [...bodies.values()].sort((a,b)=>a.generation-b.generation||a.id-b.id)){
      const p=bodies.get(b.parent);
      if(p){
        result.parentComparisons++;
        if(p.shape!==b.shape)result.changed++;
      }
      if(opening.has(b.shape))continue;
      const repeated=b.shape===p?.shape;
      const changed=p && !opening.has(p.shape) && !repeated;
      const depth=repeated?depths.get(p.id)+1:0;
      depths.set(b.id,depth);
      const added=b.pairs.filter(e=>(e>>6)>=b.original);
      const group=i=>b.groups[i-b.original];
      const extended=p && p.original===b.original && b.core>p.core &&
        added.some(e=>(e>>6)<p.core && (e&63)>=p.core);
      const recursive=b.groups ? added.some(e=>group(e>>6)!==group(e&63)) : extended;
      if(b.groups)result.withinGroupLinks+=added.filter(e=>group(e>>6)===group(e&63)).length;
      else if(added.length&&!extended)result.unresolvedGroups++;
      result.novelIndividuals++;
      novel.add(b.shape);
      result.firstNovelTick=Math.min(result.firstNovelTick??Infinity,b.firstTick);
      result.earliestNovelBirth=Math.min(result.earliestNovelBirth??Infinity,b.bornTick);
      if(repeated){result.transmitted++;parents.add(p.id);}
      if(changed)result.novelToNovel++;
      if(recursive)result.recursive++;
      if(extended)result.extendedParentBranch++;
      const mark=reason=>examples.set(reason,{b,p,depth});
      if(!examples.has('first')||examples.get('first').b.firstTick>b.firstTick)mark('first');
      if(depth>result.maxTransmissionDepth)mark('longestInheritance');
      result.maxTransmissionDepth=Math.max(result.maxTransmissionDepth,depth);
      if(changed&&!examples.has('changed'))mark('changed');
      if(recursive&&!examples.has('recursive'))mark('recursive');
      if(extended&&!examples.has('extension'))mark('extension');
      if(b.lastTick===latest.tick && (!examples.has('living')||examples.get('living').b.core<b.core))
        mark('living');
    }
    result.novelShapes=novel.size;
    result.transmittingParents=parents.size;
    for(const [reason,{b,p,depth}] of examples){
      const {pairs,...body}=b;
      result.examples.push({reason,...body,living:b.lastTick===latest.tick,parentShape:p?.shape??null,
        transmissionDepth:depth,edges:pairs.map(e=>[e>>6,e&63])});
    }
    return result;
  }
  return {sample,report,compareOpening};
}
