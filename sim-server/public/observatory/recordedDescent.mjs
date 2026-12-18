import { createTissueTrace } from './recordedTissue.mjs';

// Keep a ten-role bitset and only the changes to its physical presence.
// Seeking backwards must never report damage from a later observation.
export function retainedRoles(path, index) {
  return path?.changes?.findLast((c) => c.index <= index)?.body ?? 0;
}

// A positive lower bound. Each step back follows an explicit seed, pollen
// or single-parent ID. A shared name, appearance or region cannot fill a gap.
export async function traceRecordedDescent(source, origin, signal, progress) {
  const paths = new Map();
  const samples = [];
  const inheritance = [];
  let tissue = createTissueTrace(origin);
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
      tissue = null;
      for (const path of paths.values()) {
        delete path.plan;
        delete path.changes;
      }
    }
    if (tissue) {
      const regions = new Set();
      let carrier;
      const counts = tissue.sample(source.ticks[i], rows, ({ id, region }, { plan, body }) => {
        const p = paths.get(id);
        p.plan = plan;
        p.changes ??= [];
        if (p.changes.at(-1)?.body !== body) p.changes.push({ index: i, body });
        regions.add(region);
        if (!carrier || (body && !carrier.body) || (!!body === !!carrier.body && p.depth > carrier.depth))
          carrier = { id, body, depth: p.depth };
      });
      inheritance.push({ ...counts, regions: regions.size, deepest: carrier?.id });
    }
    progress?.(i + 1, source.ticks.length);
  }
  if (!paths.has(origin)) throw new Error('The selected organism is missing from this recording.');
  return { origin, paths, samples, inheritance: tissue ? inheritance : null };
}

export function recordedRoute(trace, id) {
  const steps = [];
  for (let node = trace.paths.get(id); node; node = trace.paths.get(node.previous)) steps.push(node);
  return steps.reverse();
}
