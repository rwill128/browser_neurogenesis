import { createTissueTrace } from './recordedTissue.mjs';

// Keep a ten-role bitset and only the changes to its physical presence.
// Seeking backwards must never report damage from a later observation.
export function retainedRoles(path, index) {
  return path?.changes?.findLast((c) => c.index <= index)?.body ?? 0;
}

// A positive lower bound. Each step back follows an explicit seed, pollen
// or single-parent ID. A shared name, appearance or region cannot fill a gap.
export async function traceRecordedDescent(source, origin, signal, progress, position = null) {
  const paths = new Map();
  const samples = [];
  const inheritance = [];
  let tissue = createTissueTrace(origin, position);
  for (let i = 0; i < source.ticks.length; i++) {
    signal?.throwIfAborted();
    const rows = await source.parents(i, signal);
    signal?.throwIfAborted();
    // Admission IDs increase along parent links. Either parent and child
    // can first appear together, in any order, in a single observation.
    rows.sort((a, b) => a.id - b.id);
    let deepest,
      living = 0,
      crossed = 0;
    const areas = new Set();
    for (const { id, parent, donor, region } of rows) {
      if (id < origin) continue;
      let path = paths.get(id);
      if (id === origin) {
        if (!path) paths.set(id, { id, first: i, region, depth: 0, viaPollen: false });
        continue;
      }
      if (!path) {
        const a = paths.get(parent),
          b = paths.get(donor);
        if (!a && !b) continue;
        // Show one shortest route, preferring the seed parent on ties.
        // Count pollen ancestry if *any* confirmed route passes through it.
        const pollen = b && (!a || b.depth < a.depth);
        const prev = pollen ? b : a;
        path = {
          id,
          first: i,
          region,
          depth: prev.depth + 1,
          previous: prev.id,
          via: pollen ? 'Pollen' : donor >= 0 ? 'Seed parent' : 'Parent',
          viaPollen: !!b || a.viaPollen,
          both: !!(a && b),
        };
        paths.set(id, path);
      }
      if (!deepest || path.depth > deepest.depth) deepest = path;
      living++;
      if (path.viaPollen) crossed++;
      areas.add(region);
    }
    samples.push({ tick: source.ticks[i], living, regions: areas.size, crossed, deepest: deepest?.id });
    // Mixed old/new files still have full pedigree playback. A frame
    // without markers cannot support a continuous anatomical claim.
    if (tissue && rows.length && !rows[0].cells) {
      if (position) throw new Error('Position records are missing from one or more samples.');
      tissue = null;
      for (const path of paths.values()) {
        delete path.plan;
        delete path.changes;
      }
    }
    if (tissue) {
      const regions = new Set();
      let carrier, split, changed = 0;
      const siblings = position && new Map();
      const counts = tissue.sample(source.ticks[i], rows, ({ id, region }, { plan, body }, link) => {
        const p = paths.get(id);
        p.plan = plan;
        p.changes ??= [];
        if (p.changes.at(-1)?.body !== body) p.changes.push({ index: i, body });
        regions.add(region);
        const depth = link?.depth ?? p.depth;
        if (link) {
          p.position = link;
          if (link.changed && body) changed++;
          // Require coexisting siblings with their actual inherited cells,
          // including half siblings with the same supplying parent.
          if (body && !split) {
            const other = siblings.get(link.previous);
            if (other && other.role !== link.role) split = [other.id, id];
            else if (!other) siblings.set(link.previous, { id, role: link.role });
          }
        }
        if (!carrier || (body && !carrier.body) || (!!body === !!carrier.body && depth > carrier.depth))
          carrier = { id, body, depth };
      });
      const sample = { ...counts, regions: regions.size, deepest: carrier?.id };
      if (position) Object.assign(sample, { changed, split });
      inheritance.push(sample);
    }
    progress?.(i + 1, source.ticks.length);
  }
  if (!paths.has(origin)) throw new Error('The selected organism is missing from this recording.');
  const trace = { origin, paths, samples, inheritance: tissue ? inheritance : null };
  if (position) {
    trace.position = { ...position, locus: tissue.locus };
    paths.get(origin).position = { index: position.index, role: position.role, depth: 0, changed: false };
  }
  return trace;
}

export function recordedRoute(trace, id) {
  const steps = [];
  const byPosition = trace.tissueMode && trace.position && trace.paths.get(id)?.position;
  for (let node = trace.paths.get(id); node; node = trace.paths.get(byPosition ? node.position.previous : node.previous))
    steps.push(node);
  return steps.reverse();
}
