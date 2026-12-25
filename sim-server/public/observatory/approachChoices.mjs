// One motor command per animal. Preserve the original strongest approach
// and use population order for tied scores, including in a paused replay.
export function rankedApproaches(consider) {
  const matches = [];
  const add = (score,row) => matches.push({score,row});
  return {
    consider(body) { consider(body,add); },
    get pick() { return this.choices[0]; },
    get choices() { return matches.sort((a,b)=>b.score-a.score).map(m=>m.row); },
  };
}

// A worker builds these in its existing population census. Direct views
// can also ask for the list without packing a frame. Do the scan at most
// once per live tick, even when the camera is moving while paused.
export function approachChoices(name, picker) {
  const cache = new WeakMap();
  return (world, census) => {
    if (!census) {
      const packed = world[name+'s'];
      if (packed) return packed;
      if (world[name]) return [world[name]];
      const prior = cache.get(world);
      if (prior && prior.tick === world.tick && prior.size === world.living.size) return prior.rows;
      census = picker(world);
      if (!census) return [];
      for (const body of world.population ?? world.living.values()) census.consider(body);
    }
    const rows = census.choices;
    cache.set(world,{tick:world.tick,size:world.living.size,rows});
    return rows;
  };
}

// Keep the first match in its original slot for older readers. Each
// additional command uses four numbers and contains no physical references.
export function packAlternates(rows) {
  const data = [];
  for (let i=1;i<rows.length;i++) {
    const r = rows[i];
    data.push(r.id,r.target ?? (r.seed ? 1 : 0),r.closed,r.distance);
  }
  return data;
}

export function readApproaches(world, first, data, read, kind) {
  const rows = first ? [first] : [];
  if (data === undefined) return rows;
  if (!first || !Array.isArray(data) || data.length%4 || data.length>4*(world.living.size-1))
    throw Error('Invalid approach list.');
  const seen = new Set([first.id]);
  for (let i=0;i<data.length;i+=4) {
    const row = {id:data[i],closed:data[i+2],distance:data[i+3]};
    if (kind === 'chase') row.target = data[i+1];
    else if (data[i+1] === 1) row.seed = true;
    else if (data[i+1] !== 0) throw Error('Invalid pursuit target.');
    if (seen.has(row.id) || !read(world,row)) throw Error('Invalid approach entry.');
    seen.add(row.id);
    rows.push(row);
  }
  return rows;
}
